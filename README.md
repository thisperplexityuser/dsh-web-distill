# dsh-web-distill

Fallback page reader for DeepSeek Harness (DSH). It uses a local Moli headless browser over CDP and returns clean Markdown for the model.

`web_search` and `web_fetch` stay unchanged. In the current profile they remain on AnySearch. This plugin only adds one extra model-facing tool, `browser_read`, for pages that need a fallback when `web_fetch` fails, is blocked, or needs JavaScript/cookies.

## What it does

- Connects to Moli's CDP endpoint with `playwright-core` (no bundled browser download).
- Optional automatic Moli start when the endpoint is closed: `moli serve --host <host> --port <port> --profile-dir <profile>`.
- Opens a page in a fresh tab, lets JavaScript run for the configured settle time, and reads the rendered HTML.
- Removes scripts, styles, images, video, audio and other media before conversion.
- Extracts the main article with Mozilla Readability (optional), then converts to Markdown with Turndown and GFM support.
- Caps output length and marks truncated results.
- Reports HTTP status and warns when the page looks like a bot/Cloudflare challenge or an HTTP error document. `browser_read` is not a Cloudflare bypass.

## Requirements

- Node.js 22.19+ or 24+ (DSH already provides this).
- A local Moli build with `moli.exe` and the `serve` command, version 1.1.32 or newer is recommended.
- A Moli profile folder if you want cookies and sessions to persist.

## Install

Add this repository from DSH Plugin Manager with **Plugins -> Add plugin**:

`https://github.com/thisperplexityuser/dsh-web-distill`

The bundle row is `web-distill`; the package name is `dsh-web-distill`.

After enabling the bundle, open **Plugins -> Web distill** for its graphical settings page.

## Settings page

The page is registered on the bundle detail page through the `plugins.bundle.config` slot. It edits a JSON file outside the plugin package:

- Windows default: `D:\DSH\moli\settings.json`
- Override with `DSH_MOLI_SETTINGS` (full file path) or `DSH_MOLI_DIR` (folder).

Fields:

- **CDP endpoint** — default `http://127.0.0.1:9222`.
- **Moli executable** — full path to `moli.exe`, used when auto-start is enabled.
- **Moli profile folder** — cookies and session state; default in this setup is `D:\DSH\moli\profile`.
- **Cookie jar file** — optional Netscape cookie file passed as `moli serve --cookie` when auto-start launches Moli. Use selected-site cookies only; restart Moli for a cookie change to take effect on an already running process.
- **Auto-start Moli when CDP is closed** — starts `moli serve` with the endpoint and profile above. The process is detached and stays running.
- **Extract main content only** — Readability first; falls back to the page body when it finds too little text.
- **Remove media placeholders** — drops image/video links as well as the elements.
- **Timeout**, **wait after load**, **max Markdown chars** — bounded numeric fields.

Buttons:

- **Save settings** stores the file and applies to the next `browser_read` call.
- **Test CDP** checks `/json/version`; if auto-start is on it will start Moli and report the browser version.

## Cookie injection

Moli keeps cookies in its profile folder. Two supported approaches:

1. **Import from a Chromium profile** (Moli `import`, beta):

   ```text
   moli import --profile-dir D:\DSH\moli\profile --chrome-profile-dir "C:\Users\thisuser\AppData\Local\Vivaldi\User Data\Default" --includes cookies
   ```

   Close the source browser first if its cookie database is locked. This imports all cookies from that profile; prefer the selected-site cookie jar below when you only need a few sites.

2. **Cookie jar** (Netscape format) for selected sites:

   Export only the cookies you need, save them as `D:\DSH\moli\cookies.txt`, and either set the **Cookie jar file** field in the settings page (applies when auto-start launches a fresh Moli process) or run:

   ```text
   moli serve --cookie D:\DSH\moli\cookies.txt --cookie-jar D:\DSH\moli\cookies.txt --profile-dir D:\DSH\moli\profile
   ```

   Or import the jar permanently with `moli import --profile-dir D:\DSH\moli\profile --cookie-jar D:\DSH\moli\cookies.txt --includes cookies`.

   Cloudflare clearance cookies may be tied to the source browser's IP, user agent and fingerprint, so a copied cookie can still be challenged by Moli. Cookies mainly help real login walls and pages that trust an existing session.

Cookies are credentials; never paste them into chat.

## Tool usage

The model calls `browser_read` with one argument:

```json
{ "url": "https://example.com/article" }
```

The canonical result is JSON with `url`, `finalUrl`, `title`, `status`, `challenge`, `warning`, `markdown`, `truncated`, `charCount`, and `durationMs`. The rendered model text shows the HTTP status, any challenge/error warning, and a notice that page content is untrusted external data.

## Development

```sh
npm install
npm test
npm run check
```

Tests cover Markdown conversion and media stripping, settings persistence and validation, the settings/test API routes, tool registration, client registration, and a live Moli CDP read with media-request checks.

## Notes

- `playwright-core` connects to an existing Moli browser; it does not download Chromium. It is loaded lazily only inside `readPage`, so the CDP test does not depend on Playwright module loading.
- The plugin never changes `web_search` or `web_fetch` providers.
- Moli's default resource policy skips images, video, audio, fonts and media. The test fixture confirms no image or video request reaches the page server.
- Direct `moli import` from Vivaldi is a beta Moli feature; verify cookie import against the sites you need before relying on it.
