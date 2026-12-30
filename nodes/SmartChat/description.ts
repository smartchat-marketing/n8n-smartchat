import type { INodeProperties } from 'n8n-workflow';
import { OPERATIONS, RESOURCES } from './generated/spec';
import type { SmartChatField, SmartChatOperation } from './types';

function toProperty(f: SmartChatField, show?: INodeProperties['displayOptions']): INodeProperties {
	const p: INodeProperties = {
		displayName: f.displayName,
		name: f.name,
		type: f.type,
		default: f.default,
		description: f.description,
	};
	if (f.required) p.required = true;
	if (show) p.displayOptions = show;
	if (f.type === 'options') p.options = (f.options ?? []).map((o) => ({ name: o, value: o }));
	return p;
}

/** Name of the collection holding the optional fields of one operation. */
export const OPTIONAL = 'additionalFields';

function operationProperties(op: SmartChatOperation): INodeProperties[] {
	const show = { show: { resource: [op.resource], operation: [op.value] } };
	const props: INodeProperties[] = [];
	for (const f of [...op.pathParams, ...op.query, ...op.body].filter((x) => x.required)) {
		props.push(toProperty(f, show));
	}
	if (op.paginated) {
		props.push({
			displayName: 'Return All',
			name: 'returnAll',
			type: 'boolean',
			default: false,
			description: 'Whether to return all results or only up to a given limit',
			displayOptions: show,
		});
		props.push({
			displayName: 'Limit',
			name: 'limit',
			type: 'number',
			typeOptions: { minValue: 1 },
			default: 50,
			description: 'Max number of results to return',
			displayOptions: { show: { ...show.show, returnAll: [false] } },
		});
	}
	const optional = [...op.query, ...op.body].filter((x) => !x.required);
	if (optional.length > 0) {
		props.push({
			displayName: 'Additional Fields',
			name: OPTIONAL,
			type: 'collection',
			placeholder: 'Add Field',
			default: {},
			displayOptions: show,
			options: optional.map((f) => toProperty(f)).sort((a, b) => a.displayName.localeCompare(b.displayName)),
		});
	}
	return props;
}

export const resourceProperty: INodeProperties = {
	displayName: 'Resource',
	name: 'resource',
	type: 'options',
	noDataExpression: true,
	options: RESOURCES.map((r) => ({ name: r.name, value: r.value, description: r.description })),
	default: 'contacts',
};

export const operationPropertiesAll: INodeProperties[] = RESOURCES.flatMap((r) => {
	const ops = OPERATIONS.filter((o) => o.resource === r.value).sort((a, b) => a.name.localeCompare(b.name));
	const select: INodeProperties = {
		displayName: 'Operation',
		name: 'operation',
		type: 'options',
		noDataExpression: true,
		displayOptions: { show: { resource: [r.value] } },
			options: ops.map((o) => ({ name: o.name, value: o.value, action: o.action, description: o.description })),
		default: '',
	};
	select.default = ops[0].value;
	return [select, ...ops.flatMap(operationProperties)];
});
