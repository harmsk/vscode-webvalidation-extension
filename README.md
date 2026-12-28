<p align="center">
 <img width="100" height="100" src="images/webvalidator.png" alt="Web Validator icon" />
 <h2 align="center">Web Validator (W3C Nu) for VS Code</h2>
 <p align="center">Check your HTML and CSS against the web standards, using the <a href="https://validator.w3.org/nu/">W3C Nu HTML Checker</a>.</p>
</p>
<p align="center">
    <a href="https://marketplace.visualstudio.com/items?itemName=harmsk.webvalidator-nu">
      <img alt="Visual Studio Marketplace Version" src="https://img.shields.io/visual-studio-marketplace/v/harmsk.webvalidator-nu?style=for-the-badge">
    </a>
    <a href="https://marketplace.visualstudio.com/items?itemName=harmsk.webvalidator-nu">
      <img alt="Visual Studio Marketplace Rating (Stars)" src="https://img.shields.io/visual-studio-marketplace/stars/harmsk.webvalidator-nu?color=%23fadf93&style=for-the-badge">
    </a>
    <a href="https://github.com/harmsk/vscode-webvalidation-extension/actions/workflows/main.yml">
      <img alt="GitHub Workflow Status" src="https://img.shields.io/github/actions/workflow/status/harmsk/vscode-webvalidation-extension/main.yml?style=for-the-badge">
    </a>
    <a href="https://marketplace.visualstudio.com/items?itemName=harmsk.webvalidator-nu">
      <img alt="Visual Studio Marketplace Installs" src="https://img.shields.io/visual-studio-marketplace/i/harmsk.webvalidator-nu?color=%2365bad6&style=for-the-badge">
    </a>
</p>

- **Errors, warnings and tips in your editor**, from the same validator as [validator.w3.org](https://validator.w3.org/nu/): invalid nesting, missing attributes such as `alt`, unknown CSS properties, and more.
- **One click to validate**, or **validate as you type** with [your own validator server](#validate-as-you-type-with-your-own-server) (Docker, a dev container, or Java).
- Works with full pages and with HTML fragments (files without a `<!DOCTYPE html>`, such as templates).

> This is a maintained fork of [W3C Web Validator](https://github.com/celian-rib/vscode-webvalidation-extension) by Célian Riboulet. It is not affiliated with or endorsed by W3C.
>
> **Coming from the original extension?** Uninstall it, so files aren't validated twice. Settings are now named `webvalidator-nu.*` instead of `webvalidator.*`.

## Contents

- [Getting started](#getting-started)
- [Where your files go](#where-your-files-go)
- [Validate as you type with your own server](#validate-as-you-type-with-your-own-server)
- [Commands and settings](#commands-and-settings)
- [Troubleshooting](#troubleshooting)
- [Credits](#credits)

## Getting started

### 1. Validate a file

Open an HTML or CSS file and click the **Validate** button (✓) at the top right of the editor. You can also run **Web Validator: Validate Current File** from the Command Palette (<kbd>Ctrl</kbd>+<kbd>Shift</kbd>+<kbd>P</kbd>, or <kbd>Cmd</kbd>+<kbd>Shift</kbd>+<kbd>P</kbd> on a Mac).

<img src="images/validate-button.png" width="884" alt="The Validate button in the editor title bar, and issues underlined in an HTML file" />

### 2. See the issues

Issues are underlined in the file: red for errors, yellow for warnings, and blue for infos (tips). They're also listed in the **Problems** panel (<kbd>Ctrl</kbd>+<kbd>Shift</kbd>+<kbd>M</kbd>, or <kbd>Cmd</kbd>+<kbd>Shift</kbd>+<kbd>M</kbd> on a Mac). Click one to jump to it.

<img src="images/problems-panel.png" width="884" alt="The Problems panel listing the issues found by the W3C Nu validator" />

### 3. Fix them

Hover over an underlined issue to read the validator's explanation. When you edit a line, its issues disappear until the file is validated again.

<img src="images/issue-hover.png" width="853" alt="Hovering over an issue shows the W3C Nu validator message" />

To see the result for the current file, hover over the `{}` next to "HTML" or "CSS" in the status bar. It shows the issue counts, which server is used, and a **Validate** link. You can pin it to the status bar to keep it visible.

## Where your files go

By default, the file you validate is sent to the public W3C validator at [validator.w3.org](https://validator.w3.org/nu/), only when you click **Validate** (or save, if [`validateOnSave`](#settings) is on).

To keep your files on your own computer, [run your own validator](#validate-as-you-type-with-your-own-server). While `webvalidator-nu.serverUrl` is set, the extension never sends files to validator.w3.org, even when your server can't be reached.

## Validate as you type with your own server

The validator behind validator.w3.org is open source, so you can run it yourself. With your own server:

- **Files are validated as you type**, about a second after you stop, and when you open them. This isn't available with the public server, which can't take a request every few seconds.
- Your files stay on your computer, and validation works offline.
- Results come back in about 10–100 ms.

The validator needs about 300 MB of memory while it runs. Choose one of the setups below, then check that it works: open an HTML file, type something, and the issues update a second later.

### With Docker

Start the validator in the background. Docker restarts it when your computer restarts.

```sh
docker run -d --name vnu --restart unless-stopped \
  -p 127.0.0.1:8888:8888 \
  -e JAVA_TOOL_OPTIONS="-Xmx192m -XX:+UseSerialGC" \
  ghcr.io/validator/validator:latest
```

Then add this to your VS Code settings (**Preferences: Open User Settings (JSON)**):

```json
"webvalidator-nu.serverUrl": "http://localhost:8888"
```

- `-p 127.0.0.1:8888:8888` makes the validator reachable from your computer only, not from your network.
- `JAVA_TOOL_OPTIONS` limits its memory to about 300 MB, instead of about 650 MB with Java's defaults.
- To stop it, run `docker stop vnu`. To start it again, run `docker start vnu`.
- To update it, run `docker rm -f vnu` and `docker pull ghcr.io/validator/validator:latest`, then the `docker run` command above.

### In a dev container

Run the validator as a second container next to your dev container, with Docker Compose. The dev container doesn't need Java or Docker, and Docker-in-Docker isn't needed. GitHub Codespaces supports Docker Compose dev containers, so the same files work there.

Create these two files in your project's `.devcontainer` folder:

```yaml
# .devcontainer/docker-compose.yml
services:
  dev:
    image: mcr.microsoft.com/devcontainers/base:ubuntu
    volumes: [ "..:/workspaces/site:cached" ]
    command: sleep infinity
  vnu:
    image: ghcr.io/validator/validator:latest   # pin a digest for a stable version
    environment:
      JAVA_TOOL_OPTIONS: "-Xmx192m -XX:+UseSerialGC"
    restart: unless-stopped
    # no "ports:": only reachable from the dev container, at http://vnu:8888
```

```jsonc
// .devcontainer/devcontainer.json
{
  "dockerComposeFile": "docker-compose.yml",
  "service": "dev",
  "workspaceFolder": "/workspaces/site",
  "customizations": {
    "vscode": {
      "extensions": ["harmsk.webvalidator-nu"],
      "settings": { "webvalidator-nu.serverUrl": "http://vnu:8888" }
    }
  }
}
```

Then run **Dev Containers: Reopen in Container** from the Command Palette. This needs the [Dev Containers](https://marketplace.visualstudio.com/items?itemName=ms-vscode-remote.remote-containers) extension.

- If you already have a dev container image, use it in place of the `dev` service's image. The `vnu` service needs no changes.
- `site` in `/workspaces/site` is just a folder name for your project inside the container. Use the same name in both files.
- **To keep the validator version stable**, pin it. The `latest` tag changes whenever the validator is updated. To find the digest of the version you have, run this on the host:
  ```sh
  docker image inspect --format '{{index .RepoDigests 0}}' ghcr.io/validator/validator:latest
  ```
  Then use the result as the image, e.g. `image: ghcr.io/validator/validator@sha256:4bf1…`.

### With Java

If you have Java 11 or later, download `vnu.jar` from the [validator's releases](https://github.com/validator/validator/releases/latest) and run:

```sh
java -Xmx192m -XX:+UseSerialGC -Dnu.validator.servlet.bind-address=127.0.0.1 -cp vnu.jar nu.validator.servlet.Main 8888
```

Then set `webvalidator-nu.serverUrl` to `http://localhost:8888`.

### How it behaves

- The `{}` in the status bar shows when your own server is in use, e.g. "local, as you type". Hover over its **Validate** link to see the server's full URL.

  <img src="images/language-status.png" width="400" alt="The language status shows the result for the current file and that validation runs locally as you type" />

- Validating as you type shows results in the editor and the Problems panel, without popups. To validate only when you ask (or on save), turn off `webvalidator-nu.validateOnChange`.
- If your server can't be reached, you get one popup (unless `webvalidator-nu.validationNotification` is off), and the `{}` shows a warning with a **Retry** link until the server responds again.
- In an [untrusted workspace](https://code.visualstudio.com/docs/editor/workspace-trust), a `serverUrl` set in the workspace's own `.vscode/settings.json` is ignored, so a folder you open can't send your files to another server.

## Commands and settings

### Commands

| Command | What it does |
|---|---|
| **Web Validator: Validate Current File** | Validates the file in the active editor. Same as the ✓ button. |
| **Web Validator: Clear Validation Issues in Current File** | Removes the file's issues from the editor and the Problems panel. |

To add a keyboard shortcut, run **Preferences: Open Keyboard Shortcuts** and search for "Web Validator".

### Settings

| Setting | Default | Description |
|---|---|---|
| `webvalidator-nu.serverUrl` | `""` | URL of [your own validator server](#validate-as-you-type-with-your-own-server), e.g. `http://localhost:8888`. Empty uses the public server at validator.w3.org. |
| `webvalidator-nu.validateOnChange` | `true` | Validate as you type, about a second after you stop. Only used with your own server, never with the public one. |
| `webvalidator-nu.validateOnSave` | `false` | Validate HTML and CSS files when you save them. |
| `webvalidator-nu.languages` | `["html", "css"]` | Which file types to validate. Use `["html"]` to stop validating CSS files. CSS inside HTML `<style>` elements and `style` attributes is still checked as part of the HTML. |
| `webvalidator-nu.showWarning` | `true` | Show warnings. |
| `webvalidator-nu.showInfo` | `true` | Show infos, which are tips such as "Trailing slash on void elements has no effect". |
| `webvalidator-nu.validationNotification` | `true` | Show popups while validating, with the result, and when validation fails. When off, the result and failures appear only in the `{}` in the status bar. |

## Troubleshooting

**"Could not validate …: The W3C validator is unavailable"** \
The public validator is down, which happens occasionally. The message links to W3C's status page. Try again later, or [run your own validator](#validate-as-you-type-with-your-own-server).

**"Could not find …" or "Could not connect to …"** \
With the public server, check your internet connection and proxy settings. With your own server, check that it's running and that `webvalidator-nu.serverUrl` is correct. In a dev container, run `curl -s -o /dev/null -w '%{http_code}\n' http://vnu:8888/` in the container's terminal: it should print `200`. If it doesn't, check the validator container with `docker compose ps` on the host. The validator takes a few seconds to start, and the extension tries again on your next edit.

**Recent CSS features are reported as errors** \
The validator's CSS checker doesn't know some recent CSS yet, for example `container-type` and `@container` (container queries). These errors come from the validator itself, so validator.w3.org reports them too. You can ignore them, or turn off CSS validation with `webvalidator-nu.languages`.

**Issues in an HTML fragment** \
A file without `<!DOCTYPE html>` at the top is treated as a fragment, such as a template or a partial page, and is wrapped in a minimal page before it's validated. Issues are still shown on the right lines of your file. Add `<!DOCTYPE html>` if the file is meant to be a full page.

**More detail** \
Run **Output: Show Output Channels…** and choose **Web Validator (W3C Nu)** to see the extension's log, including the technical reason for each failure.

## Credits

- Original extension by [Célian Riboulet](https://github.com/celian-rib).
- Maintained by Kyle J. Harms.
- Version 2.0 was largely written with [Claude Code](https://claude.com/claude-code), Anthropic's AI coding assistant, under the maintainer's direction and review.
- Validation by the [Nu Html Checker](https://validator.github.io/validator/), run by W3C at [validator.w3.org](https://validator.w3.org/nu/).

[Report a bug or suggest a feature](https://github.com/harmsk/vscode-webvalidation-extension/issues) · [Contributing](CONTRIBUTING.md) · [Changelog](CHANGELOG.md)
