import { createHmac, timingSafeEqual } from 'crypto';
import type {
	IDataObject,
	IHookFunctions,
	INodeType,
	INodeTypeDescription,
	IWebhookFunctions,
	IWebhookResponseData,
} from 'n8n-workflow';
import { NodeConnectionTypes } from 'n8n-workflow';
import { EVENTS } from '../SmartChat/generated/spec';
import { smartChatApiRequest } from '../SmartChat/transport';

/** Accepted clock difference for the signature timestamp, in seconds (same as the SmartChat server). */
export const SIGNATURE_TOLERANCE_SECONDS = 300;

/** Checks "SmartChat-Signature: t=<unix>,v1=<hex>[,v1=<hex>]" over "t.rawBody" (HMAC-SHA256). */
export function verifySignature(header: string | undefined, rawBody: string, secret: string, nowMs: number): boolean {
	if (!header || !secret) return false;
	let t: number | undefined;
	const sigs: string[] = [];
	for (const part of header.split(',')) {
		const [k, v] = part.trim().split('=');
		if (k === 't') t = Number(v);
		if (k === 'v1' && v) sigs.push(v);
	}
	if (t === undefined || !Number.isFinite(t) || sigs.length === 0) return false;
	if (Math.abs(nowMs / 1000 - t) > SIGNATURE_TOLERANCE_SECONDS) return false;
	const expected = Buffer.from(createHmac('sha256', secret).update(`${t}.${rawBody}`).digest('hex'));
	return sigs.some((s) => {
		const got = Buffer.from(s);
		return got.length === expected.length && timingSafeEqual(got, expected);
	});
}

export class SmartChatTrigger implements INodeType {
	description: INodeTypeDescription = {
		displayName: 'SmartChat Trigger',
		name: 'smartChatTrigger',
		icon: { light: 'file:smartchat.svg', dark: 'file:smartchat.svg' },
		group: ['trigger'],
		version: 1,
		subtitle: '={{$parameter["events"].join(", ")}}',
		description: 'Starts the workflow when something happens in SmartChat, for example a new WhatsApp message',
		defaults: { name: 'SmartChat Trigger' },
		inputs: [],
		outputs: [NodeConnectionTypes.Main],
		credentials: [
			{ name: 'smartChatOAuth2Api', required: true, displayOptions: { show: { authentication: ['oAuth2'] } } },
			{ name: 'smartChatApi', required: true, displayOptions: { show: { authentication: ['apiKey'] } } },
		],
		webhooks: [{ name: 'default', httpMethod: 'POST', responseMode: 'onReceived', path: 'webhook' }],
		properties: [
			{
				displayName: 'Authentication',
				name: 'authentication',
				type: 'options',
				options: [
					{ name: 'OAuth2 (Recommended)', value: 'oAuth2' },
					{ name: 'API Key', value: 'apiKey' },
				],
				default: 'oAuth2',
			},
			{
				displayName: 'Trigger On',
				name: 'events',
				type: 'multiOptions',
				required: true,
				options: EVENTS.map((e) => ({ name: e.name, value: e.value, description: e.description })),
				default: [],
				description: 'The events that start the workflow',
			},
		],
	};

	webhookMethods = {
		default: {
			async checkExists(this: IHookFunctions): Promise<boolean> {
				const data = this.getWorkflowStaticData('node');
				if (!data.endpointId) return false;
				try {
					const ep = await smartChatApiRequest.call(this, 'GET', `/webhook-endpoints/${data.endpointId as string}`);
					return ep.url === this.getNodeWebhookUrl('default');
				} catch {
					delete data.endpointId;
					delete data.secret;
					return false;
				}
			},
			async create(this: IHookFunctions): Promise<boolean> {
				const ep = await smartChatApiRequest.call(this, 'POST', '/webhook-endpoints', {
					url: this.getNodeWebhookUrl('default'),
					description: 'n8n',
					enabled_events: this.getNodeParameter('events') as string[],
				} as IDataObject);
				const data = this.getWorkflowStaticData('node');
				data.endpointId = ep.id;
				data.secret = ep.secret;
				return true;
			},
			async delete(this: IHookFunctions): Promise<boolean> {
				const data = this.getWorkflowStaticData('node');
				if (data.endpointId) {
					try {
						await smartChatApiRequest.call(this, 'DELETE', `/webhook-endpoints/${data.endpointId as string}`);
					} catch (error) {
						this.logger.warn(`SmartChat: could not delete webhook endpoint: ${(error as Error).message}`);
						return false;
					}
				}
				delete data.endpointId;
				delete data.secret;
				return true;
			},
		},
	};

	async webhook(this: IWebhookFunctions): Promise<IWebhookResponseData> {
		const req = this.getRequestObject();
		const secret = (this.getWorkflowStaticData('node').secret as string) ?? '';
		const raw = (req as unknown as { rawBody?: Buffer }).rawBody;
		const rawBody = raw ? raw.toString('utf8') : JSON.stringify(req.body);
		const header = this.getHeaderData()['smartchat-signature'] as string | undefined;
		if (!verifySignature(header, rawBody, secret, Date.now())) {
			const res = this.getResponseObject();
			res.status(401).send('Invalid signature');
			return { noWebhookResponse: true };
		}
		return { workflowData: [this.helpers.returnJsonArray(req.body as IDataObject)] };
	}
}
