# Chat Archive

A private, offline viewer for exported Telegram chats, with local display-date/time annotations. It never connects to Telegram.

## Install on an iPhone
1. Put the contents of `dist/` on any static **HTTPS** host (Netlify Drop, Cloudflare Pages, GitHub Pages, your own server). Sub-folders work. The host only ever serves the app code.
2. Open the address in Safari, then Share → **Add to Home Screen**.
3. Open **Archive** from the Home Screen once while online and wait for “Ready to use offline”.
4. Import from the installed app, not from Safari: the two have separate storage.

## Get a chat out of Telegram
Telegram Desktop → open the chat → ⋮ → Export chat history → Format: **JSON**. Save `result.json` to iCloud Drive/Files, then tap + in the app. To show photos and videos, use Chat info → Add media files.

## How data is kept
IndexedDB `chat-archive`: `messages` (raw records, insert-only), `annotations` (local dates/times), `chats`, `media`, `settings`.
Edited times always show a pencil, the word “local” and amber text; a date that exists only because of edits says “local date”.
Exports hold `originalExport` and `localAnnotations` separately, plus a SHA-256 of the originals that is checked on re-import.
The production build has a Content-Security-Policy that blocks connections to any other site.

Deleting the Home Screen app deletes its data. Export an archive as a backup.

## Develop
    npm install
    npm run dev
    npm test                       # unit tests
    npm run build && npm run e2e   # browser tests (needs Playwright)

Colours, radii and type sizes are at the top of `src/index.css`. `node scripts/assets.mjs` regenerates the wallpaper and icons.
