# Maintenance

## Build and check

Requires Node.js 22 or later (checked with 24.12.0) and npm.

```sh
npm ci
npm test        # builds dist/chromium/, then runs every check
```

The checks cover the controller, the policy, the toolbar, the wiring of the built scripts,
the manifest, the translations, the icons, the core boundary, and a scan of the source and
output for forbidden APIs, logging and site-specific code. A pass does not replace a trial on a
device.

## Layout

- `manifests/chromium.json`: manifest source
- `src/core/`: browser-independent video selection and orientation policy
- `src/chromium/`: content script (fullscreen and orientation) and service worker (setting
  and toolbar), which esbuild bundles into classic scripts
- `assets/icon.svg`: the only source of the icon. `assets/icons/` is generated from it
- `assets/_locales/`: English (default) and Japanese texts for the manifest. The product name
  is the same in both and stays in the manifest. Diagnostics are always in English.
- `scripts/`: build, icons and core boundary check
- `test/`: `node:test` checks

## Version numbers

Each product of the Browser Tools Family is numbered on its own. For this extension:

| Version | Meaning |
| --- | --- |
| 0.x.y | Initial development and evaluation, before the first stable version |
| 1.0.0 | First stable version: sets the baseline for basic functions and compatibility |
| Major (X) | A change that breaks compatibility for existing users |
| Minor (Y) | A new feature or easier operation that keeps compatibility |
| Patch (Z) | A fix, or a small visual change that does not alter behaviour |

- A change to documents only does not normally change the version.
- The Git tag is `vX.Y.Z`; the manifest and the package use `X.Y.Z`.
- Phase, issue and internal test numbers are never used as a version.
- 1.0.0 marks the end of initial development. It does not break compatibility with 0.2.1.

## Change the icon

1. Edit `assets/icon.svg`. `scripts/render-icon.js` supports only what the file uses now, and
   stops with an error on anything else. It also holds the two rules that are not in the file:
   thicker arrows at 16 px, and the grey colours of the off state.
2. Run `npm run icons`, which needs no extra tools, and look at every size on a light and a dark
   background.
3. Run `npm test`, and commit the SVG together with the eight PNGs. The tests fail if they differ.

Never draw the word OFF in the image: the extension adds it as a badge. The SVG and the scripts
are not part of the package.

## Prepare a package

1. Set the same version in `package.json`, `package-lock.json` and `manifests/chromium.json`.
   Never reuse a version for different contents.
2. In a clean copy of the commit, run `npm ci` and `npm test`.
3. Pack the contents of `dist/chromium`, so that `manifest.json` is at the root of the ZIP:

   ```sh
   cd dist/chromium
   python -c "import pathlib, zipfile; z = zipfile.ZipFile('../fvao-chromium-VERSION.zip', 'w', zipfile.ZIP_DEFLATED); [z.write(p) for p in sorted(pathlib.Path('.').rglob('*')) if p.is_file()]; z.close()"
   ```

4. Extract the ZIP into an empty folder and compare it with `dist/chromium`. Record the
   commit and the SHA-256 of the ZIP. The hash also depends on file times, so compare
   contents, not hashes, when rebuilding.
5. Try that ZIP on a device, and update "Verified and not verified" in the README.
6. Keep the previous ZIP for going back.

## Changing permissions or site access

`permissions`, `matches` and the other manifest keys are fixed by tests on purpose. Before
changing them, get the owner's approval, and tell users what is added and why, in the README
and in the release notes. When an update asks for more access, a browser may disable the
extension until the user accepts; copies loaded by hand may get no such prompt.

## Contents of a package

A package holds only `manifest.json`, two scripts built from `src/`, eight icons drawn from
`assets/icon.svg`, and the English and Japanese `messages.json`. It contains no
third-party runtime code. The only direct dependency is the build tool esbuild (MIT), which is not distributed.

## GitHub release checklist

- Review the site access and privacy section of the README against the packaged manifest. Confirm the device evidence and unresolved limitations.
- Use the exact tested ZIP. Attach the MIT licence alongside it and include the full notice in the release notes. Keep the notice with redistributed copies.
- Verify the ZIP digest against the release notes. Never publish diagnostic builds, private metadata or local test evidence.
- After explicit release approval, tag the reviewed commit, publish the release and check both downloads. Verify that GitHub Issues is enabled for best-effort support.
- A store submission or a Firefox port requires a separate review.
