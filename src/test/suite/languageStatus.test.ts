import * as assert from 'assert';
import * as vscode from 'vscode';
import { DiagnosticStore } from '../../diagnostics';
import { LanguageStatus, summarizeCounts } from '../../languageStatus';
import { CONFIG_SECTION } from '../../utils';
import { IMessage } from '../../validator';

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

suite('Language status', () => {

	let store: DiagnosticStore;
	let status: LanguageStatus;
	let instance = 0;
	setup(() => {
		store = new DiagnosticStore();
		status = new LanguageStatus(store, `${CONFIG_SECTION}.test-status-${instance++}`);
	});
	teardown(() => {
		status.dispose();
		store.dispose();
	});

	test('summarizeCounts()', () => {
		assert.strictEqual(summarizeCounts({ errors: 0, warnings: 0, infos: 0 }), 'No issues');
		assert.strictEqual(summarizeCounts({ errors: 2, warnings: 1, infos: 0 }), '2 errors, 1 warning');
		assert.strictEqual(summarizeCounts({ errors: 2, warnings: 1, infos: 4 }), '2 errors, 1 warning', 'infos only when nothing worse');
		assert.strictEqual(summarizeCounts({ errors: 0, warnings: 3, infos: 4 }), '3 warnings');
		assert.strictEqual(summarizeCounts({ errors: 0, warnings: 0, infos: 3 }), '3 infos');
	});

	test('shown for the enabled languages only', async () => {
		assert.deepStrictEqual(status.item.selector, [{ language: 'html' }, { language: 'css' }]);
		await withSettings({ languages: ['html'] }, () => {
			status.update();
			assert.deepStrictEqual(status.item.selector, [{ language: 'html' }]);
		});
	});

	test('shows the server, and the result of the active file once validated', async () => {
		assert.strictEqual(status.item.text, '$(pass) W3C Nu');
		assert.strictEqual(status.item.detail, 'validator.w3.org');
		assert.strictEqual(status.item.command?.title, 'Validate');

		const content = '<p>x</p>\n<p>y</p>';
		const document = await vscode.workspace.openTextDocument({ language: 'html', content });
		await vscode.window.showTextDocument(document);
		const error: IMessage = { type: 'error', message: 'e', lastLine: 1, firstColumn: 1, lastColumn: 2 };
		store.set(document, [error, error], content);
		status.validationFinished(false, document.uri);
		assert.strictEqual(status.item.detail, '2 errors · validator.w3.org');

		status.forgetResult(document.uri);
		assert.strictEqual(status.item.detail, 'validator.w3.org');
	});

	test('validations you asked for show as busy at once, ones while typing only after a while', async () => {
		status.validationStarted();
		assert.ok(status.item.busy);
		status.validationFinished();
		assert.ok(!status.item.busy);

		status.validationStarted(true);
		assert.ok(!status.item.busy);
		await sleep(700);
		assert.ok(status.item.busy);
		status.validationFinished(true);
		assert.ok(!status.item.busy);
	});

	test('a server problem is shown until cleared, with a Retry link', async () => {
		await withSettings({ serverUrl: 'http://vnu:8888' }, () => {
			status.update();
			assert.strictEqual(status.item.text, '$(pass) W3C Nu');
			assert.strictEqual(status.item.detail, 'local, as you type');
			assert.match(status.item.command?.tooltip ?? '', /http:\/\/vnu:8888\//);

			status.setServerProblem({ unreachable: true, message: 'Could not connect to vnu:8888.' });
			assert.strictEqual(status.item.severity, vscode.LanguageStatusSeverity.Warning);
			assert.strictEqual(status.item.detail, 'local server unreachable');
			assert.strictEqual(status.item.command?.title, 'Retry');
			assert.strictEqual(status.item.command?.tooltip, 'Could not connect to vnu:8888.');

			status.setServerProblem(undefined);
			assert.strictEqual(status.item.severity, vscode.LanguageStatusSeverity.Information);
		});
	});

	test('validation as you type turned off: not mentioned', async () => {
		await withSettings({ serverUrl: 'http://vnu:8888', validateOnChange: false }, () => {
			status.update();
			assert.strictEqual(status.item.text, '$(pass) W3C Nu');
			assert.strictEqual(status.item.detail, 'local');
		});
	});

	test('an invalid serverUrl links to the setting', async () => {
		await withSettings({ serverUrl: 'not a url' }, () => {
			status.update();
			assert.strictEqual(status.item.severity, vscode.LanguageStatusSeverity.Warning);
			assert.strictEqual(status.item.command?.title, 'Open Settings');
			assert.deepStrictEqual(status.item.command?.arguments, [`${CONFIG_SECTION}.serverUrl`]);
		});
	});
});
