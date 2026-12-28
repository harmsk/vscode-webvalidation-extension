import * as assert from 'assert';
import { describeFetchError, describeHttpError, describeInvalidResponse } from '../../requestErrors';

const fetchError = (code: string) => Object.assign(new TypeError('fetch failed'), { cause: { code } });
const timeoutError = () => Object.assign(new Error('The operation was aborted due to timeout'), { name: 'TimeoutError' });

suite('Request error messages', () => {

	test('timeout mentions the time limit and is retryable', () => {
		const d = describeFetchError(timeoutError(), 30_000);
		assert.match(d.message, /did not respond within 30 seconds/);
		assert.ok(d.retryable);
	});

	test('DNS failure points at the internet connection', () => {
		for (const code of ['ENOTFOUND', 'EAI_AGAIN']) {
			const d = describeFetchError(fetchError(code), 30_000);
			assert.match(d.message, /Could not find validator\.w3\.org.*internet connection/);
			assert.match(d.detail, new RegExp(code));
			assert.ok(d.retryable);
		}
	});

	test('connection failure mentions firewall/proxy', () => {
		const d = describeFetchError(fetchError('ECONNREFUSED'), 30_000);
		assert.match(d.message, /Could not connect.*firewall, or proxy/);
		assert.match(d.detail, /ECONNREFUSED/);
	});

	test('TLS failure explains interception and is not retryable', () => {
		const d = describeFetchError(fetchError('SELF_SIGNED_CERT_IN_CHAIN'), 30_000);
		assert.match(d.message, /could not be verified.*intercepting HTTPS/);
		assert.ok(!d.retryable);
	});

	test('unknown errors keep the technical detail for the log', () => {
		const d = describeFetchError(fetchError('EWEIRD'), 30_000);
		assert.match(d.message, /unexpected network error/);
		assert.match(d.detail, /EWEIRD/);
		assert.match(describeFetchError(new Error('boom'), 30_000).detail, /boom/);
	});

	test('HTTP status codes', () => {
		assert.match(describeHttpError(413, 'Payload Too Large').message, /too large/);
		assert.ok(!describeHttpError(413, '').retryable);

		assert.match(describeHttpError(429, 'Too Many Requests', '30').message, /Try again in 30 seconds/);
		assert.match(describeHttpError(429, 'Too Many Requests', null).message, /Try again in a minute/);

		for (const status of [502, 503, 504])
			assert.match(describeHttpError(status, '').message, /temporarily unavailable/);
		assert.match(describeHttpError(500, 'Internal Server Error').message, /internal error/);

		const d = describeHttpError(400, 'Bad Request');
		assert.match(d.message, /rejected the request \(HTTP 400 Bad Request\)/);
		assert.ok(!d.retryable);
	});

	test('invalid response', () => {
		const d = describeInvalidResponse('body is not JSON');
		assert.match(d.message, /could not be read/);
		assert.match(d.detail, /body is not JSON/);
	});
});
