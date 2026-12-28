/**
 * User-facing descriptions of failures when contacting the W3C validator.
 * Kept free of the vscode API so it can be unit tested.
 */

export const VALIDATOR_HOST = 'validator.w3.org';

export interface RequestErrorDescription {
	/** What happened and what the user can do about it */
	message: string,
	/** Technical detail for the log (error code, HTTP status, ...) */
	detail: string,
	/** Whether trying again later is likely to help */
	retryable: boolean,
}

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
export const describeFetchError = (error: unknown, timeoutMs: number): RequestErrorDescription => {
	const err = error as Error & { cause?: { code?: string, message?: string } };
	const code = err?.cause?.code;
	const detail = code ?? err?.cause?.message ?? err?.message ?? String(error);

	if (err?.name === 'TimeoutError' || err?.name === 'AbortError') {
		return {
			message: `The W3C validator did not respond within ${Math.round(timeoutMs / 1000)} seconds. It may be slow or overloaded; try again in a few minutes.`,
			detail: `request timed out after ${timeoutMs} ms`,
			retryable: true,
		};
	}
	if (code && DNS_CODES.includes(code)) {
		return {
			message: `Could not find ${VALIDATOR_HOST}. Check your internet connection (and proxy settings, if you use one).`,
			detail: `DNS lookup failed (${code})`,
			retryable: true,
		};
	}
	if (code && CONNECTION_CODES.includes(code)) {
		return {
			message: `Could not connect to ${VALIDATOR_HOST}. Check your internet connection, firewall, or proxy settings.`,
			detail: `connection failed (${code})`,
			retryable: true,
		};
	}
	if (code && TLS_CODES.includes(code)) {
		return {
			message: `The secure connection to ${VALIDATOR_HOST} could not be verified. This usually means a network proxy or antivirus software is intercepting HTTPS traffic.`,
			detail: `TLS certificate error (${code})`,
			retryable: false,
		};
	}
	return {
		message: `An unexpected network error occurred while contacting ${VALIDATOR_HOST}. See the log for details.`,
		detail: `network error (${detail})`,
		retryable: true,
	};
};

/**
 * Describe an HTTP error response from the validator
 * @param retryAfter the value of the Retry-After header, if any
 */
export const describeHttpError = (status: number, statusText: string, retryAfter?: string | null): RequestErrorDescription => {
	const detail = `HTTP ${status}${statusText ? ` ${statusText}` : ''}`;

	if (status === 413) {
		return {
			message: 'This file is too large for the W3C validator to accept.',
			detail,
			retryable: false,
		};
	}
	if (status === 429) {
		const seconds = retryAfter && /^\d+$/.test(retryAfter) ? Number(retryAfter) : undefined;
		const wait = seconds !== undefined ? `in ${seconds} second${seconds === 1 ? '' : 's'}` : 'in a minute';
		return {
			message: `The W3C validator is limiting requests because too many were sent. Try again ${wait}.`,
			detail,
			retryable: true,
		};
	}
	if (status === 502 || status === 503 || status === 504) {
		return {
			message: 'The W3C validator is temporarily unavailable. Try again later.',
			detail,
			retryable: true,
		};
	}
	if (status >= 500) {
		return {
			message: 'The W3C validator ran into an internal error. Try again later.',
			detail,
			retryable: true,
		};
	}
	return {
		message: `The W3C validator rejected the request (${detail}). Please report this if it keeps happening.`,
		detail,
		retryable: false,
	};
};

/**
 * Describe a successful HTTP response whose body is not a valid validator result
 */
export const describeInvalidResponse = (reason: string): RequestErrorDescription => ({
	message: 'The W3C validator sent back a response that could not be read. The service may be having problems; try again later.',
	detail: `invalid response (${reason})`,
	retryable: true,
});
