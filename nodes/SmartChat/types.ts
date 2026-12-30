export type SmartChatFieldType = 'string' | 'number' | 'boolean' | 'options' | 'json';

export interface SmartChatField {
	name: string;
	displayName: string;
	type: SmartChatFieldType;
	required: boolean;
	description: string;
	default: string | number | boolean;
	options?: string[];
}

export interface SmartChatOperation {
	resource: string;
	value: string;
	name: string;
	action: string;
	description: string;
	method: 'GET' | 'POST' | 'PUT' | 'PATCH' | 'DELETE';
	path: string;
	paginated: boolean;
	hasBody: boolean;
	pathParams: SmartChatField[];
	query: SmartChatField[];
	body: SmartChatField[];
	constants: Record<string, string | number | boolean>;
}

export interface SmartChatResource {
	value: string;
	name: string;
	description: string;
}

export interface SmartChatEvent {
	value: string;
	name: string;
	description: string;
}
