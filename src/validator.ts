import {
	describeFetchError, describeHttpError, describeInvalidResponse, describeRedirect, RequestErrorDescription,
} from './requestErrors';
import { ValidatorServer } from './server';

export const REQUEST_TIMEOUT_MS = 30_000;
// eslint-disable-next-line @typescript-eslint/no-require-imports
const USER_AGENT = `vscode-webvalidator-nu/${require('../package.json').version}`;

/**
 * A message (issue) returned by the W3C Nu validator.
 * Lines and columns are 1-based; lastColumn is inclusive.
 * @see https://github.com/validator/validator/wiki/Output-%C2%BB-JSON
 */
export interface IMessage {
	/** "error", "info" or "non-document-error" */
	type: string,
	/** e.g. "warning" for type "info", or "fatal" for type "error" */
	subType?: string,
	message: string,
	/** Omitted by the validator when the issue starts and ends on the same line */
	firstLine?: number,
	/** Omitted for messages that are not about a position in the document */
	lastLine?: number,
	firstColumn?: number,
	lastColumn?: number,
	/** A snippet of the document around the issue */
	extract?: string,
	/** Offset of the issue within `extract` (not a column in the line) */
	hiliteStart?: number,
	hiliteLength?: number,
}

export type ValidationOutcome =
	| { kind: 'ok', messages: IMessage[], validatedText: string }
	| { kind: 'error', error: RequestErrorDescription }
	| { kind: 'cancelled' };

/**
 * Send a document's text to a W3C Nu validator server.
 * Partial HTML documents (without a doctype) are wrapped in a minimal page first,
 * and the line numbers of the returned messages are mapped back to the document.
 * @param text the document text
 * @param languageId "html" or "css"
 * @param server the validator server to use
 * @param signal aborts the request (the outcome is then "cancelled")
 */
export const requestValidation = async (text: string, languageId: string, server: ValidatorServer, signal?: AbortSignal): Promise<ValidationOutcome> => {
	const isHTML = languageId.toLowerCase() === 'html';
	const partial = isHTML && isPartialHTML(text);
	const { content, addedLines } = partial ? wrapPartialHTML(text) : { content: text, addedLines: 0 };

	// Abort on either a timeout or the caller's signal
	const controller = new AbortController();
	let timedOut = false;
	const timer = setTimeout(() => {
		timedOut = true;
		controller.abort();
	}, REQUEST_TIMEOUT_MS);
	const onCallerAbort = () => controller.abort();
	if (signal?.aborted)
		controller.abort();
	signal?.addEventListener('abort', onCallerAbort, { once: true });

	try {
		let response: Response;
		try {
			response = await fetch(server.endpoint, {
				method: 'POST',
				headers: {
					'Content-Type': `text/${languageId.toLowerCase()}; charset=utf-8`,
					'User-Agent': USER_AGENT,
				},
				body: content,
				signal: controller.signal,
			});
		} catch (error) {
			return abortedOutcome() ?? { kind: 'error', error: describeFetchError(error, REQUEST_TIMEOUT_MS, server) };
		}

		if (!response.ok)
			return { kind: 'error', error: describeHttpError(response.status, response.statusText, response.headers.get('Retry-After'), server) };

		// e.g. the public validator redirects to a status page (HTML) when it is down
		const contentType = response.headers.get('Content-Type') ?? '';
		if (!/json/i.test(contentType)) {
			return {
				kind: 'error',
				error: response.redirected
					? describeRedirect(response.url, server)
					: describeInvalidResponse(`content type is "${contentType}", not JSON`, server),
			};
		}

		let data: { messages?: IMessage[] };
		try {
			data = await response.json() as { messages?: IMessage[] };
		} catch (error) {
			return abortedOutcome() ?? { kind: 'error', error: describeInvalidResponse(`body is not JSON: ${(error as Error).message}`, server) };
		}
		if (!Array.isArray(data?.messages))
			return { kind: 'error', error: describeInvalidResponse('no "messages" list in the response', server) };

		const messages = partial
			? unwrapPartialHTMLMessages(data.messages, addedLines, text.split(/\r?\n/).length)
			: data.messages;
		return { kind: 'ok', messages, validatedText: text };
	} finally {
		clearTimeout(timer);
		signal?.removeEventListener('abort', onCallerAbort);
	}

	function abortedOutcome(): ValidationOutcome | undefined {
		if (timedOut)
			return { kind: 'error', error: describeFetchError(Object.assign(new Error('timeout'), { name: 'TimeoutError' }), REQUEST_TIMEOUT_MS, server) };
		if (signal?.aborted)
			return { kind: 'cancelled' };
		return undefined;
	}
};

/**
 * An HTML document without a doctype is considered a partial document (e.g. a template fragment)
 */
export const isPartialHTML = (text: string): boolean =>
	// The doctype is case-insensitive and may be preceded by a BOM or whitespace
	!/^\uFEFF?\s*<!doctype\s+html/i.test(text);

/**
 * Wrap a partial HTML document in the minimal structure required by the validator.
 * The original text is inserted verbatim on its own lines so that line and column
 * numbers reported by the validator map back to the document by a fixed line offset.
 * @return the wrapped content and the number of lines added before the original text
 */
export const wrapPartialHTML = (text: string): { content: string, addedLines: number } => {
	const hasBody = /^\s*<body[\s>]/i.test(text);

	const headerLines = [
		'<!DOCTYPE html>',
		'<html lang="en">',
		'<head>',
		'<title>Partial HTML Document</title>',
		'</head>',
	];
	const footerLines = ['</html>'];
	if (!hasBody) {
		headerLines.push('<body>');
		footerLines.unshift('</body>');
	}

	return {
		content: [...headerLines, text, ...footerLines].join('\n'),
		addedLines: headerLines.length,
	};
};

/**
 * Shift the line numbers of validator messages back to the original (unwrapped) document,
 * clamping them to its 1-based line range
 */
export const unwrapPartialHTMLMessages = (messages: IMessage[], addedLines: number, lineCount: number): IMessage[] => {
	const toDocumentLine = (line: number) => Math.min(Math.max(line - addedLines, 1), lineCount);
	return messages.map(message => ({
		...message,
		firstLine: message.firstLine === undefined ? undefined : toDocumentLine(message.firstLine),
		lastLine: message.lastLine === undefined ? undefined : toDocumentLine(message.lastLine),
	}));
};
