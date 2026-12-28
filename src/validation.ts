import * as path from 'path';
import * as vscode from 'vscode';
import { DiagnosticStore, IssueCounts } from './diagnostics';
import { LanguageStatus } from './languageStatus';
import { getLog } from './log';
import { RequestErrorDescription } from './requestErrors';
import { ValidatorServer } from './server';
import { canValidate, CONFIG_SECTION, getConfig, getServerSetting, isLiveValidationEnabled } from './utils';
import { requestValidation } from './validator';

/** How long to wait after the last edit before validating as you type */
export const CHANGE_DELAY_MS = 1000;
/** How long to wait before validating a file that was just opened or switched to */
const OPEN_DELAY_MS = 250;

/**
 * What started a validation:
 * - "manual": the validate command or status bar button
 * - "save": a file was saved, with validateOnSave on
 * - "change": a file was edited or opened, with validation as you type on
 *   (only with a custom server). These run quietly: no popups for results.
 */
type Trigger = 'manual' | 'save' | 'change';

/**
 * Runs validations and reports their results.
 * At most one validation per document is in progress: starting a new one cancels the previous one.
 */
export class ValidationController implements vscode.Disposable {

	private readonly inProgress = new Map<string, AbortController>();
	/** Validations as you type waiting for the user to stop typing, by document */
	private readonly scheduled = new Map<string, ReturnType<typeof setTimeout>>();
	/** The document version last sent for validation, by document */
	private readonly validatedVersions = new Map<string, number>();
	/** Whether the current failure of the custom server was already shown in a popup */
	private outageNotified = false;
	/** Detail of the last failure written to the log, so failures while typing aren't logged repeatedly */
	private lastLoggedFailure: string | undefined;

	constructor(private readonly store: DiagnosticStore, private readonly status: LanguageStatus) { }

	/**
	 * Validate the document of the active editor (the "validate" command)
	 */
	validateActiveEditor(): void {
		const document = vscode.window.activeTextEditor?.document;
		if (canValidate(document, true))
			this.validate(document, 'manual');
	}

	/**
	 * Validate a document after it was saved, if validateOnSave is enabled
	 */
	onDidSave(document: vscode.TextDocument): void {
		if (getConfig().get<boolean>('validateOnSave', false) && canValidate(document))
			this.validate(document, 'save');
	}

	/**
	 * Validate a document shortly after it is edited, if validation as you type is enabled
	 */
	onDidChange(event: vscode.TextDocumentChangeEvent): void {
		if (event.contentChanges.length > 0)
			this.schedule(event.document, CHANGE_DELAY_MS);
	}

	/**
	 * Validate a document that was opened or switched to, if validation as you type is enabled
	 * and it changed since it was last validated
	 */
	onDidChangeActiveEditor(editor: vscode.TextEditor | undefined): void {
		const document = editor?.document;
		if (document && this.validatedVersions.get(document.uri.toString()) !== document.version)
			this.schedule(document, OPEN_DELAY_MS);
	}

	onDidClose(document: vscode.TextDocument): void {
		const key = document.uri.toString();
		this.unschedule(key);
		this.validatedVersions.delete(key);
	}

	/**
	 * Called when a setting of this extension changes
	 */
	onDidChangeConfiguration(): void {
		this.outageNotified = false;
		this.lastLoggedFailure = undefined;
		this.status.setServerProblem(undefined);
		if (isLiveValidationEnabled()) {
			// The server or the settings changed: validate the active file again
			this.validatedVersions.clear();
			this.onDidChangeActiveEditor(vscode.window.activeTextEditor);
		} else {
			[...this.scheduled.keys()].forEach(key => this.unschedule(key));
		}
	}

	async validate(document: vscode.TextDocument, trigger: Trigger): Promise<void> {
		const setting = getServerSetting();
		if (!setting.ok) {
			if (trigger !== 'change')
				this.reportInvalidServerSetting(setting.reason);
			return;
		}
		const server = setting.server;

		const key = document.uri.toString();
		this.unschedule(key);
		this.inProgress.get(key)?.abort();
		const controller = new AbortController();
		this.inProgress.set(key, controller);
		this.validatedVersions.set(key, document.version);

		const quiet = trigger === 'change';
		const showNotif = getConfig().get<boolean>('validationNotification', true);
		const fileName = path.basename(document.fileName);
		const request = () => requestValidation(document.getText(), document.languageId, server, controller.signal);

		this.status.validationStarted(quiet);
		let outcome;
		try {
			// The language status shows that a validation is running; add a popup if notifications are enabled
			outcome = quiet || !showNotif
				? await request()
				: await vscode.window.withProgress({ location: vscode.ProgressLocation.Notification, title: `Validating ${fileName}…` }, request);
		} finally {
			if (this.inProgress.get(key) === controller)
				this.inProgress.delete(key);
		}

		switch (outcome.kind) {
			case 'cancelled':
				this.status.validationFinished(quiet);
				return;

			case 'error':
				this.reportError(document, outcome.error, server, trigger, showNotif);
				return;

			case 'ok': {
				this.serverResponded();
				const counts = this.store.set(document, outcome.messages, outcome.validatedText);
				this.status.validationFinished(quiet, document.uri);
				if (showNotif && !quiet)
					this.notifyResult(document, counts);
				return;
			}
		}
	}

	dispose(): void {
		[...this.scheduled.keys()].forEach(key => this.unschedule(key));
		this.inProgress.forEach(controller => controller.abort());
		this.inProgress.clear();
	}

	/**
	 * Validate a document after a delay, if validation as you type is enabled.
	 * Scheduling it again restarts the delay.
	 */
	private schedule(document: vscode.TextDocument, delayMs: number): void {
		if (!isLiveValidationEnabled() || !canValidate(document) || !this.isVisible(document))
			return;
		const key = document.uri.toString();
		this.unschedule(key);
		this.scheduled.set(key, setTimeout(() => {
			this.scheduled.delete(key);
			if (!document.isClosed)
				this.validate(document, 'change');
		}, delayMs));
	}

	private unschedule(key: string): void {
		const timer = this.scheduled.get(key);
		if (timer)
			clearTimeout(timer);
		this.scheduled.delete(key);
	}

	/**
	 * Only documents shown in an editor are validated as you type, not ones changed in the background
	 * (e.g. by a search and replace across files)
	 */
	private isVisible(document: vscode.TextDocument): boolean {
		return vscode.window.activeTextEditor?.document === document
			|| vscode.window.visibleTextEditors.some(editor => editor.document === document);
	}

	private serverResponded(): void {
		this.outageNotified = false;
		this.lastLoggedFailure = undefined;
		this.status.setServerProblem(undefined);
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

		if (selection === 'Clear all') {
			this.store.clear(document.uri);
			this.status.forgetResult(document.uri);
		}
		else if (selection === 'Clear warnings')
			this.store.clearNonErrors(document.uri);
	}

	/**
	 * Report a validation failure: in the language status until the server responds again, plus a popup
	 * (if notifications are enabled) for validations the user asked for, or once per outage while typing.
	 * The technical detail is written to the extension's log (once per outage while typing).
	 */
	private async reportError(
		document: vscode.TextDocument, error: RequestErrorDescription, server: ValidatorServer, trigger: Trigger, showNotif: boolean,
	): Promise<void> {
		const quiet = trigger === 'change';
		const message = `Could not validate ${path.basename(document.fileName)}: ${error.message}`;
		if (!quiet || error.detail !== this.lastLoggedFailure)
			getLog().error(`Validation of ${document.uri.toString()} with ${server.host} failed: ${error.detail}`);
		this.lastLoggedFailure = error.detail;

		this.status.setServerProblem({ unreachable: error.kind === 'unreachable', message });
		this.status.validationFinished(quiet);

		const popup = showNotif && (!quiet || !this.outageNotified);
		if (quiet)
			this.outageNotified = true;
		if (!popup)
			return;

		const actions = error.retryable ? ['Retry', 'Show Log'] : ['Show Log'];
		const selection = await vscode.window.showErrorMessage(message, ...actions);
		if (selection === 'Retry')
			this.validate(document, 'manual');
		else if (selection === 'Show Log')
			getLog().show();
	}

	private async reportInvalidServerSetting(reason: string): Promise<void> {
		const selection = await vscode.window.showErrorMessage(
			`The ${CONFIG_SECTION}.serverUrl setting is not valid: ${reason}`,
			'Open Settings'
		);
		if (selection === 'Open Settings')
			vscode.commands.executeCommand('workbench.action.openSettings', `${CONFIG_SECTION}.serverUrl`);
	}
}
