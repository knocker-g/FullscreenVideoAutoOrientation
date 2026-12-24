# Fullscreen Video Auto Orientation

A Chromium Manifest V3 extension that aims to match the screen orientation to the
video being watched in fullscreen on YouTube.

**Status: proof-of-concept foundation.** The extension loads its scripts and logs its
version. Video selection, orientation decisions and rotation are not implemented yet.

Follows [ANDS](https://github.com/knocker-g/ai-native-development-standard) v0.1.0,
profile M. This README also serves as the project charter while the project is this small.

## Constraints

- Runs only on `https://www.youtube.com/*`, in the top frame and the isolated world.
- Requests only the `storage` permission, reserved for later settings. No host permissions.
- No network requests, telemetry, remote code, credential access or private APIs.
- `src/core/` (created with its first real feature) must not depend on browser globals
  or on code outside that directory.

## Setup

Requires Node.js 22 or later (checked with 24.12.0) and npm.

```sh
npm ci
npm run build   # writes dist/chromium/
npm test        # rebuilds, then inspects the output and the core boundary
```

## Load unpacked

1. Run `npm run build`.
2. Open `chrome://extensions` and turn on Developer mode.
3. Choose **Load unpacked** and select `dist/chromium`.

The content script logs at the console's Verbose level. Startup errors are thrown with a
`[FVAO]` prefix, the failed stage and the original cause.

## Layout

- `manifests/chromium.json`: manifest source; keep its version equal to `package.json`
- `src/chromium/`: content script and service worker, bundled by esbuild into classic scripts
- `scripts/`: build and core boundary check
- `test/`: `node:test` checks

## Not verified

The tests inspect files and run the bundles against stubs. Loading in a real browser,
behaviour on YouTube, and physical rotation on a device have not been verified.
