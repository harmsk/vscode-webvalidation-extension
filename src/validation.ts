import * as path from 'path';
import * as vscode from 'vscode';
import { DiagnosticStore, IssueCounts } from './diagnostics';
import { getLog } from './log';
import { RequestErrorDescription } from './requestErrors';
import { StatusBar } from './statusBar';
import { canValidate, getConfig } from './utils';
import { requestValidation } from './validator';

/**
 * Runs validations and reports their results.
 * At most one validation per document is in progress: starting a new one cancels the previous one.
 */
export class ValidationController implements vscode.Disposable {

	private readonly inProgress = new Map<string, AbortController>();

	constructor(private readonly store: DiagnosticStore, private readonly statusBar: StatusBar) { }

	/**
	 * Validate the document of the active editor (the "validate" command)
	 */
	validateActiveEditor(): void {
		const document = vscode.window.activeTextEditor?.document;
		if (canValidate(document, true))
			this.validate(document);
	}

	/**
	 * Validate a document after it was saved, if validateOnSave is enabled
	 */
	onDidSave(document: vscode.TextDocument): void {
		if (getConfig().get<boolean>('validateOnSave', false) && canValidate(document))
			this.validate(document);
	}

	async validate(document: vscode.TextDocument): Promise<void> {
		const key = document.uri.toString();
		this.inProgress.get(key)?.abort();
		const controller = new AbortController();
		this.inProgress.set(key, controller);

		const showNotif = getConfig().get<boolean>('validationNotification', true);
		const fileName = path.basename(document.fileName);

		this.statusBar.validationStarted();
		let outcome;
		try {
			outcome = await vscode.window.withProgress({
				// The status bar already shows a spinner, so only add a popup if notifications are enabled
				location: showNotif ? vscode.ProgressLocation.Notification : vscode.ProgressLocation.Window,
				title: `Validating ${fileName}…`,
			}, () => requestValidation(document.getText(), document.languageId, controller.signal));
		} finally {
			if (this.inProgress.get(key) === controller)
				this.inProgress.delete(key);
		}

		switch (outcome.kind) {
			case 'cancelled':
				this.statusBar.validationFinished();
				return;

			case 'error':
				this.reportError(document, outcome.error, showNotif);
				return;

			case 'ok': {
				const counts = this.store.set(document, outcome.messages, outcome.validatedText);
				const isValid = counts.errors + counts.warnings + counts.infos === 0;
				this.statusBar.validationFinished(isValid ? { icon: '$(pass-filled)', text: 'File is valid', durationMs: 2000 } : undefined);
				if (showNotif)
					this.notifyResult(document, counts);
				return;
			}
		}
	}

	dispose(): void {
		this.inProgress.forEach(controller => controller.abort());
		this.inProgress.clear();
	}

	private async notifyResult(document: vscode.TextDocument, counts: IssueCounts): Promise<void> {
		const languageId = document.languageId.toUpperCase();
		const plural = (count: number, word: string) => `${count} ${word}${count === 1 ? '' : 's'}`;
		const others = [plural(counts.warnings, 'warning'), plural(counts.infos, 'info')];
		const hasOthers = counts.warnings + counts.infos > 0;

		let selection: string | undefined;
		if (counts.errors > 0) {
			selection = await vscode.window.showErrorMessage(
				`This ${languageId} document is not valid. (${[plural(counts.errors, 'error'), ...others].join(', ')})`,
				...(hasOthers ? ['Clear all', 'Clear warnings'] : ['Clear all'])
			);
		} else if (hasOthers) {
			selection = await vscode.window.showWarningMessage(
				`This ${languageId} document is valid, with ${others.join(', ')}.`,
				'Clear all'
			);
		} else {
			vscode.window.showInformationMessage(`This ${languageId} document is valid!`);
		}

		if (selection === 'Clear all')
			this.store.clear(document.uri);
		else if (selection === 'Clear warnings')
			this.store.clearNonErrors(document.uri);
	}

	/**
	 * Report a validation failure: as a popup if notifications are enabled,
	 * otherwise only in the status bar (with the reason in its tooltip).
	 * The technical detail is always written to the extension's log.
	 */
	private async reportError(document: vscode.TextDocument, error: RequestErrorDescription, showNotif: boolean): Promise<void> {
		const message = `Could not validate ${path.basename(document.fileName)}: ${error.message}`;
		getLog().error(`Validation of ${document.uri.toString()} failed: ${error.detail}`);

		if (!showNotif) {
			this.statusBar.validationFinished({ icon: '$(error)', text: 'Validation failed', tooltip: message, durationMs: 5000 });
			return;
		}

		this.statusBar.validationFinished();
		const actions = error.retryable ? ['Retry', 'Show Log'] : ['Show Log'];
		const selection = await vscode.window.showErrorMessage(message, ...actions);
		if (selection === 'Retry')
			this.validate(document);
		else if (selection === 'Show Log')
			getLog().show();
	}
}
