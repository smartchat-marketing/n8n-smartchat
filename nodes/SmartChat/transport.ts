import type {
	IDataObject,
	IExecuteFunctions,
	IHookFunctions,
	IHttpRequestMethods,
	IHttpRequestOptions,
	ILoadOptionsFunctions,
	JsonObject,
} from 'n8n-workflow';
import { NodeApiError } from 'n8n-workflow';
import { BASE_URL } from './generated/spec';

type Context = IExecuteFunctions | ILoadOptionsFunctions | IHookFunctions;

export function credentialType(this: Context, itemIndex = 0): string {
	const auth = this.getNodeParameter('authentication', itemIndex, 'oAuth2') as string;
	return auth === 'apiKey' ? 'smartChatApi' : 'smartChatOAuth2Api';
}

/** One call to the SmartChat API v1 with the selected credential. */
export async function smartChatApiRequest(
	this: Context,
	method: IHttpRequestMethods,
	path: string,
	body?: IDataObject,
	qs?: IDataObject,
	itemIndex = 0,
): Promise<IDataObject> {
	const options: IHttpRequestOptions = {
		method,
		url: `${BASE_URL}${path}`,
		json: true,
		headers: { Accept: 'application/json' },
	};
	if (qs && Object.keys(qs).length > 0) options.qs = qs;
	if (body !== undefined) options.body = body;
	try {
		return (await this.helpers.httpRequestWithAuthentication.call(
			this,
			credentialType.call(this, itemIndex),
			options,
		)) as IDataObject;
	} catch (error) {
		throw new NodeApiError(this.getNode(), error as JsonObject, { itemIndex });
	}
}

/** Reads all pages of a list ("data", "has_more", "next_cursor"), up to `max` items (0 = all). */
export async function smartChatApiRequestAllItems(
	this: IExecuteFunctions,
	path: string,
	qs: IDataObject,
	max: number,
	itemIndex: number,
): Promise<IDataObject[]> {
	const items: IDataObject[] = [];
	let cursor: string | undefined;
	do {
		const pageSize = max > 0 ? Math.min(100, max - items.length) : 100;
		const page = await smartChatApiRequest.call(
			this,
			'GET',
			path,
			undefined,
			{ ...qs, limit: pageSize, ...(cursor ? { cursor } : {}) },
			itemIndex,
		);
		items.push(...((page.data as IDataObject[]) ?? []));
		cursor = page.has_more ? (page.next_cursor as string) : undefined;
	} while (cursor && (max === 0 || items.length < max));
	return max > 0 ? items.slice(0, max) : items;
}
