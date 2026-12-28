import * as vscode from 'vscode';
import { DiagnosticStore } from './diagnostics';
import { canValidate } from './utils';

const VALIDATE_TEXT = 'W3C validation';
const VALIDATE_ICON = '$(pass)';
const VALIDATE_TOOLTIP = 'Validate this file with the W3C Nu validator';

/**
 * A short-lived message shown in place of the validate button (e.g. "File is valid")
 */
export interface StatusFlash {
	text: string,
	icon: string,
	tooltip?: string,
	durationMs: number,
}

/**
 * The extension's status bar items: a "validate" button, and a "clear" button
 * shown when the active document has validation issues
 */
export class StatusBar implements vscode.Disposable {

	private readonly validateItem: vscode.StatusBarItem;
	private readonly clearItem: vscode.StatusBarItem;
	private readonly disposables: vscode.Disposable[] = [];

	/** Number of validations in progress */
	private pending = 0;
	private flash: StatusFlash | undefined;
	private flashTimer: ReturnType<typeof setTimeout> | undefined;

	constructor(private readonly store: DiagnosticStore) {
		this.validateItem = vscode.window.createStatusBarItem('webvalidator-nu.validate', vscode.StatusBarAlignment.Left, 0);
		this.validateItem.name = 'Web Validator: Validate';
		this.validateItem.command = 'webvalidator-nu.startvalidation';

		this.clearItem = vscode.window.createStatusBarItem('webvalidator-nu.clear', vscode.StatusBarAlignment.Left, 0);
		this.clearItem.name = 'Web Validator: Clear';
		this.clearItem.command = 'webvalidator-nu.clearvalidation';
		this.clearItem.text = '$(notifications-clear) Clear W3C validation';
		this.clearItem.tooltip = 'Clear the validation issues of this file';

		this.disposables.push(
			this.validateItem,
			this.clearItem,
			store.onDidChange(() => this.render()),
			vscode.window.onDidChangeActiveTextEditor(() => this.update()),
		);
		this.render();
	}

	/**
	 * Re-render after something that affects the buttons changed (active editor, settings).
	 * Cancels any message currently flashed.
	 */
	update(): void {
		this.clearFlash();
		this.render();
	}

	validationStarted(): void {
		this.pending++;
		this.clearFlash();
		this.render();
	}

	/**
	 * @param flash an optional message to show briefly once no validation is pending
	 */
	validationFinished(flash?: StatusFlash): void {
		this.pending = Math.max(this.pending - 1, 0);
		this.clearFlash();
		if (flash && this.pending === 0) {
			this.flash = flash;
			this.flashTimer = setTimeout(() => {
				this.flash = undefined;
				this.render();
			}, flash.durationMs);
		}
		this.render();
	}

	dispose(): void {
		this.clearFlash();
		this.disposables.forEach(d => d.dispose());
	}

	private clearFlash(): void {
		if (this.flashTimer)
			clearTimeout(this.flashTimer);
		this.flashTimer = undefined;
		this.flash = undefined;
	}

	private render(): void {
		const document = vscode.window.activeTextEditor?.document;

		if (this.pending > 0) {
			this.setValidateItem('$(sync~spin)', 'Validating', VALIDATE_TOOLTIP);
		} else if (this.flash) {
			this.setValidateItem(this.flash.icon, this.flash.text, this.flash.tooltip ?? VALIDATE_TOOLTIP);
		} else if (canValidate(document)) {
			this.setValidateItem(VALIDATE_ICON, VALIDATE_TEXT, VALIDATE_TOOLTIP);
		} else {
			// Unsupported file: keep the button small
			this.setValidateItem(VALIDATE_ICON, '', VALIDATE_TOOLTIP);
		}
		this.validateItem.show();

		if (document && this.store.has(document.uri))
			this.clearItem.show();
		else
			this.clearItem.hide();
	}

	private setValidateItem(icon: string, text: string, tooltip: string): void {
		this.validateItem.text = `${icon} ${text}`.trim();
		this.validateItem.tooltip = tooltip;
	}
}
