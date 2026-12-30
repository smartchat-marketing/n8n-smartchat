import type { Icon, ICredentialType, INodeProperties } from 'n8n-workflow';

// OAuth 2 with PKCE against the SmartChat authorization server.
// The scope line is written by scripts/generate.mjs from the API register (all scopes of the preset "all").
export class SmartChatOAuth2Api implements ICredentialType {
	name = 'smartChatOAuth2Api';

	extends = ['oAuth2Api'];

	displayName = 'SmartChat OAuth2 API';

	icon: Icon = { light: 'file:../icons/smartchat.svg', dark: 'file:../icons/smartchat.svg' };

	documentationUrl = 'https://docs.smartchat.marketing/en/api/';

	properties: INodeProperties[] = [
		{ displayName: 'Grant Type', name: 'grantType', type: 'hidden', default: 'pkce' },
		{
			displayName: 'Authorization URL',
			name: 'authUrl',
			type: 'hidden',
			default: 'https://mcp.smartchat.marketing/oauth/authorize',
			required: true,
		},
		{
			displayName: 'Access Token URL',
			name: 'accessTokenUrl',
			type: 'hidden',
			default: 'https://mcp.smartchat.marketing/oauth/token',
			required: true,
		},
		{
			displayName: 'Client ID',
			name: 'clientId',
			type: 'string',
			default: 'scc_f29750650d047d787487abe8af2e6ff1',
			required: true,
			description:
				'Keep the default on n8n Cloud. On a self-hosted n8n, register your own client with your OAuth redirect URL at https://mcp.smartchat.marketing/oauth/register and enter its ID here.',
		},
		{
			displayName: 'Client Secret',
			name: 'clientSecret',
			type: 'string',
			typeOptions: { password: true },
			default: '',
			description: 'Leave empty. SmartChat uses PKCE, a client secret is not needed.',
		},
		{ displayName: 'Scope', name: 'scope', type: 'hidden', default: 'contacts:read contacts:write contacts:unsubscribe sends:read sends:create inbox:read inbox:write templates:read templates:write templates:submit newsletters:read newsletters:write newsletters:send newsletters:test followups:read followups:write automations:read automations:write automations:run hooks:read_secret landing:read landing:write landing:publish ai:settings_read ai:settings knowledge:read knowledge:write media:read media:write settings:read settings:write webhooks:read webhooks:write connections:read connections:run stats:read team:read account:read offline_access' },
		{ displayName: 'Auth URI Query Parameters', name: 'authQueryParameters', type: 'hidden', default: '' },
		{ displayName: 'Authentication', name: 'authentication', type: 'hidden', default: 'body' },
	];
}
