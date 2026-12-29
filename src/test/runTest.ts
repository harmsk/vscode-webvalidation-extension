import * as fs from 'fs';
import * as os from 'os';
import * as path from 'path';

import { runTests } from '@vscode/test-electron';

async function main() {
	// VS Code puts its IPC socket in the user data folder. The default
	// (.vscode-test/user-data inside the checkout) can push the socket path
	// past the 103-character limit on macOS, so use a short temp folder.
	const userDataDir = fs.mkdtempSync(path.join(os.tmpdir(), 'vsct-'));
	try {
		// The folder containing the Extension Manifest package.json
		// Passed to `--extensionDevelopmentPath`
		const extensionDevelopmentPath = path.resolve(__dirname, '../../');

		// The path to test runner
		// Passed to --extensionTestsPath
		const extensionTestsPath = path.resolve(__dirname, './suite/index');

		// The VS Code version to test on, e.g. "1.150.0" (default: latest stable)
		const version = process.env.VSCODE_TEST_VERSION || undefined;

		// Download VS Code, unzip it and run the integration test
		await runTests({
			version,
			extensionDevelopmentPath,
			extensionTestsPath,
			launchArgs: [`--user-data-dir=${userDataDir}`],
		});
	} catch (err) {
		console.error('Failed to run tests', err);
		process.exitCode = 1;
	} finally {
		fs.rmSync(userDataDir, { recursive: true, force: true });
	}
}

main();
