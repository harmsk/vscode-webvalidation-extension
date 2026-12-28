import * as vscode from 'vscode';
import { DiagnosticStore } from './diagnostics';
import { getLog } from './log';
import { StatusBar } from './statusBar';
import { CONFIG_SECTION } from './utils';
import { ValidationController } from './validation';

/**
 * Called when the extension is activated: when an HTML or CSS file is opened,
 * or when one of its commands is run
 */
export const activate = (context: vscode.ExtensionContext): void => {
	const log = getLog();
	const store = new DiagnosticStore();
	const statusBar = new StatusBar(store);
	const controller = new ValidationController(store, statusBar);

	context.subscriptions.push(
		log,
		store,
		statusBar,
		controller,

		vscode.commands.registerCommand('webvalidator-nu.startvalidation', () => controller.validateActiveEditor()),

		vscode.commands.registerCommand('webvalidator-nu.clearvalidation', () => {
			const document = vscode.window.activeTextEditor?.document;
			if (document)
				store.clear(document.uri);
			else
				store.clearAll();
		}),

		// Auto clear: remove the issues of lines that are edited
		vscode.workspace.onDidChangeTextDocument(event => store.refresh(event.document)),

		vscode.workspace.onDidSaveTextDocument(document => controller.onDidSave(document)),

		vscode.workspace.onDidChangeConfiguration(event => {
			if (event.affectsConfiguration(`${CONFIG_SECTION}.languages`))
				statusBar.update();
		}),
	);

	log.info('Web Validator (W3C Nu) activated');
};

export const deactivate = (): void => { /* everything is disposed through context.subscriptions */ };
