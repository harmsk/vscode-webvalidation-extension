/**
 * The W3C Nu validator server that documents are sent to.
 * Kept free of the vscode API so it can be unit tested.
 */

export interface ValidatorServer {
	/** URL that documents are POSTed to (with `out=json`) */
	endpoint: string,
	/** Host (and port) shown in messages, e.g. "validator.w3.org" or "localhost:8888" */
	host: string,
	/** Whether this is the public W3C server, validator.w3.org */
	isPublic: boolean,
}

export const PUBLIC_HOST = 'validator.w3.org';

export const PUBLIC_SERVER: ValidatorServer = {
	endpoint: `https://${PUBLIC_HOST}/nu/?out=json`,
	host: PUBLIC_HOST,
	isPublic: true,
};

export type ServerSetting =
	| { ok: true, server: ValidatorServer }
	| { ok: false, reason: string };

/**
 * Parse the serverUrl setting
 * @param value the setting value: empty for the public server, otherwise the URL of a
 * Nu validator server, e.g. "http://localhost:8888" or "https://example.com/nu/"
 */
export const parseServerUrl = (value: string | undefined): ServerSetting => {
	const text = (value ?? '').trim();
	if (!text)
		return { ok: true, server: PUBLIC_SERVER };

	let url: URL;
	try {
		url = new URL(text);
	} catch {
		return { ok: false, reason: `"${text}" is not a valid URL.` };
	}
	if (url.protocol !== 'http:' && url.protocol !== 'https:')
		return { ok: false, reason: `"${text}" must start with http:// or https://.` };
	if (url.username || url.password)
		return { ok: false, reason: 'The URL must not contain a user name or password.' };

	// The validator answers at the given path; ask it for JSON
	if (!url.pathname.endsWith('/'))
		url.pathname += '/';
	url.search = '';
	url.hash = '';
	url.searchParams.set('out', 'json');

	return {
		ok: true,
		server: { endpoint: url.toString(), host: url.host, isPublic: url.hostname === PUBLIC_HOST },
	};
};

/**
 * @return the server URL without the `out=json` query, for display
 */
export const displayUrl = (server: ValidatorServer): string => server.endpoint.replace(/\?out=json$/, '');
