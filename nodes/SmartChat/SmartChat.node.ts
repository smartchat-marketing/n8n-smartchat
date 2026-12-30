import type {
	IDataObject,
	IExecuteFunctions,
	INodeExecutionData,
	INodeType,
	INodeTypeDescription,
} from 'n8n-workflow';
import { NodeConnectionTypes, NodeOperationError } from 'n8n-workflow';
import { OPTIONAL, operationPropertiesAll, resourceProperty } from './description';
import { OPERATIONS } from './generated/spec';
import { smartChatApiRequest, smartChatApiRequestAllItems } from './transport';
import type { SmartChatField } from './types';

function parseValue(this: IExecuteFunctions, f: SmartChatField, value: unknown, itemIndex: number): unknown {
	if (f.type !== 'json' || typeof value !== 'string') return value;
	if (value.trim() === '') return undefined;
	try {
		return JSON.parse(value);
	} catch {
		throw new NodeOperationError(this.getNode(), `The field "${f.displayName}" must contain valid JSON`, {
			itemIndex,
		});
	}
}

export class SmartChat implements INodeType {
	description: INodeTypeDescription = {
		displayName: 'SmartChat',
		name: 'smartChat',
		icon: { light: 'file:smartchat.svg', dark: 'file:smartchat.svg' },
		group: ['transform'],
		version: 1,
		subtitle: '={{$parameter["operation"] + ": " + $parameter["resource"]}}',
		description: 'WhatsApp marketing with SmartChat: contacts, messages, newsletters, automations and more',
		defaults: { name: 'SmartChat' },
		usableAsTool: true,
		inputs: [NodeConnectionTypes.Main],
		outputs: [NodeConnectionTypes.Main],
		credentials: [
			{ name: 'smartChatOAuth2Api', required: true, displayOptions: { show: { authentication: ['oAuth2'] } } },
			{ name: 'smartChatApi', required: true, displayOptions: { show: { authentication: ['apiKey'] } } },
		],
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
			resourceProperty,
			...operationPropertiesAll,
		],
	};

	async execute(this: IExecuteFunctions): Promise<INodeExecutionData[][]> {
		const items = this.getInputData();
		const returnData: INodeExecutionData[] = [];

		for (let i = 0; i < items.length; i++) {
			try {
				const resource = this.getNodeParameter('resource', i) as string;
				const operation = this.getNodeParameter('operation', i) as string;
				const op = OPERATIONS.find((o) => o.resource === resource && o.value === operation);
				if (!op) throw new NodeOperationError(this.getNode(), `Unknown operation "${operation}"`, { itemIndex: i });

				const hasOptional = [...op.query, ...op.body].some((f) => !f.required);
				const optional = hasOptional ? (this.getNodeParameter(OPTIONAL, i, {}) as IDataObject) : {};
				const read = (f: SmartChatField): unknown =>
					parseValue.call(this, f, f.required ? this.getNodeParameter(f.name, i) : optional[f.name], i);

				let path = op.path;
				for (const f of op.pathParams) path = path.replace(`{${f.name}}`, encodeURIComponent(String(read(f))));
				const qs: IDataObject = {};
				for (const f of op.query) {
					const v = read(f);
					if (v !== undefined && v !== '') qs[f.name] = v as IDataObject[string];
				}
				let body: IDataObject | undefined;
				if (op.hasBody) {
					body = { ...op.constants };
					for (const f of op.body) {
						const v = read(f);
						if (v !== undefined && !(v === '' && !f.required)) body[f.name] = v as IDataObject[string];
					}
				}

				let result: IDataObject | IDataObject[];
				if (op.paginated) {
					const returnAll = this.getNodeParameter('returnAll', i) as boolean;
					const limit = returnAll ? 0 : (this.getNodeParameter('limit', i) as number);
					result = await smartChatApiRequestAllItems.call(this, path, qs, limit, i);
				} else {
					result = await smartChatApiRequest.call(this, op.method, path, body, qs, i);
				}
				returnData.push(
					...this.helpers.constructExecutionMetaData(this.helpers.returnJsonArray(result ?? {}), {
						itemData: { item: i },
					}),
				);
			} catch (error) {
				if (this.continueOnFail()) {
					returnData.push({ json: { error: (error as Error).message }, pairedItem: { item: i } });
					continue;
				}
				throw new NodeOperationError(this.getNode(), error as Error, { itemIndex: i });
			}
		}
		return [returnData];
	}
}
