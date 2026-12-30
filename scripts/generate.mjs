#!/usr/bin/env node
// Generates nodes/SmartChat/generated/spec.ts from the SmartChat OpenAPI file.
// The OpenAPI file itself is built from the API register (backend/src/api/register, via gen/docs.ts),
// so the node always follows the register. Usage:
//   node scripts/generate.mjs [path/to/openapi.json]      (default: spec/openapi.json)
//   node scripts/generate.mjs --check                       (exit 1 if the generated file is outdated)
import { readFileSync, writeFileSync, existsSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';

const root = join(dirname(fileURLToPath(import.meta.url)), '..');
const args = process.argv.slice(2);
const check = args.includes('--check');
const src = args.find((a) => !a.startsWith('--')) ?? join(root, 'spec', 'openapi.json');
const out = join(root, 'nodes', 'SmartChat', 'generated', 'spec.ts');

const api = JSON.parse(readFileSync(src, 'utf8'));
const METHODS = ['get', 'post', 'put', 'patch', 'delete'];
const WORDS = { ai: 'AI', id: 'ID', optin: 'Opt-In', url: 'URL', faq: 'FAQ' };

const title = (s) =>
	s.split(/[_\s-]+/).filter(Boolean).map((w) => WORDS[w] ?? w[0].toUpperCase() + w.slice(1)).join(' ');
const sentence = (s) => {
	const t = title(s);
	return t.charAt(0) + t.slice(1).split(' ').map((w) => (Object.values(WORDS).includes(w) ? w : w.toLowerCase())).join(' ');
};
const deref = (s) => {
	let x = s;
	while (x && x.$ref) x = x.$ref.split('/').slice(1).reduce((o, k) => o[k], api);
	return x ?? {};
};
const clean = (t) => (t ?? '').replace(/\s+/g, ' ').trim();

function field(name, schemaIn, required, description) {
	const s = deref(schemaIn);
	const f = { name, displayName: title(name), required: !!required, description: clean(description ?? s.description) };
	if (Array.isArray(s.enum) && s.enum.every((v) => typeof v === 'string')) {
		f.type = 'options';
		f.options = s.enum;
		f.default = s.default ?? (required ? s.enum[0] : '');
	} else if (s.type === 'integer' || s.type === 'number') {
		f.type = 'number';
		f.default = typeof s.default === 'number' ? s.default : 0;
	} else if (s.type === 'boolean') {
		f.type = 'boolean';
		f.default = typeof s.default === 'boolean' ? s.default : false;
	} else if (s.type === 'string' || (Array.isArray(s.type) && s.type.includes('string') && !s.type.includes('object'))) {
		f.type = 'string';
		f.default = typeof s.default === 'string' ? s.default : '';
	} else {
		f.type = 'json';
		f.default = s.default !== undefined ? JSON.stringify(s.default) : s.type === 'array' ? '[]' : '{}';
	}
	return f;
}

const baseUrl = api.servers?.[0]?.url ?? '';
if (!/^https:\/\//.test(baseUrl) || /localhost|127\.0\.0\.1/.test(baseUrl)) {
	throw new Error(`OpenAPI server URL "${baseUrl}" is not the public HTTPS address. Use the built docs-site/openapi.json.`);
}
const operations = [];
for (const [path, item] of Object.entries(api.paths)) {
	for (const method of METHODS) {
		const op = item[method];
		if (!op) continue;
		const params = [...(item.parameters ?? []), ...(op.parameters ?? [])].map(deref);
		const pathParams = params.filter((p) => p.in === 'path').map((p) => field(p.name, p.schema, true, p.description));
		const qp = params.filter((p) => p.in === 'query');
		const paginated = qp.some((p) => p.name === 'cursor') && qp.some((p) => p.name === 'limit');
		const query = qp
			.filter((p) => !(paginated && (p.name === 'cursor' || p.name === 'limit')))
			.map((p) => field(p.name, p.schema, p.required, p.description));
		const bodySchema = deref(op.requestBody?.content?.['application/json']?.schema);
		const variants = bodySchema.oneOf ? bodySchema.oneOf.map(deref) : [bodySchema];
		for (const v of variants) {
			const id = bodySchema.oneOf && v.title ? v.title : op.operationId;
			const constants = {};
			const body = [];
			for (const [name, ps] of Object.entries(v.properties ?? {})) {
				const p = deref(ps);
				if (p.const !== undefined) constants[name] = p.const;
				else body.push(field(name, p, (v.required ?? []).includes(name)));
			}
			operations.push({
				resource: (op.tags ?? ['other'])[0],
				value: id,
				name: title(id),
				action: sentence(id),
				description: clean(op.summary ?? op.description).slice(0, 200),
				method: method.toUpperCase(),
				path,
				paginated,
				hasBody: !!op.requestBody,
				pathParams,
				query,
				body,
				constants,
			});
		}
	}
}
const ids = new Set();
for (const o of operations) {
	if (ids.has(o.value)) throw new Error(`Duplicate operation ${o.value}`);
	ids.add(o.value);
}
const resources = (api.tags ?? [])
	.filter((t) => operations.some((o) => o.resource === t.name))
	.map((t) => ({ value: t.name, name: title(t.name), description: clean(t.description) }));
for (const r of new Set(operations.map((o) => o.resource)))
	if (!resources.some((x) => x.value === r)) resources.push({ value: r, name: title(r), description: '' });
resources.sort((a, b) => a.name.localeCompare(b.name));

const events = Object.entries(api.webhooks ?? {}).map(([name, w]) => ({
	value: name,
	name,
	description: clean(w.post?.description?.split('. Sent to your endpoint')[0]),
}));
const scopes = (api['x-scopes'] ?? []).filter((x) => (x.presets ?? []).includes('all')).map((x) => x.name);

const text = `// GENERATED by scripts/generate.mjs from the SmartChat OpenAPI file (API version ${api.info.version}).
// Do not edit by hand. Run "npm run generate" after the API register changed.
import type { SmartChatOperation, SmartChatResource, SmartChatEvent } from '../types';

export const API_VERSION = ${JSON.stringify(api.info.version)};
export const BASE_URL = ${JSON.stringify(baseUrl)};
export const SCOPES: string[] = ${JSON.stringify(scopes)};
export const RESOURCES: SmartChatResource[] = ${JSON.stringify(resources, null, '\t')};
export const EVENTS: SmartChatEvent[] = ${JSON.stringify(events, null, '\t')};
export const OPERATIONS: SmartChatOperation[] = ${JSON.stringify(operations, null, '\t')};
`;
if (check) {
	const same = existsSync(out) && readFileSync(out, 'utf8') === text;
	console.log(same ? 'generated/spec.ts is up to date' : 'generated/spec.ts is OUTDATED, run npm run generate');
	process.exit(same ? 0 : 1);
}
writeFileSync(out, text);
console.log(`Wrote ${operations.length} operations, ${resources.length} resources, ${events.length} events, ${scopes.length} scopes`);
