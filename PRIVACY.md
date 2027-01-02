**English** · [日本語](PRIVACY.ja.md) · [Back to the guide](README.md)

# FVAO privacy policy

Fullscreen Video Auto Orientation (FVAO) for Chromium 0.2.0, 0.2.1 and 1.0.0 · Effective December 25, 2026

FVAO controls screen orientation for fullscreen video. **It processes information on your device and sends no data off the device.**

## Site access

To respond to the player’s fullscreen button across sites, the extension loads a script in the top frame of every HTTPS page where the browser allows extensions (`https://*/*`). This includes pages without videos. It does not inject scripts into HTTP pages, local files or iframes.

## What the extension handles

| Information | Purpose and retention |
| --- | --- |
| Fullscreen entry and exit, positions and sizes of the fullscreen element and videos, intrinsic video dimensions, playback state, screen and viewport dimensions | Used in memory to select a video, decide the orientation and release the lock. Never saved to persistent storage. |
| On/off preference | One boolean in local extension storage. Each change replaces the previous value. Removing the extension clears it. |
| Error category, processing stage and other diagnostic details such as the fullscreen entry count for the page | Shown only on failure in the browser’s local console. The extension saves no log files. |

FVAO does not collect page URLs, titles, browsing history, video frames, audio, chat messages, form entries, cookies or credentials. Use is limited to the single purpose above. There is no advertising, analytics, tracking, sharing with third parties or sale of data.

## Your controls

Switching FVAO off stops orientation control. The script still loads. To prevent loading, disable or remove the extension in the browser, or restrict its site access where supported. Reload open pages after changing browser permissions or removing the extension.

## Contact

[GitHub Issues](https://github.com/knocker-g/FullscreenVideoAutoOrientation/issues) is public. Information you choose to post there is subject to [GitHub’s privacy statement](https://docs.github.com/en/site-policy/privacy-policies/github-general-privacy-statement). Please keep private information out of reports. We will post any changes to this policy on this page and update the date.
