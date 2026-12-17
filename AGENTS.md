# AGENTS.md — Tora Development Standards

This file is the source of truth for AI agents and contributors working in this
repository. Every repository change must follow these rules.

## Mandatory GitHub workflow

Use the Miraku issue-driven workflow for every change:

1. Create or identify the GitHub issue before editing files. Reuse an existing
   issue instead of creating a duplicate.
2. Start from an up-to-date `develop`. Fetch `origin/develop`, use
   fast-forward-only updates, and never discard unrelated user changes.
3. Create `agent/<issue-number>-<short-kebab-description>` from `develop` for
   agent work. Do not commit task work directly to `develop` or `main`.
4. Keep implementation, tests, and documentation aligned with the issue. A
   cohesive milestone requested as one batch may use its epic issue branch, but
   every included child issue must be listed separately in the pull request.
5. Push the branch and open a pull request targeting `develop`. Include
   `Closes #<number>` for each completed issue and record the verification run.
6. Do not merge a failing, pending, conflicted, or security-blocked pull
   request. Merge only when the user authorizes it and required checks pass.

The normal flow is:

```text
GitHub issue -> updated develop -> issue-linked branch -> commit -> PR to develop
```

Production promotion is a separate release PR from validated `develop` to
`main`.

## Project map

- `src/main`: Electron lifecycle, windows, tray, native focus, and IPC handlers.
- `src/renderer`: sandboxed React renderers and black-only UI styles.
- `src/core`: configuration, language detection, and processing rules.
- `src/services`: clipboard monitoring and external provider adapters.
- `tests/e2e`: deterministic Electron behavior and packaged-app smoke tests.
- `website`: static product site using the same monochrome product language.

## Runtime and security invariants

- One ordinary copy must never trigger processing. Windows double-copy
  detection uses the native clipboard sequence number; content polling alone
  must not synthesize a second copy.
- Empty, over-limit, URL-heavy, and code-like text must be rejected before any
  provider request.
- Clipboard, shortcut, and renderer entry points must share
  `ConfiguredTextProcessor`; do not create a second orchestration path.
- Never write internal markers, animation dots, or control tokens to the system
  clipboard.
- Preserve the user's prior clipboard on a failed Apply. Copy must never paste.
- Every renderer uses `nodeIntegration: false`, `contextIsolation: true`, and
  `sandbox: true`, a strict CSP, a typed preload, sender checks, and validated
  payloads. Never use `window.require` in renderer code.
- Provider keys and user text must not appear in logs, errors, screenshots, or
  test artifacts. Tests use local fake transports and isolated `TORA_DATA_DIR`
  directories; they never use real provider credentials.

The popup and platform focus contract is documented in
`docs/architecture/runtime.md`.

## Product UI

- Published surfaces use only black, white, and neutral gray. Do not add hue,
  gradients, glow effects, emoji controls, decorative cards, or a light theme.
- Build hierarchy with typography, spacing, and one-pixel rules.
- Preserve keyboard operation, visible focus, semantic labels, `dir="auto"` for
  user text, 200% zoom usability, and `prefers-reduced-motion` support.
- Update deterministic visual references when an intentional UI change alters
  a checked screenshot.

## Code quality

- Use explicit types. Prefer `unknown` plus narrowing; do not introduce `any`.
- Remove dead code, unused imports, duplicate orchestration, and comments that
  merely restate the code. Keep comments only for non-obvious platform or
  compatibility constraints.
- Keep functions focused. Extract validation and platform boundaries so they
  can be tested without launching the full app.
- Preserve unrelated worktree changes and avoid destructive Git operations.

## Required verification

Run the gates in release order:

```bash
npm ci
npm run lint
npm run type-check
npm test -- --runInBand
npm run build
npm run test:e2e
npm run pack -- --linux dir
npm run test:packaged -- release/linux-unpacked/tora-text
npm audit --omit=dev --audit-level=high
```

Use `xvfb-run -a` for Electron tests on headless Linux. Windows release work must
also run the native clipboard/focus E2E cases, build the NSIS artifact, and
smoke-test `release/win-unpacked/ToraText.exe`.
