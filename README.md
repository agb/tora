# ToraText · Desktop translator for Windows and Ubuntu

Select text in a browser, editor or chat and press <kbd>Ctrl</kbd> + <kbd>Alt</kbd> + <kbd>C</kbd>. ToraText detects the source language and shows the translation in a popup. Choose from ten target languages, copy the result or replace a selection in a supported editor.

**[Download for Windows · x64](https://github.com/agb/tora/releases/latest/download/ToraText-Setup-x64.exe)** · **[Download for Ubuntu · amd64](https://github.com/agb/tora/releases/latest/download/tora-text-amd64.deb)** · [Release notes](https://github.com/agb/tora/releases/latest)

ToraText is **free and open source**. No ToraText account, subscription or usage quota. Bring your own API key for OpenAI, DeepSeek, Anthropic, Google Gemini or Google Cloud Translation. Your provider may charge for requests.

| Translation popup | Desktop dashboard |
| :--- | :--- |
| <img src="tests/e2e/app-smoke.test.ts-snapshots/popup-linux.png" width="420" alt="A Spanish meeting update translated into English, ready to copy"> | <img src="tests/e2e/app-smoke.test.ts-snapshots/dashboard-linux.png" width="420" alt="ToraText dashboard showing clipboard monitoring and the translation shortcut"> |

## Install

| Platform | Latest installer | Installation |
| --- | --- | --- |
| Windows x64 | [ToraText-Setup-x64.exe](https://github.com/agb/tora/releases/latest/download/ToraText-Setup-x64.exe) | Run the installer and choose an installation folder. |
| Ubuntu amd64 | [tora-text-amd64.deb](https://github.com/agb/tora/releases/latest/download/tora-text-amd64.deb) | In the download folder, run `sudo apt install ./tora-text-amd64.deb`. |

The Windows installer is unsigned. To verify your download, compare the output of
`Get-FileHash .\ToraText-Setup-x64.exe -Algorithm SHA256` in PowerShell or
`sha256sum tora-text-amd64.deb` on Ubuntu with [SHA256SUMS](https://github.com/agb/tora/releases/latest/download/SHA256SUMS) from the same release.

## Translate selected text

1. Open **Settings**. Choose a provider, enter your API key and pick one of ten languages under **Target language**. Click **Save**.
2. Select text in another window and press **Ctrl + Alt + C**. On Windows with monitoring on, you can also copy the same text twice within 800 ms. A single copy never starts a translation.
3. Choose **Copy** to use the result elsewhere. **Apply** replaces the selection when ToraText can verify an editable field on Windows or X11. On Wayland, copy and paste manually. **Esc** dismisses the popup.

### Choose your target language

![Translation settings with English selected and the provider key stored in the system keyring](tests/e2e/app-smoke.test.ts-snapshots/translation-settings-linux.png)

Open **Settings → Target language** to switch between English, French, German, Italian, Japanese, Korean, Portuguese, Russian, Spanish and Turkish. Choose English once to translate both Spanish emails and Japanese articles. Detection works best with a complete sentence.

If the selection is already in your target language, ToraText can check its grammar. You can turn this off in Settings.

### Keyboard shortcuts

| Keyboard shortcut | Action |
| --- | --- |
| Ctrl + Alt + C | Translate the selection |
| Ctrl + Alt + M | Pause or resume clipboard monitoring |
| Ctrl + Alt + W | Show or hide the dashboard |

Change a shortcut by clicking it and pressing the new combination. In **Settings → Shortcuts**, **Test** listens for 15 seconds without running actions. **Repair** retries registration. On GNOME Wayland, approve the desktop prompt. For X11 selection replacement, install `xdotool`, `python3-gi` and `gir1.2-atspi-2.0` if your desktop lacks them.

## Configuration and privacy

ToraText runs on the desktop. No ToraText server or account is required.
Translation sends the selected text directly to the chosen provider. Grammar
correction for Turkish and Korean uses your selected AI model and may incur
provider charges. Google Cloud Translation does not offer this correction.
Other target languages in Settings use LanguageTool. Both translation and
correction require a network connection.
Provider URLs are fixed in the app. Custom endpoint overrides in older
configuration files are no longer used.

**Settings → Save** stores each API key in Windows Credential Manager or the
Linux desktop's Secret Service (for example, GNOME Keyring). On Linux, start
and unlock a Secret Service provider in your desktop session. If the keyring
is unavailable, new keys cannot be saved. ToraText never falls back to a
plaintext file.

Select a provider to see its key status. Leave the field blank to keep the
saved key, type a new key to replace it, or choose **Remove** and then **Save**
to delete it. **Reset** asks for confirmation before clearing all saved keys.
Google Gemini and Google Cloud Translation use independent credentials.

Preferences remain in `~/.tora-text/app.config.json`. On upgrade, ToraText
moves legacy keys into the system keyring and verifies them before replacing
the file. If migration fails, the original file may still contain plaintext
keys. Check that the keyring is unlocked and the file is writable, then
restart. Older backups may still contain keys. Rotate those keys if needed.

Optional environment fallbacks are `OPENAI_API_KEY`, `DEEPSEEK_API_KEY`,
`ANTHROPIC_API_KEY`, `GEMINI_API_KEY`, and `GOOGLE_TRANSLATE_API_KEY` (or
`GOOGLE_API_KEY` for Cloud Translation). A saved key takes precedence.
Removing a saved key reactivates its environment fallback if set.

## Run from source

Requires Node.js 22.12 or newer. Run these commands from the repository root.

```bash
npm ci
npm run build
npm start
```

`npm start` runs the built application. `npm run dev` rebuilds first and then starts Electron.

On Linux, ToraText registers a stable desktop identity for Wayland global
shortcuts. Development runs create a hidden user-level desktop entry for that
identity; packaged installs generate the matching entry. GNOME may show a
one-time consent dialog for the three shortcuts when the app first starts.

## Build and test

After `npm ci`, run the following checks on Ubuntu with Xvfb, D-Bus and GNOME Keyring installed.

```bash
npm run check
xvfb-run -a npm run test:e2e
npm run pack -- --linux dir
xvfb-run -a npm run test:packaged -- release/linux-unpacked/tora-text
npm audit --omit=dev --audit-level=high
npm run dist -- --linux deb --x64 --prepackaged release/linux-unpacked
```

On Windows, run `npm run check`, `npm run test:e2e`, `npm run dist -- --win nsis --x64` and `npm run test:packaged -- release/win-unpacked/ToraText.exe`. Installers are written to `release/`. Packaging does not publish a release.

See the [runtime and privacy architecture](docs/architecture/runtime.md) and [contribution guide](CONTRIBUTING.md). If you [report a bug](https://github.com/agb/tora/issues/new/choose), use sample text and omit keys, personal content and configuration files.

## License

[ISC](LICENSE) · Copyright © 2026 Ali Bektash
