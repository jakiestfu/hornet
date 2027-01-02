# Bookmarklet API

Every release must serve a standalone, classic script at [https://jakiestfu.github.io/hornet/dist/hornet.js](https://jakiestfu.github.io/hornet/dist/hornet.js). People keep the loader they saved in their browser. Updating the installer cannot update those bookmarks.

- Keep the URL and filename stable. If the implementation moves, leave a compatible entry point here. A versioned file or module alone would break existing bookmarks.
- A script with `data-hornet-bookmark` must register `hornet-character` and mount one `<hornet-character data-hornet-bookmark>` on the page. Leave an existing embed alone.
- The saved loader removes its script after loading. Clicking again removes the marked element, which must stop the game and restore the page. A third click must work without reloading.
- The same script supports `data-hornet="main"` for embeds. Without either attribute it registers the element without mounting it.

## Custom controls

[The loader](../src/bookmarklet.ts) can set `data-hornet-controls` on the script. The `v1.` prefix
identifies a base64-encoded JSON object keyed by action, with `codes` and `buttons` arrays.
Keep support for these saved links when changing the bindings schema. No controls go in the script URL.

A valid snapshot overrides the host site's bindings for that instance. Launching it leaves stored
preferences untouched. Missing or invalid snapshots fall back to local controls. **Save** writes
the controls on the current site and offers a new bookmarklet. Existing bookmarks cannot update
themselves. Only save bookmarklets from sites you trust.

## Release check

Run `npm run build:site` then `npm run test:bookmarklet` with Playwright Chromium installed. GitHub Pages runs this check before uploading the site. It exercises the [original saved loader](../tests/browser/bookmarklet.spec.mjs), the [current installer](../site/scripts/home.ts) and a personalized bookmark on other origins. Keep the original fixture independent of the installer.

After deployment, run `HORNET_LIVE=1 npm run test:bookmarklet` from the deployed revision to check the public URL and version.
