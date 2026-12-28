import * as vscode from 'vscode';
import { parseServerUrl, ServerSetting } from './server';
import { IMessage } from './validator';

/**
 * Prefix used for this extension's settings and command IDs
 */
export const CONFIG_SECTION = 'webvalidator-nu';

/**
 * Languages the W3C validator can check
 */
export const SUPPORTED_LANGUAGES = ['html', 'css'];

export const getConfig = (): vscode.WorkspaceConfiguration =>
	vscode.workspace.getConfiguration(CONFIG_SECTION);

/**
 * @return the validator server to use, from the serverUrl setting (the public server if empty)
 */
export const getServerSetting = (): ServerSetting =>
	parseServerUrl(getConfig().get<string>('serverUrl', ''));

/**
 * Whether documents are validated as they are edited: only with a custom server (never the
 * public one, which can't take a request every few seconds) and if validateOnChange is on
 */
export const isLiveValidationEnabled = (): boolean => {
	const setting = getServerSetting();
	return setting.ok && !setting.server.isPublic && getConfig().get<boolean>('validateOnChange', true);
};

/**
 * @return the languages the user has enabled for validation (webvalidator-nu.languages)
 */
export const getEnabledLanguages = (): string[] => {
	const configured = getConfig().get<string[]>('languages', SUPPORTED_LANGUAGES);
	return Array.isArray(configured)
		? configured.map(l => String(l).toLowerCase()).filter(l => SUPPORTED_LANGUAGES.includes(l))
		: SUPPORTED_LANGUAGES;
};

/**
 * Check if a document can be validated (a supported language that is enabled in the settings)
 * @param document The document to check
 * @param showWarning show a warning popup explaining why the document can't be validated
 */
export const canValidate = (document: vscode.TextDocument | undefined, showWarning = false): document is vscode.TextDocument => {
	if (!document) {
		if (showWarning) vscode.window.showWarningMessage('Open an HTML or CSS file to validate it.');
		return false;
	}
	const languageId = document.languageId.toLowerCase();
	if (!SUPPORTED_LANGUAGES.includes(languageId)) {
		if (showWarning) vscode.window.showWarningMessage('Only HTML and CSS files can be validated.');
		return false;
	}
	if (!getEnabledLanguages().includes(languageId)) {
		if (showWarning) {
			vscode.window.showWarningMessage(
				`Validation of ${languageId.toUpperCase()} files is turned off in the settings.`,
				'Open Settings'
			).then(selection => {
				if (selection === 'Open Settings')
					vscode.commands.executeCommand('workbench.action.openSettings', `${CONFIG_SECTION}.languages`);
			});
		}
		return false;
	}
	return true;
};

/**
 * Convert the position of a validator message to a VS Code range.
 * The validator's lines and columns are 1-based and lastColumn is inclusive.
 * (hiliteStart/hiliteLength are offsets into the `extract` snippet, not line columns.)
 * @return the range of the message, or the start of the document if the message has no position
 */
export const getMessageRange = (message: IMessage): vscode.Range => {
	if (message.lastLine === undefined)
		return new vscode.Range(0, 0, 0, 0);

	const startLine = Math.max((message.firstLine ?? message.lastLine) - 1, 0);
	const endLine = Math.max(message.lastLine - 1, startLine);
	const endChar = Math.max(message.lastColumn ?? 0, 0);
	let startChar = Math.max((message.firstColumn ?? message.lastColumn ?? 1) - 1, 0);
	if (startLine === endLine && startChar > endChar)
		startChar = endChar;

	return new vscode.Range(startLine, startChar, endLine, endChar);
};
