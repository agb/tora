# Runtime, popup, and platform contract

## Translation lifecycle

Tora has one processing path. Clipboard changes, the configured global
shortcut, and trusted renderer requests all resolve the current configuration
and use `ConfiguredTextProcessor`. Its synchronous preflight rejects empty,
short, over-limit, URL-heavy, and code-like text before a provider can be
constructed or contacted.

An ordinary clipboard change only records the candidate. On Windows, a second
real copy of the same normalized text is identified by
`GetClipboardSequenceNumber`. The explicit translation shortcut captures text
selected at that moment: Linux reads the primary selection through Electron or
the available `wl-paste`, `xclip`, or `xsel` desktop bridge without falling back
to potentially stale regular clipboard text. Windows and macOS issue the
platform copy command and require evidence that the clipboard changed. Capture
failure stops before provider construction and displays an actionable error.

Shortcut changes use a narrow IPC contract that accepts one known shortcut key
and one recorder-generated accelerator. The main process rejects duplicates,
applies registration immediately, and rolls the persisted value back when the
operating system cannot register it.

The Settings window can check registration, force a new registration attempt
and temporarily listen for test activations. A test never invokes an action.
It ends on Stop, Settings close, a binding change or after 15 seconds.
GNOME Wayland approval requires a matching assignment under the correct
desktop ID as well as Electron registration. Missing or unreadable portal
state does not imply approval. Other Wayland desktops use Test to establish
actual delivery. Repair requests registration without granting permissions.

Turkish and Korean grammar corrections use the configured model when enabled.
Other languages offered by Settings use LanguageTool. Unsupported Cloud
Translation corrections do not trigger an additional provider request.

## Credential boundary

`AppConfig` carries preferences only. Settings submits explicit key changes
on Save. Omission preserves a key and null deletes it. Only the Settings
window's main frame may submit changes, reset, or query key presence. Neither
renderer can read a saved value through IPC. Password fields are cleared on
success. The main process briefly handles new, legacy, and environment keys
when forwarding them to the private Electron utility process.

The utility process owns OS keyring operations and provider HTTP calls.
Each profile directory maps to its own keyring service and each provider has
a distinct entry. On Linux, the native binding is pinned to Secret Service.
Before changing the legacy settings file, migration checks every write by
reading it back. A conflicting key, inaccessible keyring, or failed write
prevents replacement. A repeated migration accepts matching entries.
The preferences file is replaced atomically using a private temporary file.

The worker resolves the selected key per operation. Provider destinations
are fixed in the adapters and HTTP redirects are disabled. Only an unpackaged
test instance with a separate data directory accepts a loopback transport.
The worker returns processing results, static errors or key status. There is
no raw-key read operation on its channel. Process separation limits exposure
to renderers. It cannot protect against control of the user's OS account or
a compromised privileged process.

## Popup lifecycle

One accepted trigger owns at most one popup. The main process captures the
foreground target before showing it, creates one hidden sandboxed window, and
publishes typed loading, success, or error state through the popup preload. The
window is positioned inside the nearest display's `workArea`; it is resizable
and its user text scrolls and wraps.

The renderer can only request get-state, Apply, Copy, and Close. The main
process checks the sender, validates payload type, length, and equality with the
current result, and rejects navigation or new windows. Apply is only offered
when a supported desktop reports a focused editable field with the same
selection. The main process also enforces this check. After focus restoration
the helper checks the control identity and selection digest again before
sending paste. A failed attempt keeps Copy available. Copy never pastes.
Enter invokes the primary action unless a button already has keyboard focus.

## Focus and paste support

- Windows uses Koffi for window focus and UI Automation to inspect the
  selected range of a writable, non-password Edit control.
- Linux X11 requires xdotool, Python 3, PyGObject and AT-SPI. The helper checks
  the active window and its process, accessible field and selection.
- Wayland and other desktops without a verified paste path use Copy only.
  Missing helpers and inaccessible or read-only controls also use Copy only.

No platform path writes application markers or progress animation into the
system clipboard.

## Test boundaries

Electron E2E runs with a fresh `TORA_DATA_DIR`, a local HTTP provider, and an
isolated clipboard. Linux covers renderer sandboxing, settings, popup states,
and packaged entry smoke under Xvfb. Windows additionally covers native
double-copy signaling, target restoration, wrong-target protection, cancel,
Copy, Apply, and failure recovery.
