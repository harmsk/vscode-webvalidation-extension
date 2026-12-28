/**
 * User-facing descriptions of failures when contacting the W3C validator.
 * Kept free of the vscode API so it can be unit tested.
 */

import { PUBLIC_SERVER, ValidatorServer } from './server';

export interface RequestErrorDescription {
	/** What happened and what the user can do about it */
	message: string,
	/** Technical detail for the log (error code, HTTP status, ...) */
	detail: string,
	/** Whether trying again later is likely to help */
	retryable: boolean,
	/**
	 * "unreachable" if no response was received from the server (network, DNS, TLS, timeout),
	 * "failed" if the server responded with an error or an unreadable result
	 */
	kind: 'unreachable' | 'failed',
}

/** "The W3C validator" or "The validator at localhost:8888" */
const serverName = (server: ValidatorServer) => server.isPublic ? 'The W3C validator' : `The validator at ${server.host}`;

const DNS_CODES = ['ENOTFOUND', 'EAI_AGAIN'];
const CONNECTION_CODES = ['ECONNREFUSED', 'ECONNRESET', 'ETIMEDOUT', 'ENETUNREACH', 'EHOSTUNREACH', 'EPIPE', 'UND_ERR_SOCKET', 'UND_ERR_CONNECT_TIMEOUT'];
const TLS_CODES = [
	'CERT_HAS_EXPIRED', 'CERT_NOT_YET_VALID', 'DEPTH_ZERO_SELF_SIGNED_CERT', 'SELF_SIGNED_CERT_IN_CHAIN',
	'UNABLE_TO_GET_ISSUER_CERT', 'UNABLE_TO_GET_ISSUER_CERT_LOCALLY', 'UNABLE_TO_VERIFY_LEAF_SIGNATURE',
	'ERR_TLS_CERT_ALTNAME_INVALID',
];

/**
 * Describe an error thrown by fetch() (the request never got an HTTP response)
 */
export const describeFetchError = (error: unknown, timeoutMs: number, server: ValidatorServer = PUBLIC_SERVER): RequestErrorDescription => {
	const err = error as Error & { cause?: { code?: string, message?: string } };
	const code = err?.cause?.code;
	const detail = code ?? err?.cause?.message ?? err?.message ?? String(error);
	const host = server.host;
	const kind = 'unreachable';

	if (err?.name === 'TimeoutError' || err?.name === 'AbortError') {
		return {
			message: `${serverName(server)} did not respond within ${Math.round(timeoutMs / 1000)} seconds. `
				+ (server.isPublic ? 'It may be slow or overloaded; try again in a few minutes.' : 'Check that the validator server is running and not overloaded.'),
			detail: `request timed out after ${timeoutMs} ms`,
			retryable: true,
			kind,
		};
	}
	if (code && DNS_CODES.includes(code)) {
		return {
			message: server.isPublic
				? `Could not find ${host}. Check your internet connection (and proxy settings, if you use one).`
				: `Could not find ${host}. Check the webvalidator-nu.serverUrl setting.`,
			detail: `DNS lookup failed (${code})`,
			retryable: true,
			kind,
		};
	}
	if (code && CONNECTION_CODES.includes(code)) {
		return {
			message: server.isPublic
				? `Could not connect to ${host}. Check your internet connection, firewall, or proxy settings.`
				: `Could not connect to ${host}. Check that the validator server is running and that the webvalidator-nu.serverUrl setting is correct.`,
			detail: `connection failed (${code})`,
			retryable: true,
			kind,
		};
	}
	if (code && TLS_CODES.includes(code)) {
		return {
			message: `The secure connection to ${host} could not be verified. This usually means a network proxy or antivirus software is intercepting HTTPS traffic.`,
			detail: `TLS certificate error (${code})`,
			retryable: false,
			kind,
		};
	}
	return {
		message: `An unexpected network error occurred while contacting ${host}. See the log for details.`,
		detail: `network error (${detail})`,
		retryable: true,
		kind,
	};
};

/**
 * Describe an HTTP error response from the validator
 * @param retryAfter the value of the Retry-After header, if any
 */
export const describeHttpError = (status: number, statusText: string, retryAfter?: string | null, server: ValidatorServer = PUBLIC_SERVER): RequestErrorDescription => {
	const detail = `HTTP ${status}${statusText ? ` ${statusText}` : ''}`;
	const name = serverName(server);
	const kind = 'failed';

	if (status === 413) {
		return {
			message: `This file is too large for ${name.replace(/^The/, 'the')} to accept.`,
			detail,
			retryable: false,
			kind,
		};
	}
	if (status === 429) {
		const seconds = retryAfter && /^\d+$/.test(retryAfter) ? Number(retryAfter) : undefined;
		const wait = seconds !== undefined ? `in ${seconds} second${seconds === 1 ? '' : 's'}` : 'in a minute';
		return {
			message: `${name} is limiting requests because too many were sent. Try again ${wait}.`,
			detail,
			retryable: true,
			kind,
		};
	}
	if (status === 502 || status === 503 || status === 504) {
		return {
			message: `${name} is temporarily unavailable. Try again later.`,
			detail,
			retryable: true,
			kind,
		};
	}
	if (status >= 500) {
		return {
			message: `${name} ran into an internal error. Try again later.`,
			detail,
			retryable: true,
			kind,
		};
	}
	return {
		message: server.isPublic
			? `The W3C validator rejected the request (${detail}). Please report this if it keeps happening.`
			: `${name} rejected the request (${detail}). Check that the webvalidator-nu.serverUrl setting points to a W3C Nu validator.`,
		detail,
		retryable: false,
		kind,
	};
};

/**
 * Describe a request that was redirected to a page that isn't a validator result.
 * The public validator does this when it is down: requests are redirected to a status page.
 * @param url where the request ended up
 */
export const describeRedirect = (url: string, server: ValidatorServer = PUBLIC_SERVER): RequestErrorDescription => ({
	message: server.isPublic
		? `The W3C validator is unavailable: requests are being redirected to ${url}, which usually means the service is down. See that page, and try again later.`
		: `${serverName(server)} redirected the request to ${url}, which isn't a W3C Nu validator. Check the webvalidator-nu.serverUrl setting.`,
	detail: `redirected to ${url}`,
	retryable: server.isPublic,
	kind: 'failed',
});

/**
 * Describe a successful HTTP response whose body is not a valid validator result
 */
export const describeInvalidResponse = (reason: string, server: ValidatorServer = PUBLIC_SERVER): RequestErrorDescription => ({
	message: server.isPublic
		? 'The W3C validator sent back a response that could not be read. The service may be having problems; try again later.'
		: `${serverName(server)} sent back a response that could not be read. Check that the webvalidator-nu.serverUrl setting points to a W3C Nu validator.`,
	detail: `invalid response (${reason})`,
	retryable: true,
	kind: 'failed',
});
