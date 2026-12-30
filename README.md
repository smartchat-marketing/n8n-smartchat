# n8n-nodes-smartchat

Official [n8n](https://n8n.io) nodes for [SmartChat](https://smartchat.marketing), the WhatsApp marketing platform for small businesses: contacts, WhatsApp messages, newsletters, automations and SmartChat AI.

Version 1 is built against the SmartChat API v1 (`https://api.smartchat.marketing/v1`). Full API reference: <https://docs.smartchat.marketing/en/api/>.

## Installation

In n8n: **Settings > Community Nodes > Install** and enter `n8n-nodes-smartchat`.
See the [n8n community nodes guide](https://docs.n8n.io/integrations/community-nodes/installation/).

## Credentials

- **OAuth2 (recommended):** click *Connect*, sign in to SmartChat and allow access. On n8n Cloud nothing else is needed. On a self-hosted n8n, register a client for your own OAuth redirect URL at `https://mcp.smartchat.marketing/oauth/register` and enter its Client ID.
- **API Key:** create a key in SmartChat under *Settings > API keys* (starts with `sc_`) and paste it into the *SmartChat API* credential.

## SmartChat node

Every operation of the SmartChat API v1:

| Resource | Operations |
|---|---|
| Account | Get Account Overview, Get Opt-In Status |
| AI Reply | Get AI Reply Settings, Update AI Reply Settings, List Learned Answers, Create Learned Answer, Update Learned Answer |
| Automations | Get Automation Catalog, List Automations, Create Automation, Get Automation, Update Automation, Get Inbound Webhook, List Automation Runs, Create Automation Run, Set Automation Status |
| Billing | Get Billing, List Credit History, List Invoices |
| Business Profile | Get Business Profile, Update Business Profile |
| Contacts | Create Contact Export, Get Contact Export, Search Contacts, Create Contact, Get Contact, Update Contact, Unsubscribe Contact, Tag Contacts, Create Opt-In Confirmations, List Tags |
| Conversations | List Conversations, Get Conversation, Update Conversation, Create Conversation Note, List Messages |
| Followups | List Followup Sequences, Create Followup Sequence, Get Followup Sequence, Update Followup Sequence, Get Followup Settings, Update Followup Settings |
| Knowledge | List Knowledge Documents, Search Knowledge |
| Landing | Get Landing Catalog, Get Landing Page, Apply Landing Page Ops, Publish Landing Page, Restore Landing Page |
| Media | List Media, Create Media |
| Meta | List Events, Get Me |
| Newsletters | List Newsletters, Create Newsletter, Get Newsletter, Update Newsletter, Control Newsletter, Send Newsletter, Get Newsletter Send Preview, Send Test Newsletter |
| Sends | Send Text Message, Send Template Message, Get Send |
| Stats | Get Stats |
| Team | List Team Members |
| Templates | Create Template Submissions, List Templates, Create Template, Get Template, Update Template |
| Webhooks | Redeliver Webhook Delivery, List Webhook Endpoints, Create Webhook Endpoint, Get Webhook Endpoint, Update Webhook Endpoint, Unsubscribe Webhook Endpoint, List Webhook Deliveries, Enable Webhook Endpoint, Replay Webhook Events, Rotate Webhook Secret, Test Webhook Endpoint |

List operations offer *Return All* or a *Limit*. Optional fields are under *Additional Fields*. Fields that take objects or lists expect JSON.

## SmartChat Trigger

Subscribes a webhook endpoint in SmartChat when the workflow is activated and removes it when the workflow is deactivated. Every delivery is checked with the `SmartChat-Signature` header (HMAC-SHA256, 5 minutes tolerance); requests without a valid signature are rejected with 401.

Events: `contact.created` · `contact.updated` · `contact.tag_removed` · `contact.opted_out` · `conversation.created` · `message.received` · `message.sent` · `message.delivered` · `message.read` · `message.failed` · `webhook.test`

Your n8n must be reachable over HTTPS on port 443.

## Example workflow

1. **SmartChat Trigger** on `message.received`.
2. **SmartChat** node, resource *Contacts*, operation *Get Contact*, Contact ID from the trigger data.
3. Any node of your choice, for example a CRM or Google Sheets.

## Development

```bash
npm install
npm run generate   # rebuild nodes/SmartChat/generated/spec.ts from spec/openapi.json
npm run lint
npm test           # build + offline tests, no network
```

The operations are generated from `spec/openapi.json`, which is built from the SmartChat API register. After the API changed, copy the new `openapi.json` to `spec/` and run `npm run generate`. CI fails if the generated file is outdated.

Releases are published only by GitHub Actions (`.github/workflows/publish.yml`) with npm provenance.

## License

[MIT](LICENSE.md)
