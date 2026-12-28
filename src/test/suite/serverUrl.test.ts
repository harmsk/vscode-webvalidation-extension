import * as assert from 'assert';
import * as http from 'http';
import { AddressInfo } from 'net';
import * as vscode from 'vscode';
import { DIAGNOSTIC_SOURCE } from '../../diagnostics';
import { parseServerUrl, ValidatorServer } from '../../server';
import { CONFIG_SECTION, isLiveValidationEnabled } from '../../utils';
import { CHANGE_DELAY_MS } from '../../validation';
import { requestValidation } from '../../validator';

interface ReceivedRequest {
	url: string,
	contentType: string,
	body: string,
}

/** Temporarily change settings of this extension for the duration of `fn` */
const withSettings = async (settings: Record<string, unknown>, fn: () => Promise<void> | void) => {
	const config = () => vscode.workspace.getConfiguration(CONFIG_SECTION);
	try {
		for (const [key, value] of Object.entries(settings))
			await config().update(key, value, vscode.ConfigurationTarget.Global);
		await fn();
	} finally {
		for (const key of Object.keys(settings))
			await config().update(key, undefined, vscode.ConfigurationTarget.Global);
	}
};

const sleep = (ms: number) => new Promise(resolve => setTimeout(resolve, ms));

const waitFor = async (condition: () => boolean, timeoutMs: number, what: string) => {
	const deadline = Date.now() + timeoutMs;
	while (!condition()) {
		if (Date.now() > deadline)
			assert.fail(`Timed out waiting for ${what}`);
		await sleep(50);
	}
};

const toServer = (url: string): ValidatorServer => {
	const setting = parseServerUrl(url);
	assert.ok(setting.ok);
	return setting.server;
};

/**
 * Append text to a document, as if typed.
 * Typing a complete tag such as "<p>" would make VS Code's HTML support auto-close it,
 * changing the document under the next edit, so tests only type text and closing tags.
 */
const type = async (document: vscode.TextDocument, text: string) => {
	const edit = new vscode.WorkspaceEdit();
	edit.insert(document.uri, document.positionAt(document.getText().length), text);
	assert.ok(await vscode.workspace.applyEdit(edit));
};

/** Open an HTML document in an editor and type text at its end */
const openAndType = async (content: string, typed: string) => {
	const document = await vscode.workspace.openTextDocument({ language: 'html', content });
	await vscode.window.showTextDocument(document);
	await type(document, typed);
	return document;
};

const ourDiagnostics = (document: vscode.TextDocument) =>
	vscode.languages.getDiagnostics(document.uri).filter(d => d.source === DIAGNOSTIC_SOURCE);

suite('Custom validator server (serverUrl)', function () {
	this.timeout(15_000);

	/**
	 * A stand-in for a Nu validator server: records requests and reports one error on line 1.
	 * Under /down/ it acts like the public validator during an outage: it redirects to an HTML status page.
	 * Under /not-json/ it answers with an HTML page.
	 */
	let mock: http.Server;
	let mockUrl: string;
	const received: ReceivedRequest[] = [];

	suiteSetup(async () => {
		mock = http.createServer((req, res) => {
			let body = '';
			req.setEncoding('utf8');
			req.on('data', chunk => body += chunk);
			req.on('end', () => {
				if (req.url?.startsWith('/down/')) {
					res.writeHead(307, { Location: '/status' });
					return res.end();
				}
				if (req.url === '/status' || req.url?.startsWith('/not-json/')) {
					res.writeHead(200, { 'Content-Type': 'text/html' });
					return res.end('<!DOCTYPE html><title>Status</title>');
				}
				received.push({ url: req.url ?? '', contentType: req.headers['content-type'] ?? '', body });
				res.writeHead(200, { 'Content-Type': 'application/json' });
				res.end(JSON.stringify({
					messages: [{ type: 'error', lastLine: 1, firstColumn: 1, lastColumn: 3, message: 'mock error' }],
				}));
			});
		});
		await new Promise<void>(resolve => mock.listen(0, '127.0.0.1', resolve));
		mockUrl = `http://127.0.0.1:${(mock.address() as AddressInfo).port}`;
	});

	suiteTeardown(async () => {
		await vscode.commands.executeCommand('workbench.action.closeAllEditors');
		await new Promise(resolve => mock.close(resolve));
	});

	setup(() => { received.length = 0; });

	test('requests are sent to the configured server', async () => {
		const outcome = await requestValidation('<!DOCTYPE html>\n<p>x</p>', 'html', toServer(mockUrl));
		assert.strictEqual(outcome.kind, 'ok');
		assert.strictEqual(outcome.kind === 'ok' && outcome.messages[0].message, 'mock error');
		assert.strictEqual(received.length, 1);
		assert.strictEqual(received[0].url, '/?out=json');
		assert.match(received[0].contentType, /^text\/html/);
	});

	test('a server that is not running is reported as unreachable, by name', async () => {
		// Find a port that nothing listens on
		const closed = http.createServer();
		await new Promise<void>(resolve => closed.listen(0, '127.0.0.1', resolve));
		const port = (closed.address() as AddressInfo).port;
		await new Promise(resolve => closed.close(resolve));

		const outcome = await requestValidation('<p>x</p>', 'html', toServer(`http://127.0.0.1:${port}`));
		assert.strictEqual(outcome.kind, 'error');
		if (outcome.kind === 'error') {
			assert.strictEqual(outcome.error.kind, 'unreachable');
			assert.match(outcome.error.message, new RegExp(`Could not connect to 127\\.0\\.0\\.1:${port}`));
		}
	});

	test('a redirect to a status page is reported as such, not as an unreadable response', async () => {
		const outcome = await requestValidation('p {}', 'css', toServer(`${mockUrl}/down/`));
		assert.strictEqual(outcome.kind, 'error');
		if (outcome.kind === 'error') {
			assert.match(outcome.error.message, new RegExp(`redirected the request to ${mockUrl}/status`));
			assert.match(outcome.error.detail, /redirected to/);
		}
	});

	test('a response that is not JSON is reported as invalid', async () => {
		const outcome = await requestValidation('p {}', 'css', toServer(`${mockUrl}/not-json/`));
		assert.strictEqual(outcome.kind, 'error');
		if (outcome.kind === 'error')
			assert.match(outcome.error.detail, /content type is "text\/html", not JSON/);
	});

	test('validation as you type is never used with the public server', async () => {
		assert.ok(!isLiveValidationEnabled());
		await withSettings({ serverUrl: 'https://validator.w3.org/nu/' }, () => assert.ok(!isLiveValidationEnabled()));
		await withSettings({ serverUrl: 'not a url' }, () => assert.ok(!isLiveValidationEnabled()));
		await withSettings({ serverUrl: mockUrl }, () => assert.ok(isLiveValidationEnabled()));
		await withSettings({ serverUrl: mockUrl, validateOnChange: false }, () => assert.ok(!isLiveValidationEnabled()));
	});

	test('files are validated as you type with a custom server', async () => {
		await withSettings({ serverUrl: mockUrl }, async () => {
			const document = await openAndType('<!DOCTYPE html>\n<title>t</title>\n<p>', 'typed-live</p>');
			await waitFor(() => received.some(r => r.body.includes('typed-live')), CHANGE_DELAY_MS + 3000, 'a validation request');
			await waitFor(() => ourDiagnostics(document).length > 0, 2000, 'diagnostics');
			assert.strictEqual(ourDiagnostics(document)[0].message, 'mock error');
		});
	});

	test('CSS files are validated as you type, as CSS', async () => {
		await withSettings({ serverUrl: mockUrl }, async () => {
			const document = await vscode.workspace.openTextDocument({ language: 'css', content: 'p {\n  color: red;\n' });
			await vscode.window.showTextDocument(document);
			await type(document, '  colr: blue;\n}\n');
			await waitFor(() => received.some(r => r.body.includes('colr: blue')), CHANGE_DELAY_MS + 3000, 'a validation request');
			const request = received.find(r => r.body.includes('colr: blue'));
			assert.match(request?.contentType ?? '', /^text\/css/);
			assert.ok(!request?.body.includes('<!DOCTYPE'), 'CSS is not wrapped in HTML');
			await waitFor(() => ourDiagnostics(document).length > 0, 2000, 'diagnostics');
		});
	});

	test('CSS files are not validated as you type when CSS is turned off', async () => {
		await withSettings({ serverUrl: mockUrl, languages: ['html'] }, async () => {
			const document = await vscode.workspace.openTextDocument({ language: 'css', content: 'p {\n' });
			await vscode.window.showTextDocument(document);
			await type(document, '  colr: off;\n}\n');
			await sleep(CHANGE_DELAY_MS + 700);
			assert.ok(!received.some(r => r.body.includes('colr: off')));
		});
	});

	test('several quick edits send one request, after typing stops', async () => {
		await withSettings({ serverUrl: mockUrl }, async () => {
			const document = await vscode.workspace.openTextDocument({ language: 'html', content: '<!DOCTYPE html>\n<p>' });
			await vscode.window.showTextDocument(document);
			await sleep(500); // let the validation of the newly opened file go out first
			received.length = 0;

			for (const text of ['quick', '-', 'edits', '</p>']) {
				await type(document, text);
				await sleep(100);
			}
			assert.strictEqual(received.length, 0, 'no request while typing');
			await waitFor(() => received.length > 0, CHANGE_DELAY_MS + 3000, 'a validation request');
			await sleep(300);
			assert.strictEqual(received.length, 1);
			assert.ok(received[0].body.includes('<p>quick-edits</p>'));
		});
	});

	test('files are not validated as you type when validateOnChange is off', async () => {
		await withSettings({ serverUrl: mockUrl, validateOnChange: false }, async () => {
			const document = await openAndType('<!DOCTYPE html>\n<title>t</title>\n<p>', 'typed-off</p>');
			await sleep(CHANGE_DELAY_MS + 700);
			assert.ok(!received.some(r => r.body.includes('typed-off')));
			assert.strictEqual(ourDiagnostics(document).length, 0);
		});
	});
});
