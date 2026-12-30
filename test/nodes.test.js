// Offline tests (no network): the HTTP helper is a mock that records every call.
const test = require('node:test');
const assert = require('node:assert');
const { createHmac } = require('node:crypto');
const { execFileSync } = require('node:child_process');
const path = require('node:path');
const { SmartChat } = require('../dist/nodes/SmartChat/SmartChat.node.js');
const { SmartChatTrigger, verifySignature } = require('../dist/nodes/SmartChatTrigger/SmartChatTrigger.node.js');
const { OPERATIONS, EVENTS, BASE_URL } = require('../dist/nodes/SmartChat/generated/spec.js');

function execCtx(params, responses, items = [{ json: {} }]) {
	const calls = [];
	const ctx = {
		getInputData: () => items,
		getNode: () => ({ name: 'SmartChat', type: 'n8n-nodes-smartchat.smartChat', typeVersion: 1, parameters: {} }),
		getNodeParameter: (name, _i, fallback) => (name in params ? params[name] : fallback),
		continueOnFail: () => false,
		helpers: {
			httpRequestWithAuthentication: async (cred, opts) => {
				calls.push({ cred, ...opts });
				return responses.shift() ?? {};
			},
			returnJsonArray: (d) => (Array.isArray(d) ? d : [d]).map((json) => ({ json })),
			constructExecutionMetaData: (d, { itemData }) => d.map((x) => ({ ...x, pairedItem: itemData })),
		},
	};
	return { ctx, calls };
}

test('generated file matches spec/openapi.json', () => {
	execFileSync('node', [path.join(__dirname, '..', 'scripts', 'generate.mjs'), '--check'], { stdio: 'pipe' });
});

test('every API operation is in the node, unique values', () => {
	assert.ok(OPERATIONS.length >= 80);
	assert.strictEqual(new Set(OPERATIONS.map((o) => o.value)).size, OPERATIONS.length);
	assert.strictEqual(BASE_URL, 'https://api.smartchat.marketing/v1');
	const props = new SmartChat().description.properties;
	for (const o of OPERATIONS) {
		const sel = props.find((p) => p.name === 'operation' && p.displayOptions.show.resource[0] === o.resource);
		assert.ok(sel.options.some((x) => x.value === o.value), o.value);
	}
});

test('create contact: POST /contacts with required + optional fields, API key', async () => {
	const { ctx, calls } = execCtx(
		{ authentication: 'apiKey', resource: 'contacts', operation: 'create_contact', additionalFields: { name: 'Mia', phone: '+4915112345678' } },
		[{ object: 'contact', id: 'con_1' }],
	);
	const out = await new SmartChat().execute.call(ctx);
	assert.strictEqual(calls[0].cred, 'smartChatApi');
	assert.strictEqual(calls[0].method, 'POST');
	assert.strictEqual(calls[0].url, `${BASE_URL}/contacts`);
	assert.deepStrictEqual(calls[0].body, { name: 'Mia', phone: '+4915112345678' });
	assert.strictEqual(out[0][0].json.id, 'con_1');
});

test('send text message: oneOf variant sets type=text, OAuth2 credential', async () => {
	const { ctx, calls } = execCtx(
		{ resource: 'sends', operation: 'send_text_message', contact_id: 'con_1', text: 'Hallo' },
		[{ id: 'snd_1' }],
	);
	await new SmartChat().execute.call(ctx);
	assert.strictEqual(calls[0].cred, 'smartChatOAuth2Api');
	assert.deepStrictEqual(calls[0].body, { type: 'text', contact_id: 'con_1', text: 'Hallo' });
});

test('path parameter is URL-encoded', async () => {
	const { ctx, calls } = execCtx({ resource: 'contacts', operation: 'get_contact', contact_id: 'con_a/b' }, [{}]);
	await new SmartChat().execute.call(ctx);
	assert.strictEqual(calls[0].url, `${BASE_URL}/contacts/con_a%2Fb`);
	assert.strictEqual(calls[0].method, 'GET');
});

test('return all follows next_cursor', async () => {
	const { ctx, calls } = execCtx(
		{ resource: 'contacts', operation: 'search_contacts', returnAll: true, additionalFields: { query: 'mia' } },
		[
			{ data: [{ id: 1 }, { id: 2 }], has_more: true, next_cursor: 'c2' },
			{ data: [{ id: 3 }], has_more: false, next_cursor: null },
		],
	);
	const out = await new SmartChat().execute.call(ctx);
	assert.strictEqual(out[0].length, 3);
	assert.deepStrictEqual(calls[1].qs, { query: 'mia', limit: 100, cursor: 'c2' });
});

test('limit stops early', async () => {
	const { ctx, calls } = execCtx(
		{ resource: 'contacts', operation: 'search_contacts', returnAll: false, limit: 2, additionalFields: {} },
		[{ data: [{ id: 1 }, { id: 2 }], has_more: true, next_cursor: 'c2' }],
	);
	const out = await new SmartChat().execute.call(ctx);
	assert.strictEqual(out[0].length, 2);
	assert.strictEqual(calls.length, 1);
	assert.strictEqual(calls[0].qs.limit, 2);
});

test('invalid JSON field gives a clear error', async () => {
	const op = OPERATIONS.find((o) => o.body.some((f) => f.type === 'json' && f.required));
	const params = { resource: op.resource, operation: op.value, additionalFields: {} };
	for (const f of [...op.pathParams, ...op.query, ...op.body].filter((x) => x.required)) params[f.name] = f.type === 'json' ? '{nope' : 'x';
	const { ctx } = execCtx(params, []);
	await assert.rejects(new SmartChat().execute.call(ctx), /must contain valid JSON/);
});

function hookCtx(params, responses, staticData = {}) {
	const calls = [];
	return {
		calls,
		staticData,
		ctx: {
			getNode: () => ({ name: 'T' }),
			getNodeParameter: (n, _i, f) => (n in params ? params[n] : f),
			getNodeWebhookUrl: () => 'https://n8n.example.com/webhook/abc/webhook',
			getWorkflowStaticData: () => staticData,
			logger: { warn: () => {} },
			helpers: {
				httpRequestWithAuthentication: async (cred, opts) => {
					calls.push({ cred, ...opts });
					const r = responses.shift();
					if (r instanceof Error) throw r;
					return r ?? {};
				},
			},
		},
	};
}

test('trigger subscribes, stores secret, unsubscribes', async () => {
	const t = new SmartChatTrigger();
	assert.deepStrictEqual(t.description.properties[1].options.map((o) => o.value), EVENTS.map((e) => e.value));
	const h = hookCtx({ events: ['message.received'] }, [{ id: 'whe_1', secret: 'whsec_x', url: 'https://n8n.example.com/webhook/abc/webhook' }, {}]);
	assert.strictEqual(await t.webhookMethods.default.checkExists.call(h.ctx), false);
	await t.webhookMethods.default.create.call(h.ctx);
	assert.deepStrictEqual(h.calls[0].body, { url: 'https://n8n.example.com/webhook/abc/webhook', description: 'n8n', enabled_events: ['message.received'] });
	assert.strictEqual(h.staticData.endpointId, 'whe_1');
	assert.strictEqual(h.staticData.secret, 'whsec_x');
	await t.webhookMethods.default.delete.call(h.ctx);
	assert.strictEqual(h.calls[1].method, 'DELETE');
	assert.strictEqual(h.calls[1].url, `${BASE_URL}/webhook-endpoints/whe_1`);
	assert.strictEqual(h.staticData.endpointId, undefined);
});

test('signature check: valid, rotated, wrong, too old', () => {
	const body = '{"type":"message.received"}';
	const now = 1_800_000_000_000;
	const t = now / 1000;
	const sig = (s) => createHmac('sha256', s).update(`${t}.${body}`).digest('hex');
	assert.ok(verifySignature(`t=${t},v1=${sig('whsec_a')}`, body, 'whsec_a', now));
	assert.ok(verifySignature(`t=${t},v1=${sig('whsec_new')},v1=${sig('whsec_a')}`, body, 'whsec_a', now));
	assert.ok(!verifySignature(`t=${t},v1=${sig('whsec_b')}`, body, 'whsec_a', now));
	assert.ok(!verifySignature(`t=${t - 301},v1=${sig('whsec_a')}`, body, 'whsec_a', now));
	assert.ok(!verifySignature(undefined, body, 'whsec_a', now));
});

test('webhook rejects bad signature with 401, accepts good one', async () => {
	const t = new SmartChatTrigger();
	const body = { type: 'message.received', data: { id: 'msg_1' } };
	const raw = JSON.stringify(body);
	const ts = Math.floor(Date.now() / 1000);
	const good = `t=${ts},v1=${createHmac('sha256', 'whsec_a').update(`${ts}.${raw}`).digest('hex')}`;
	let status;
	const mk = (header) => ({
		getRequestObject: () => ({ body, rawBody: Buffer.from(raw) }),
		getResponseObject: () => ({ status: (s) => ((status = s), { send: () => {} }) }),
		getHeaderData: () => ({ 'smartchat-signature': header }),
		getWorkflowStaticData: () => ({ secret: 'whsec_a' }),
		helpers: { returnJsonArray: (d) => [{ json: d }] },
	});
	const bad = await t.webhook.call(mk('t=1,v1=00'));
	assert.strictEqual(status, 401);
	assert.ok(bad.noWebhookResponse);
	const ok = await t.webhook.call(mk(good));
	assert.strictEqual(ok.workflowData[0][0].json.data.id, 'msg_1');
});

test('defaults point to existing values', () => {
	const props = new SmartChat().description.properties;
	const res = props.find((p) => p.name === 'resource');
	assert.ok(res.options.some((o) => o.value === res.default));
	for (const sel of props.filter((p) => p.name === 'operation')) assert.ok(sel.options.some((o) => o.value === sel.default));
});
