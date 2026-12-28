import * as vscode from 'vscode';

let channel: vscode.LogOutputChannel | undefined;

/**
 * The extension's log, shown in the Output panel as "Web Validator (W3C Nu)"
 */
export const getLog = (): vscode.LogOutputChannel => {
	if (!channel)
		channel = vscode.window.createOutputChannel('Web Validator (W3C Nu)', { log: true });
	return channel;
};
