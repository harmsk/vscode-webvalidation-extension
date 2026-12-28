# Web Validator (W3C Nu) - Change Log

## [2.0.0] Unreleased

First release of the maintained fork, published as `harmsk.webvalidator-nu`.

- New `webvalidator-nu.serverUrl` setting to use your own W3C Nu validator server (e.g. `vnu.jar` or the Docker image) instead of validator.w3.org. Files then stay on your machine, and the extension never falls back to the public server. See the README for a dev container setup.
- Validate as you type (new `webvalidator-nu.validateOnChange` setting, on by default) when using your own server: files are validated about a second after you stop typing, and when they are opened. These validations don't show popups, and a server that can't be reached is shown in the language status (with at most one popup until it responds again).
- **Status bar redesign:** the "W3C validation" and "Clear W3C validation" status bar buttons are replaced by:
  - a **Validate** button (✓) in the editor title bar of HTML and CSS files;
  - an entry in the language status (the `{}` next to "HTML"/"CSS" in the status bar), shown for HTML and CSS files only. It shows the server in use, the result for the current file (e.g. "2 errors, 1 warning"), a spinner while validating, and a warning with a **Retry** link when the server can't be reached. It can be pinned to the status bar.
  - Clearing issues is still available from the Command Palette and the result popups.
- New `webvalidator-nu.languages` setting to choose which file types are validated, e.g. `["html"]` to stop validating CSS files ([celian-rib#44](https://github.com/celian-rib/vscode-webvalidation-extension/issues/44)).
- **Breaking:** settings and commands renamed from `webvalidator.*` to `webvalidator-nu.*`.
- Security: TLS certificate verification is no longer disabled when contacting the W3C validator.
- Security: removed all runtime dependencies (`axios` replaced by the built-in `fetch`; unused `rewire` removed).
- Validation requests now time out after 30 seconds, and HTTP errors are reported instead of failing silently.
- Requires VS Code 1.96 or later (needed so validation requests use your proxy settings).
- Updated toolchain (TypeScript 5, ESLint 10 flat config, `@vscode/test-electron`, `@vscode/vsce`).
- Fixed diagnostic severity tests that were silently not running.
- Fix "document is not valid (0 errors)" notification when only hidden infos/warnings were found; hidden messages are no longer counted.
- Fix W3C warnings being treated as infos (the Nu validator reports them as type `info` with subType `warning`), which made the `showWarning` setting ineffective.
- When there are no errors but some warnings/infos, a warning notification now says the document is valid instead of showing an error.
- `validationNotification: false` now also hides the progress popup and request-failure popups; failures are shown in the language status instead.
- Clearer error messages when the W3C validator can't be reached, explaining the likely cause (offline, firewall/proxy, HTTPS interception, timeout, rate limiting, service down, file too large) and what to do. Temporary failures offer a **Retry** button, and technical details are written to a new "Web Validator (W3C Nu)" log in the Output panel.
- When the public validator is down and redirects requests to its status page, the error now says so and names the page, instead of reporting an unreadable response.
- Fix missing closing parenthesis in the validation notification when infos are hidden.
- Fix issues being highlighted in the wrong place: positions now use the validator's line/column numbers (previously an offset into a text snippet was used as the column, so most highlights were misplaced, and CSS ones often ended up past the end of the line).
- Issues are now kept per file: validating or editing one file no longer clears or moves the issues of another, and switching files while a validation is running no longer drops or misplaces its results.
- Validate on save now validates the file that was saved (not the active editor), and a new validation of a file cancels the previous one still in progress.
- Problems panel shows "W3C Nu" as the source of each issue.
- The clear command clears the issues of the current file.
- Commands are listed under "Web Validator" in the Command Palette.
- The extension now activates only when an HTML or CSS file is opened.
- Fix issues on the last line of a file being cleared when editing anywhere in the document.
- Fix issue locations in partial HTML files: multi-line issues were highlighted on the wrong lines, leading blank lines shifted every issue, and first-line columns were offset by added indentation.
- Fix documents with a lowercase `<!doctype html>` being treated as partial HTML (producing bogus "stray doctype" errors).
- Fix issues reported in the added partial-HTML wrapper being placed at an invalid line 0.


## [1.3.1] July 9th, 2023

- Fix "Illegal argument: character must be non-negative" [celian-rib#36](https://github.com/celian-rib/vscode-webvalidation-extension/issues/36)
- Update dependencies.

## [1.3.0] February 13th, 2023

- Added extension settings to show/hide specific diagnostics levels.
- Added the possibility to validate partial HTML files (With no Doctype - head - body)

## [1.2.2] January 22nd, 2022

- Better error messaging while W3C validation service is unavailable [celian-rib#21](https://github.com/celian-rib/vscode-webvalidation-extension/issues/21)

## [1.2.1] October 9th, 2021

- Validating on save is no more enabled by default.
- Fix "An error has occurred" [celian-rib#19](https://github.com/celian-rib/vscode-webvalidation-extension/issues/19)

## [1.2.0] September 21st, 2021

- Setting to show/hide validation popups.

## [1.1.1] September 5th, 2021

- Validate compatible files on save (Can be disabled in the extension settings).

## [1.1.0] September 5th, 2021

- Structural refactor.

## [1.0.9] February 19th, 2021

- Status bar item is now smaller on unsupported files.

## [1.0.8] January 9th, 2021

- Warnings clear fix.

## [1.0.7] January 3rd, 2021

- CSS file support added.
- Clear button in status bar.

## [1.0.6] January 3rd, 2021

- Clear only warnings after validation.

## [1.0.5] December 31st, 2020

- Auto clear issues when the corresponding line is edited.

## [1.0.4] December 30th, 2020

- Clear command added.
- Fix : Warnings are not shown as errors anymore.

## [1.0.2] [1.0.3] December 30th, 2020

- Initial release.
