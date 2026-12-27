**English** · [**日本語の使い方・インストール**](README.ja.md) · [Privacy policy](PRIVACY.md) · [プライバシーポリシー](PRIVACY.ja.md)

# <img src="assets/icons/icon48.png" width="40" alt=""> Fullscreen Video Auto Orientation

A Chromium Manifest V3 extension that matches the screen orientation to the video being
watched in fullscreen, on supported HTTPS pages.

[**Install from the Chrome Web Store**](https://chromewebstore.google.com/detail/fullscreen-video-auto-ori/icoagilbjajgmcgbpdccgbbkjgbnhiic) · [Download 0.2.1 for manual install (ZIP)](https://github.com/knocker-g/FullscreenVideoAutoOrientation/releases/download/v0.2.1/fvao-chromium-0.2.1.zip) · [Releases](https://github.com/knocker-g/FullscreenVideoAutoOrientation/releases) · [Report a problem](https://github.com/knocker-g/FullscreenVideoAutoOrientation/issues) · [MIT licence](LICENSE)

Version 0.2.0 was tested on one Android device with Quetta; 0.2.1 contains the same scripts. Google Chrome for Android cannot install extensions, and desktop Chrome usually refuses to turn the screen. Start a video, then use the site’s fullscreen button. The extension does not need a separate start button.

Follows [ANDS](https://github.com/knocker-g/ai-native-development-standard) v0.1.0,
profile M. This README also serves as the project charter while the project is this small.
Building, checking and distributing are described in [docs/maintenance.md](docs/maintenance.md).

## Behaviour

- **Main video:** the playing video with the largest visible area inside the fullscreen
  element, or the largest paused or ended one if none is playing. Videos with no visible
  area or no known dimensions are ignored. Iframes and shadow trees are not searched.
  If the fullscreen element is the page root and reports a width but no height, the viewport
  is used in place of its rectangle.
- **Orientation:** the video is fitted into the screen in both orientations, and the one
  that shows it at least 1.10 times larger wins. Smaller gains leave the orientation alone.
- **Fullscreen:** the decision is made once, on entering fullscreen, and the orientation is
  released on exit. Later changes to the video are not followed, and failures are logged
  but not retried.
- **Other fullscreen pages:** the extension releases the orientation only while a request of
  its own is pending or granted. Without a suitable video, or after a refused request, it
  leaves the orientation alone.
- **Start of a page:** nothing is locked or released until the stored setting has been read.
  If it cannot be read, the extension counts as on.
- **Toolbar icon:** a click turns the extension on or off for all tabs and is remembered.
  Off shows a pale icon with an `OFF` badge. Turning it off in fullscreen releases the
  orientation at once; turning it on again takes effect the next time fullscreen starts.
  To return to the initial state, click until the badge is gone.
- **Language (from 0.2.1):** the extension's description and the button's
  tooltip are in Japanese or English, following the browser. Other languages get English.

## Site access and privacy

Read the full privacy policy in [English](PRIVACY.md) or [日本語](PRIVACY.ja.md).

- The content script is loaded into the top frame of every `https://` page that the browser
  lets extensions run on, **including pages without any video**. There it only waits for
  fullscreen to start or end; it looks for videos only when fullscreen starts.
- **Off means that the orientation is not controlled.** The script is still loaded. To keep
  it off pages altogether, disable or remove the extension, or limit its site access in the
  browser's extension settings if the browser offers that.
- It is not loaded on HTTP pages, local files or inside iframes.
- The only stored data is the on/off setting, in the browser's local extension storage.
- Nothing is sent anywhere: no network requests, telemetry or remote code. Page addresses,
  titles and contents are neither stored nor logged.

## Constraints

- Matches exactly `https://*/*`, in the top frame and the isolated world.
- Requests only the `storage` permission. No `host_permissions` or optional permissions.
- Uses only the standard Fullscreen and Screen Orientation APIs, without polling, private
  APIs or handling for particular sites.
- `src/core/` must not depend on browser globals or on code outside that directory.

## Known limits

- A page's own orientation lock cannot be told apart from ours. If the page locks the
  orientation while a request of ours is in force, leaving fullscreen releases it as well.
- If something other than a video is fullscreen but contains a video, such as an article or
  a game with a clip, that video decides the orientation.
- Videos in iframes, which many sites use to embed players, and in shadow trees are not
  handled.
- Browsers without orientation lock, such as those on most desktops, refuse the request.
- Chat can cover part of the video in fullscreen. This also happens with the extension off;
  the extension does not change the page layout.

## Install, update and go back

**From the store (recommended):** open the [Chrome Web Store page](https://chromewebstore.google.com/detail/fullscreen-video-auto-ori/icoagilbjajgmcgbpdccgbbkjgbnhiic) in a browser that can install
extensions from it, add the extension and reload open pages. The browser normally keeps it up to date.
Installing from the store in Quetta has not been checked; the ZIP is the way that was tested there.

**By hand:** use the [0.2.1 ZIP](https://github.com/knocker-g/FullscreenVideoAutoOrientation/releases/download/v0.2.1/fvao-chromium-0.2.1.zip) attached to the [release](https://github.com/knocker-g/FullscreenVideoAutoOrientation/releases/tag/v0.2.1), not the automatically generated source archive. In Quetta, import the ZIP as a local extension and reload open pages. For a browser that requires an unpacked extension, extract it into an empty folder, open `chrome://extensions`, turn on
Developer mode, choose **Load unpacked** and select the folder that contains
`manifest.json`. Some mobile browsers accept the ZIP itself. From source, run
`npm ci && npm run build` and select `dist/chromium`.

- **Moving from the ZIP to the store:** remove the copy installed by hand first. The browser
  treats the two as separate extensions, and both would run. The setting starts as on again.
- **Update by hand:** replace the contents of the folder and press reload on the extension's card,
  or remove the extension and install the new ZIP. Then reload open pages; until then they
  keep the old script.
- **From the 0.1.0 test builds:** that version ran on `www.youtube.com` only. This one runs on all HTTPS
  sites, so install it only if you agree to that.
- **Go back:** install the older ZIP in the same way and reload open pages. Removing the
  extension also removes the setting, which then starts as on.

## Troubleshooting

Normal use writes nothing. Failures are written to the local console only, with an `[FVAO]`
prefix, a fixed description and the kind of error. Error messages are left out because they
can contain page content. `session` counts the times fullscreen started on that page.

| Entry | Meaning |
| --- | --- |
| `lock rejected`, `lock threw` | The browser refused the orientation; `cause` tells how |
| `lock unavailable`, `unlock unavailable` | The browser lacks the API |
| `unlock failed` | The release failed; the next exit tries again |
| `evaluation failed` | The page could not be read; `stage` is measurement, selection or decision |
| `setting read failed`, `setting write failed` | Extension storage failed |
| `toolbar update failed` | The icon or badge could not be drawn; `step` tells which |
| `toolbar sync failed`, `install failed`, `toggle failed` | An unexpected error in the worker |
| `content startup failed`, `worker startup failed` | The script could not start |

Page entries appear in the page's console, and setting and toolbar entries in the worker's
console, opened from `chrome://extensions`.

## Verified and not verified

- **Automated tests** inspect the files and run the code against stubs. They do not show how
  a browser behaves.
- **Desktop Chrome 159, headless, local pages:** this build was loaded as an extension. It
  ran on an HTTPS page with a test certificate, in the top frame only, and not on an HTTP
  page. Real fullscreen changes with a video, a container, several videos, no video, a square
  video, iframes and a shadow tree led to the expected requests. The orientation API was
  replaced to record them, because desktop Chrome refuses the lock.
- **Desktop Chrome 159, version 0.2.1:** the description and tooltip were
  right in Japanese, in English, and in English when set to French. The headless checks above
  gave the same results. Rotation on a device has not been tried with this version; its
  scripts and icons are identical to those of 0.2.0.
- **Quetta for Android on one device, earlier 0.1.0 builds, `www.youtube.com` only:**
  landscape videos and a live stream turned the screen, a portrait video stayed upright,
  leaving fullscreen returned to portrait, and off worked, also during fullscreen.
- **Quetta for Android, version 0.2.0 of this extension:** on one device, landscape and portrait videos on YouTube, a video on another HTTPS site and fullscreen without video behaved as expected. In this installation Quetta displayed no all-sites warning. The extension still runs on eligible HTTPS pages.
- The toolbar was unavailable during this fullscreen trial, so the mid-session toggle was tested with browser stubs only for 0.2.0. Other devices and browser versions remain unverified.

## Licence and support

[MIT](LICENSE). Support is provided on a best-effort basis through [GitHub Issues](https://github.com/knocker-g/FullscreenVideoAutoOrientation/issues).
Include the extension, browser and OS versions, the type of video, steps to reproduce, and the expected and actual results. Remove private details from screenshots and logs. Do not post credentials, cookies or private links. There is no guaranteed response time or minimum supported browser version.
