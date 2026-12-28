<p align="center">
 <img width="100px" height="100px" src="https://raw.githubusercontent.com/harmsk/vscode-webvalidation-extension/main/images/webvalidator.png" align="center" alt="Web Validator icon" />
 <h2 align="center">Web Validator (W3C Nu) for VS Code</h2>
 <p align="center">Check the <a href="https://validator.w3.org/docs/help.html#validation_basics">markup<a/> validity of your web documents !</p>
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
    <h4 align="center">Validity is one of the quality criteria for a Web page</h4>
</p>

> This is a maintained fork of [W3C Web Validator](https://github.com/celian-rib/vscode-webvalidation-extension) by Célian Riboulet.
> Validation is performed by the [W3C Nu HTML Checker](https://validator.w3.org/nu/). This extension is not affiliated with or endorsed by W3C.
>
> **Coming from the original extension?** Uninstall it to avoid duplicate status bar buttons. Settings now live under `webvalidator-nu.*` instead of `webvalidator.*`.

***
<br />

## 1/ Start the validation of your file !
Press the extension button and the validation will start right away.
>![](https://github.com/harmsk/vscode-webvalidation-extension/blob/main/images/command-button.png?raw=true)

<br />

## 2/ Check if any issue is detected !
If errors are detected you'll be able to see them directly in your file.
>![](https://github.com/harmsk/vscode-webvalidation-extension/blob/main/images/popup.png?raw=true)

<br />

## 3/ Correct your issues !
All errors and warnings have a diagnostic that will help you to correct them.
>![](https://github.com/harmsk/vscode-webvalidation-extension/blob/main/images/diagnostic.png?raw=true)

>![](https://github.com/harmsk/vscode-webvalidation-extension/blob/main/images/diagnostic2.png?raw=true)

>![](https://github.com/harmsk/vscode-webvalidation-extension/blob/main/images/diagnostic3.png?raw=true)

<br />

## Settings

| Setting | Default | Description |
|---|---|---|
| `webvalidator-nu.languages` | `["html", "css"]` | Which file types to validate. Use `["html"]` to stop validating CSS files. CSS inside HTML `<style>` elements and `style` attributes is still checked as part of the HTML. |
| `webvalidator-nu.validateOnSave` | `false` | Validate HTML/CSS files when they are saved. |
| `webvalidator-nu.validationNotification` | `true` | Show popup notifications for validation progress, results and failures. When off, results and failures are shown only in the status bar. |
| `webvalidator-nu.showWarning` | `true` | Show warnings. |
| `webvalidator-nu.showInfo` | `true` | Show informational messages (e.g. "Trailing slash on void elements"). |

<br />

***

<br />

> [Report a bug](https://github.com/harmsk/vscode-webvalidation-extension/issues) <br />
> Maintainer: Kyle J. Harms <br />
> Original author: Célian Riboulet
