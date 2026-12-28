import * as vscode from 'vscode';
import { DiagnosticStore, IssueCounts } from './diagnostics';
import { displayUrl, PUBLIC_HOST } from './server';
import { CONFIG_SECTION, getEnabledLanguages, getServerSetting, isLiveValidationEnabled } from './utils';

/** Validations started while typing only show as busy if they take longer than this */
const QUIET_BUSY_DELAY_MS = 500;

/**
 * A failed validation request, shown until the server responds again
 */
export interface ServerProblem {
	/** Whether no response was received at all (as opposed to an error response) */
	unreachable: boolean,
	/** The full message, shown when hovering over the "Retry" link */
	message: string,
}

const plural = (count: number, word: string) => `${count} ${word}${count === 1 ? '' : 's'}`;

/**
 * A short summary of the issues of a file, e.g. "3 errors, 1 warning".
 * Infos are only mentioned if there are no errors or warnings, to keep the language status on one line
 * (all counts are in the Problems panel).
 */
export const summarizeCounts = (counts: IssueCounts): string => {
	const parts = [
		counts.errors ? plural(counts.errors, 'error') : '',
		counts.warnings ? plural(counts.warnings, 'warning') : '',
	].filter(Boolean);
	if (!parts.length && counts.infos)
		parts.push(plural(counts.infos, 'info'));
	return parts.length ? parts.join(', ') : 'No issues';
};

/**
 * The extension's entry in the language status of HTML and CSS files
 * (the {} icon next to the language name in the status bar).
 * It shows the server in use, the result for the active file, whether a validation is running,
 * and problems with the server. Users can pin it to the status bar.
 */
export class LanguageStatus implements vscode.Disposable {

	readonly item: vscode.LanguageStatusItem;
	private readonly disposables: vscode.Disposable[] = [];

	/** Documents validated since they were opened (or last cleared), so their result can be shown */
	private readonly validated = new Set<string>();
	/** Number of validations in progress that were requested by the user (command, save) */
	private pending = 0;
	/** Number of validations in progress that were started while typing */
	private pendingQuiet = 0;
	private quietBusy = false;
	private quietBusyTimer: ReturnType<typeof setTimeout> | undefined;
	private problem: ServerProblem | undefined;

	constructor(private readonly store: DiagnosticStore, id = `${CONFIG_SECTION}.status`) {
		this.item = vscode.languages.createLanguageStatusItem(id, []);
		this.item.name = 'Web Validator (W3C Nu)';

		this.disposables.push(
			this.item,
			store.onDidChange(() => this.render()),
			vscode.window.onDidChangeActiveTextEditor(() => this.render()),
			vscode.workspace.onDidCloseTextDocument(document => this.validated.delete(document.uri.toString())),
		);
		this.update();
	}

	/**
	 * Re-render after the settings changed
	 */
	update(): void {
		this.item.selector = getEnabledLanguages().map(language => ({ language }));
		this.render();
	}

	/**
	 * @param quiet a validation started while typing: it only shows as busy if it takes a while
	 */
	validationStarted(quiet = false): void {
		if (quiet) {
			this.pendingQuiet++;
			if (!this.quietBusy && !this.quietBusyTimer) {
				this.quietBusyTimer = setTimeout(() => {
					this.quietBusyTimer = undefined;
					this.quietBusy = true;
					this.render();
				}, QUIET_BUSY_DELAY_MS);
			}
		} else {
			this.pending++;
		}
		this.render();
	}

	/**
	 * @param quiet must match the call to validationStarted()
	 * @param validatedUri the document that was validated, if the validation succeeded
	 */
	validationFinished(quiet = false, validatedUri?: vscode.Uri): void {
		if (quiet) {
			this.pendingQuiet = Math.max(this.pendingQuiet - 1, 0);
			if (this.pendingQuiet === 0)
				this.clearQuietBusy();
		} else {
			this.pending = Math.max(this.pending - 1, 0);
		}
		if (validatedUri)
			this.validated.add(validatedUri.toString());
		this.render();
	}

	/**
	 * Stop showing the result of documents whose issues were cleared (all documents if no URI is given),
	 * so they don't show as having no issues
	 */
	forgetResult(uri?: vscode.Uri): void {
		if (uri)
			this.validated.delete(uri.toString());
		else
			this.validated.clear();
		this.render();
	}

	/**
	 * Show a problem with the validator server until it is cleared with undefined
	 */
	setServerProblem(problem: ServerProblem | undefined): void {
		if (problem?.unreachable === this.problem?.unreachable && problem?.message === this.problem?.message)
			return;
		this.problem = problem;
		this.render();
	}

	dispose(): void {
		this.clearQuietBusy();
		this.disposables.forEach(d => d.dispose());
	}

	private clearQuietBusy(): void {
		if (this.quietBusyTimer)
			clearTimeout(this.quietBusyTimer);
		this.quietBusyTimer = undefined;
		this.quietBusy = false;
	}

	private render(): void {
		const item = this.item;
		const setting = getServerSetting();
		const live = isLiveValidationEnabled();
		item.busy = this.pending > 0 || (this.pendingQuiet > 0 && this.quietBusy);

		if (!setting.ok) {
			item.severity = vscode.LanguageStatusSeverity.Warning;
			item.text = '$(warning) W3C Nu';
			item.detail = 'serverUrl setting is not valid';
			item.command = {
				title: 'Open Settings',
				command: 'workbench.action.openSettings',
				arguments: [`${CONFIG_SECTION}.serverUrl`],
				tooltip: setting.reason,
			};
			return;
		}

		const server = setting.server;
		// Kept short so the language status hover fits on one line; the full URL is in the Validate tooltip
		const where = server.isPublic ? PUBLIC_HOST : 'local';

		if (this.problem) {
			item.severity = vscode.LanguageStatusSeverity.Warning;
			item.text = '$(warning) W3C Nu';
			// The full message, with the server's host, is in the Retry tooltip
			item.detail = `${server.isPublic ? PUBLIC_HOST : 'local server'} ${this.problem.unreachable ? 'unreachable' : 'failed'}`;
			item.command = { title: 'Retry', command: `${CONFIG_SECTION}.startvalidation`, tooltip: this.problem.message };
			return;
		}

		const document = vscode.window.activeTextEditor?.document;
		const result = document && this.validated.has(document.uri.toString())
			? summarizeCounts(this.store.count(document.uri))
			: undefined;

		item.severity = vscode.LanguageStatusSeverity.Information;
		item.text = '$(pass) W3C Nu';
		item.detail = [result, live ? `${where}, as you type` : where].filter(Boolean).join(' · ');
		item.command = {
			title: 'Validate',
			command: `${CONFIG_SECTION}.startvalidation`,
			tooltip: `Validate this file with the W3C Nu validator at ${server.isPublic ? PUBLIC_HOST : displayUrl(server)}`
				+ (live ? ' (files are also validated as you type)' : ''),
		};
	}
}
