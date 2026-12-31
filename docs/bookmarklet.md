# Bookmarklet API

Every release must serve a standalone, classic script at [https://jakiestfu.github.io/hornet/dist/hornet.js](https://jakiestfu.github.io/hornet/dist/hornet.js). People keep the loader they saved in their browser. Updating the installer cannot update those bookmarks.

- Keep the URL and filename stable. If the implementation moves, leave a compatible entry point here. A versioned file or module alone would break existing bookmarks.
- A script with `data-hornet-bookmark` must register `hornet-character` and mount one `<hornet-character data-hornet-bookmark>` on the page. Leave an existing embed alone.
- The saved loader removes its script after loading. Clicking again removes the marked element, which must stop the game and restore the page. A third click must work without reloading.
- The same script supports `data-hornet="main"` for embeds. Without either attribute it registers the element without mounting it.

## Release check

Run `npm run build:site` then `npm run test:bookmarklet` with Playwright Chromium installed. GitHub Pages runs this check before uploading the site. It exercises both the [original saved loader](../tests/browser/bookmarklet.spec.mjs) and the [current installer](../site/scripts/home.ts) on another origin. Keep the original fixture independent of the installer.

After deployment, run `HORNET_LIVE=1 npm run test:bookmarklet` from the deployed revision to check the public URL and version.
