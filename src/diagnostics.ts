import * as vscode from 'vscode';
import { getConfig, getMessageRange } from './utils';
import { IMessage } from './validator';

/**
 * Shown in the Problems panel next to each issue
 */
export const DIAGNOSTIC_SOURCE = 'W3C Nu';

export interface IssueCounts {
	errors: number,
	warnings: number,
	infos: number,
}

/**
 * Map a validator message to a VS Code severity.
 * The Nu validator reports warnings as type "info" with subType "warning".
 */
export const getSeverity = (message: IMessage): vscode.DiagnosticSeverity => {
	switch (message.type) {
		case 'error':
		case 'non-document-error':
			return vscode.DiagnosticSeverity.Error;
		case 'warning':
			return vscode.DiagnosticSeverity.Warning;
		case 'info':
			return message.subType === 'warning'
				? vscode.DiagnosticSeverity.Warning
				: vscode.DiagnosticSeverity.Information;
		default:
			return vscode.DiagnosticSeverity.Information;
	}
};

/**
 * Whether messages of this severity are hidden by the showInfo/showWarning settings
 */
export const isHiddenSeverity = (severity: vscode.DiagnosticSeverity): boolean => {
	const config = getConfig();
	return (severity === vscode.DiagnosticSeverity.Information && !config.get<boolean>('showInfo', true))
		|| (severity === vscode.DiagnosticSeverity.Warning && !config.get<boolean>('showWarning', true));
};

export const isHiddenMessage = (message: IMessage): boolean => isHiddenSeverity(getSeverity(message));

/**
 * Create a VS Code diagnostic from a validator message
 */
export const toDiagnostic = (message: IMessage): vscode.Diagnostic => {
	const diagnostic = new vscode.Diagnostic(getMessageRange(message), message.message, getSeverity(message));
	diagnostic.source = DIAGNOSTIC_SOURCE;
	return diagnostic;
};

/**
 * An issue shown in a document, with the text of the lines it covers at the time
 * of validation. Once any of those lines is edited, the issue is removed (auto clear).
 */
interface TrackedIssue {
	diagnostic: vscode.Diagnostic,
	/** 0-based line of lineTexts[0] */
	startLine: number,
	lineTexts: string[],
}

/**
 * Holds the validation issues of every validated document and publishes them as diagnostics
 */
export class DiagnosticStore implements vscode.Disposable {

	private readonly collection = vscode.languages.createDiagnosticCollection(DIAGNOSTIC_SOURCE);
	private readonly issues = new Map<string, TrackedIssue[]>();
	private readonly changeEmitter = new vscode.EventEmitter<vscode.Uri>();

	/**
	 * Fired when the issues of a document change
	 */
	readonly onDidChange = this.changeEmitter.event;

	/**
	 * Replace the issues of a document with the given validator messages.
	 * Messages hidden by the settings are ignored.
	 * @param document the validated document
	 * @param messages the validator messages, with lines relative to `validatedText`
	 * @param validatedText the document text that was sent to the validator; issues on lines
	 * edited since then are dropped straight away
	 * @return the number of issues of each severity now shown
	 */
	set(document: vscode.TextDocument, messages: IMessage[], validatedText: string): IssueCounts {
		const validatedLines = validatedText.split(/\r?\n/);

		const tracked = messages
			.filter(message => !isHiddenMessage(message))
			.map((message): TrackedIssue => {
				const diagnostic = toDiagnostic(message);
				if (message.lastLine === undefined) // not tied to a line, so never auto-cleared
					return { diagnostic, startLine: 0, lineTexts: [] };
				const { start, end } = diagnostic.range;
				return { diagnostic, startLine: start.line, lineTexts: validatedLines.slice(start.line, end.line + 1) };
			});

		this.issues.set(document.uri.toString(), tracked);
		this.dropEditedIssues(document);
		this.publish(document.uri);
		return this.count(document.uri);
	}

	/**
	 * Drop the issues of a document whose lines have been edited, and publish the rest.
	 * Called whenever a document changes.
	 */
	refresh(document: vscode.TextDocument): void {
		if (this.dropEditedIssues(document))
			this.publish(document.uri);
	}

	/**
	 * Remove all issues of a document
	 */
	clear(uri: vscode.Uri): void {
		if (!this.issues.has(uri.toString()))
			return;
		this.issues.delete(uri.toString());
		this.publish(uri);
	}

	/**
	 * Remove the warnings and infos of a document, keeping its errors
	 */
	clearNonErrors(uri: vscode.Uri): void {
		const tracked = this.issues.get(uri.toString());
		if (!tracked)
			return;
		this.issues.set(uri.toString(), tracked.filter(i => i.diagnostic.severity === vscode.DiagnosticSeverity.Error));
		this.publish(uri);
	}

	/**
	 * Remove the issues of every document
	 */
	clearAll(): void {
		const uris = [...this.issues.keys()].map(key => vscode.Uri.parse(key));
		this.issues.clear();
		uris.forEach(uri => this.publish(uri));
	}

	/**
	 * @return the diagnostics currently shown for a document
	 */
	get(uri: vscode.Uri): readonly vscode.Diagnostic[] {
		return this.issues.get(uri.toString())?.map(i => i.diagnostic) ?? [];
	}

	has(uri: vscode.Uri): boolean {
		return this.get(uri).length > 0;
	}

	count(uri: vscode.Uri): IssueCounts {
		const diagnostics = this.get(uri);
		const bySeverity = (severity: vscode.DiagnosticSeverity) => diagnostics.filter(d => d.severity === severity).length;
		return {
			errors: bySeverity(vscode.DiagnosticSeverity.Error),
			warnings: bySeverity(vscode.DiagnosticSeverity.Warning),
			infos: bySeverity(vscode.DiagnosticSeverity.Information),
		};
	}

	dispose(): void {
		this.collection.dispose();
		this.changeEmitter.dispose();
		this.issues.clear();
	}

	/**
	 * Remove the issues whose lines no longer match the validated text
	 * @return true if any issue was removed
	 */
	private dropEditedIssues(document: vscode.TextDocument): boolean {
		const key = document.uri.toString();
		const tracked = this.issues.get(key);
		if (!tracked)
			return false;

		const unchanged = tracked.filter(issue => issue.lineTexts.every((text, i) => {
			const line = issue.startLine + i;
			return line < document.lineCount && document.lineAt(line).text === text;
		}));
		if (unchanged.length === tracked.length)
			return false;

		this.issues.set(key, unchanged);
		return true;
	}

	private publish(uri: vscode.Uri): void {
		const diagnostics = this.get(uri);
		if (diagnostics.length === 0) {
			this.issues.delete(uri.toString());
			this.collection.delete(uri);
		} else {
			this.collection.set(uri, [...diagnostics]);
		}
		this.changeEmitter.fire(uri);
	}
}
