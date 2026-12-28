import * as assert from 'assert';
import { displayUrl, parseServerUrl, PUBLIC_SERVER } from '../../server';

const parse = (value: string) => {
	const setting = parseServerUrl(value);
	assert.ok(setting.ok, `expected "${value}" to be valid`);
	return setting.server;
};

suite('serverUrl setting', () => {

	test('empty means the public server', () => {
		for (const value of ['', '  ', undefined])
			assert.deepStrictEqual(parseServerUrl(value), { ok: true, server: PUBLIC_SERVER });
	});

	test('a server root gets the JSON output option', () => {
		const server = parse('http://localhost:8888');
		assert.strictEqual(server.endpoint, 'http://localhost:8888/?out=json');
		assert.strictEqual(server.host, 'localhost:8888');
		assert.ok(!server.isPublic);
		assert.strictEqual(displayUrl(server), 'http://localhost:8888/');
	});

	test('a path is kept, and any query or fragment is replaced', () => {
		assert.strictEqual(parse('https://example.com/nu').endpoint, 'https://example.com/nu/?out=json');
		assert.strictEqual(parse(' https://example.com/nu/?out=html#x ').endpoint, 'https://example.com/nu/?out=json');
	});

	test('the public server given explicitly is still the public server', () => {
		assert.ok(parse('https://validator.w3.org/nu/').isPublic);
	});

	test('invalid values are rejected with a reason', () => {
		for (const value of ['localhost:8888', 'not a url', 'ftp://example.com/', 'http://user:secret@example.com/']) {
			const setting = parseServerUrl(value);
			assert.ok(!setting.ok, `expected "${value}" to be rejected`);
			assert.ok(setting.reason.length > 0);
		}
	});
});
