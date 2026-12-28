import * as vscode from 'vscode';
import { DiagnosticStore } from './diagnostics';
import { LanguageStatus } from './languageStatus';
import { getLog } from './log';
import { CONFIG_SECTION, getEnabledLanguages } from './utils';
import { ValidationController } from './validation';

/**
 * Called when the extension is activated: when an HTML or CSS file is opened,
 * or when one of its commands is run
 */
export const activate = (context: vscode.ExtensionContext): void => {
	const log = getLog();
	const store = new DiagnosticStore();
	const status = new LanguageStatus(store);
	const controller = new ValidationController(store, status);

	// For the "when" clause of the editor title button
	const updateContext = () => vscode.commands.executeCommand('setContext', `${CONFIG_SECTION}.enabledLanguages`, getEnabledLanguages());
	updateContext();

	context.subscriptions.push(
		log,
		store,
		status,
		controller,

		vscode.commands.registerCommand('webvalidator-nu.startvalidation', () => controller.validateActiveEditor()),

		vscode.commands.registerCommand('webvalidator-nu.clearvalidation', () => {
			const document = vscode.window.activeTextEditor?.document;
			if (document) {
				store.clear(document.uri);
				status.forgetResult(document.uri);
			} else {
				store.clearAll();
				status.forgetResult();
			}
		}),

		vscode.workspace.onDidChangeTextDocument(event => {
			// Auto clear: remove the issues of lines that are edited
			store.refresh(event.document);
			// Validation as you type (with a custom server only)
			controller.onDidChange(event);
		}),

		vscode.window.onDidChangeActiveTextEditor(editor => controller.onDidChangeActiveEditor(editor)),

		vscode.workspace.onDidCloseTextDocument(document => controller.onDidClose(document)),

		vscode.workspace.onDidSaveTextDocument(document => controller.onDidSave(document)),

		vscode.workspace.onDidChangeConfiguration(event => {
			if (event.affectsConfiguration(CONFIG_SECTION)) {
				updateContext();
				status.update();
				controller.onDidChangeConfiguration();
			}
		}),
	);

	// The extension is activated by opening an HTML or CSS file: validate it if validating as you type
	controller.onDidChangeActiveEditor(vscode.window.activeTextEditor);

	log.info('Web Validator (W3C Nu) activated');
};

export const deactivate = (): void => { /* everything is disposed through context.subscriptions */ };
