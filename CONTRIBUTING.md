# Contributing to ToraText

Start with an [issue](https://github.com/agb/tora/issues) describing the problem or the change you have in mind. Include the operating system and a short example with invented text. Keep personal text, API keys, settings files and clipboard contents out of bug reports and test fixtures.

## Development

Use Node.js 22.12 or newer. Start from the latest `develop` and make a branch for the issue. If you use a fork, sync it with the upstream repository first.

```sh
npm ci
npm run dev
```

- Keep the desktop UI monochrome, keyboard accessible and usable at 200% zoom.
- Route text through `ConfiguredTextProcessor`. A single copy must never trigger a provider request.
- Test provider changes with a fake transport and disposable data directories. Avoid personal credentials.
- Update the documentation and deterministic screenshots when behavior or visuals change.

Read the [runtime contract](docs/architecture/runtime.md) and run the [build and test checks](README.md#build-and-test). For Windows changes, include the native clipboard and focus tests plus an NSIS build and packaged smoke test.

## Pull requests

Target `develop`. Describe the behavior change, reference the issue with `Closes #123`, and list the checks you ran and any platform you could not test. Releases go through a separate pull request from `develop` to `main`.
