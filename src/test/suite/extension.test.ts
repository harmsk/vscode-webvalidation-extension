import * as assert from 'assert';
import * as vscode from 'vscode';
import * as utils from '../../utils';
import { DIAGNOSTIC_SOURCE, DiagnosticStore, getSeverity, isHiddenSeverity, toDiagnostic } from '../../diagnostics';
import {
	IMessage, isPartialHTML, requestValidation, unwrapPartialHTMLMessages, wrapPartialHTML,
} from '../../validator';
import { PUBLIC_SERVER } from '../../server';

const openDocument = (content: string, language = 'html') =>
	vscode.workspace.openTextDocument({ language, content });

const replaceLine = async (document: vscode.TextDocument, line: number, text: string) => {
	const edit = new vscode.WorkspaceEdit();
	edit.replace(document.uri, document.lineAt(line).range, text);
	assert.ok(await vscode.workspace.applyEdit(edit));
};

/** Temporarily change settings of this extension for the duration of `fn` */
const withSettings = async (settings: Record<string, unknown>, fn: () => Promise<void> | void) => {
	const config = () => vscode.workspace.getConfiguration(utils.CONFIG_SECTION);
	try {
		for (const [key, value] of Object.entries(settings))
			await config().update(key, value, vscode.ConfigurationTarget.Global);
		await fn();
	} finally {
		for (const key of Object.keys(settings))
			await config().update(key, undefined, vscode.ConfigurationTarget.Global);
	}
};

const error = (fields: Partial<IMessage>): IMessage => ({ type: 'error', message: 'An error', ...fields });
const warning = (fields: Partial<IMessage>): IMessage => ({ type: 'info', subType: 'warning', message: 'A warning', ...fields });
const info = (fields: Partial<IMessage>): IMessage => ({ type: 'info', message: 'An info', ...fields });

suite('canValidate()', () => {

	test('supported languages', async () => {
		assert.ok(utils.canValidate(await openDocument('<p>x</p>')));
		assert.ok(utils.canValidate(await openDocument('p {}', 'css')));
		assert.ok(!utils.canValidate(await openDocument('', 'javascript')));
		assert.ok(!utils.canValidate(undefined));
	});

	test('languages setting', async () => {
		const html = await openDocument('<p>x</p>');
		const css = await openDocument('p {}', 'css');
		assert.deepStrictEqual(utils.getEnabledLanguages(), ['html', 'css']);

		await withSettings({ languages: ['html'] }, () => {
			assert.ok(utils.canValidate(html));
			assert.ok(!utils.canValidate(css));
		});
		await withSettings({ languages: ['CSS', 'javascript'] }, () => {
			assert.deepStrictEqual(utils.getEnabledLanguages(), ['css']);
			assert.ok(!utils.canValidate(html));
		});
	});
});

suite('getMessageRange()', () => {

	// Messages below are real responses from validator.w3.org

	test('uses columns, not the offset within the extract', () => {
		// <p>some long leading text here on this line before the problem <span foo="1">x</span></p>
		const range = utils.getMessageRange({
			type: 'error', lastLine: 4, lastColumn: 77, firstColumn: 64,
			message: 'Attribute “foo” not allowed on element “span” at this point.',
			extract: 'e problem <span foo="1">x</spa', hiliteStart: 10, hiliteLength: 14,
		});
		assert.ok(range.isEqual(new vscode.Range(3, 63, 3, 77)));
	});

	test('CSS message', () => {
		// "  width: 10pz;" on line 5
		const range = utils.getMessageRange({
			type: 'error', lastLine: 5, lastColumn: 13, firstColumn: 10,
			message: '“width”: Unknown dimension.',
			extract: '}\n\np {\n  colr: blue;\n  width: 10pz;\n}\n\n', hiliteStart: 30, hiliteLength: 4,
		});
		assert.ok(range.isEqual(new vscode.Range(4, 9, 4, 13)));
	});

	test('multi-line message', () => {
		const range = utils.getMessageRange(error({ firstLine: 2, firstColumn: 5, lastLine: 4, lastColumn: 3 }));
		assert.ok(range.isEqual(new vscode.Range(1, 4, 3, 3)));
	});

	test('missing first column and missing position', () => {
		assert.ok(utils.getMessageRange(error({ lastLine: 3, lastColumn: 7 })).isEqual(new vscode.Range(2, 6, 2, 7)));
		assert.ok(utils.getMessageRange(error({ type: 'non-document-error' })).isEqual(new vscode.Range(0, 0, 0, 0)));
	});
});

suite('Severity', () => {

	test('Nu warnings (type info, subType warning) map to Warning', () => {
		assert.strictEqual(getSeverity(warning({})), vscode.DiagnosticSeverity.Warning);
		assert.strictEqual(getSeverity(info({})), vscode.DiagnosticSeverity.Information);
		assert.strictEqual(getSeverity(error({})), vscode.DiagnosticSeverity.Error);
		assert.strictEqual(getSeverity(error({ subType: 'fatal' })), vscode.DiagnosticSeverity.Error);
		assert.strictEqual(getSeverity(error({ type: 'non-document-error' })), vscode.DiagnosticSeverity.Error);
	});

	test('toDiagnostic()', () => {
		const diagnostic = toDiagnostic(warning({ lastLine: 1, firstColumn: 1, lastColumn: 3 }));
		assert.strictEqual(diagnostic.message, 'A warning');
		assert.strictEqual(diagnostic.severity, vscode.DiagnosticSeverity.Warning);
		assert.strictEqual(diagnostic.source, DIAGNOSTIC_SOURCE);
	});

	test('hidden severities follow the showInfo/showWarning settings', async () => {
		await withSettings({ showInfo: false, showWarning: false }, () => {
			assert.ok(isHiddenSeverity(vscode.DiagnosticSeverity.Information));
			assert.ok(isHiddenSeverity(vscode.DiagnosticSeverity.Warning));
			assert.ok(!isHiddenSeverity(vscode.DiagnosticSeverity.Error));
		});
		await withSettings({ showWarning: false }, () => {
			assert.ok(!isHiddenSeverity(vscode.DiagnosticSeverity.Information));
			assert.ok(isHiddenSeverity(vscode.DiagnosticSeverity.Warning));
		});
	});
});

suite('DiagnosticStore', () => {

	let store: DiagnosticStore;
	setup(() => { store = new DiagnosticStore(); });
	teardown(() => store.dispose());

	const content = 'line 1\nline 2\nline 3\nline 4';
	const messages = [
		error({ lastLine: 1, firstColumn: 1, lastColumn: 4 }),
		warning({ lastLine: 2, firstColumn: 1, lastColumn: 4 }),
		info({ firstLine: 3, lastLine: 4, firstColumn: 1, lastColumn: 4 }),
	];

	test('set() publishes diagnostics and counts them', async () => {
		const document = await openDocument(content);
		assert.deepStrictEqual(store.set(document, messages, content), { errors: 1, warnings: 1, infos: 1 });
		assert.strictEqual(store.get(document.uri).length, 3);
		assert.strictEqual(vscode.languages.getDiagnostics(document.uri).filter(d => d.source === DIAGNOSTIC_SOURCE).length, 3);
	});

	test('hidden messages are not stored or counted', async () => {
		const document = await openDocument(content);
		await withSettings({ showInfo: false, showWarning: false }, () => {
			assert.deepStrictEqual(store.set(document, messages, content), { errors: 1, warnings: 0, infos: 0 });
		});
	});

	test('editing a line clears the issues on that line only', async () => {
		const document = await openDocument(content);
		store.set(document, messages, content);

		await replaceLine(document, 3, 'edited'); // last line of the multi-line info
		store.refresh(document);
		assert.deepStrictEqual(store.count(document.uri), { errors: 1, warnings: 1, infos: 0 });

		await replaceLine(document, 0, 'edited');
		store.refresh(document);
		assert.deepStrictEqual(store.count(document.uri), { errors: 0, warnings: 1, infos: 0 });
	});

	test('issues on the last line are kept until that line is edited', async () => {
		const document = await openDocument(content);
		store.set(document, [error({ lastLine: 4, firstColumn: 1, lastColumn: 4 })], content);
		await replaceLine(document, 0, 'edited');
		store.refresh(document);
		assert.ok(store.has(document.uri));
		await replaceLine(document, 3, 'edited');
		store.refresh(document);
		assert.ok(!store.has(document.uri));
	});

	test('documents are independent', async () => {
		const a = await openDocument(content);
		const b = await openDocument(content);
		store.set(a, messages, content);

		await replaceLine(b, 0, 'edited');
		store.refresh(b);
		assert.strictEqual(store.get(a.uri).length, 3);
		assert.strictEqual(store.get(b.uri).length, 0);
	});

	test('issues on lines edited during validation are dropped straight away', async () => {
		const document = await openDocument(content);
		const validatedText = content.replace('line 2', 'old line 2');
		assert.deepStrictEqual(store.set(document, messages, validatedText), { errors: 1, warnings: 0, infos: 1 });
	});

	test('clear() and clearNonErrors()', async () => {
		const document = await openDocument(content);
		store.set(document, messages, content);
		store.clearNonErrors(document.uri);
		assert.deepStrictEqual(store.count(document.uri), { errors: 1, warnings: 0, infos: 0 });
		store.clear(document.uri);
		assert.ok(!store.has(document.uri));
		assert.strictEqual(vscode.languages.getDiagnostics(document.uri).filter(d => d.source === DIAGNOSTIC_SOURCE).length, 0);
	});
});

suite('Partial HTML', () => {

	test('detection', () => {
		assert.ok(!isPartialHTML('<!doctype html>\n<html></html>'));
		assert.ok(!isPartialHTML('\uFEFF\n  <!DOCTYPE html>\n<html></html>'));
		assert.ok(isPartialHTML('<p>hi</p>'));
	});

	test('original lines are preserved verbatim after the header', () => {
		const text = '\n  <p>first</p>\n<p>second</p>';
		const { content, addedLines } = wrapPartialHTML(text);
		assert.deepStrictEqual(content.split('\n').slice(addedLines, addedLines + 3), text.split('\n'));
	});

	test('existing body tag is not duplicated', () => {
		const { content, addedLines } = wrapPartialHTML('<body>\n<p>x</p>\n</body>');
		assert.strictEqual(content.match(/<body>/g)?.length, 1);
		assert.strictEqual(content.split('\n')[addedLines], '<body>');
	});

	test('firstLine and lastLine are both shifted and clamped', () => {
		const { addedLines: offset } = wrapPartialHTML('<p>a</p>\n<p>b</p>\n<p>c</p>');
		const messages = unwrapPartialHTMLMessages([
			error({ firstLine: offset + 1, lastLine: offset + 2 }),
			error({ lastLine: offset + 3 }),
			error({ firstLine: 1, lastLine: 1 }), // inside the added header
			error({ firstLine: offset + 10, lastLine: offset + 12 }), // in the added footer
			error({ type: 'non-document-error' }),
		], offset, 3);
		assert.deepStrictEqual(messages.map(m => [m.firstLine, m.lastLine]), [
			[1, 2],
			[undefined, 3],
			[1, 1],
			[3, 3],
			[undefined, undefined],
		]);
	});
});

suite('requestValidation()', () => {

	test('a cancelled request reports "cancelled", not an error', async () => {
		const controller = new AbortController();
		controller.abort();
		const outcome = await requestValidation('<p>x</p>', 'html', PUBLIC_SERVER, controller.signal);
		assert.strictEqual(outcome.kind, 'cancelled');
	});
});
