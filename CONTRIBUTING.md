## Project setup :

- [Fork](https://github.com/harmsk/vscode-webvalidation-extension/fork) the project
- Install [Node.js](https://nodejs.org/) 24.5 or newer (CI uses the current LTS, Node 26)
- Install dependencies : `npm i`
- Create your feature branch
- Install the eslint vscode extension

## Start the project :

- Open debug tab in vscode
- Select "Run extension" in the drop down menu
- And then press [Run >]

## Run tests

You can run the test suite: `npm run test`.

To test on a specific VS Code version, e.g. the minimum supported one: `VSCODE_TEST_VERSION=1.150.0 npm test`.

On Linux without a display, use `xvfb-run -a npm test`. If you run it from VS Code's integrated terminal, `unset ELECTRON_RUN_AS_NODE` first.

## Package and publish

- Build a local `.vsix`: `npm run package`
- Publish to the VS Code Marketplace: `npm run publish` (requires `npx vsce login harmsk`)

## Code overview

- `src/extension.ts` - activation: creates the objects below and registers commands and events
- `src/validation.ts` - `ValidationController`: runs validations (one per file at a time, as you type with a custom server) and reports results
- `src/validator.ts` - the request to the W3C Nu validator, and partial-HTML wrapping
- `src/server.ts` - the validator server to use (the public one, or the `serverUrl` setting)
- `src/diagnostics.ts` - `DiagnosticStore`: the issues of each file, shown as VS Code diagnostics, auto-cleared when their lines are edited
- `src/languageStatus.ts` - the extension's entry in the language status (the `{}` next to "HTML"/"CSS" in the status bar)
- `src/requestErrors.ts` - user-facing messages for request failures
- `src/utils.ts` - settings helpers and validator position to VS Code range conversion

See also the [VS Code extension API docs](https://code.visualstudio.com/api).
