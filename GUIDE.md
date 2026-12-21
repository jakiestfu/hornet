# hornet.ts guide

[Play](https://jakiestfu.github.io/hornet/) · [Bookmarklet](#bookmarklet) · [Embed](#embed) · [Browser extension](#browser-extension) · [Controls](#controls) · [Development](#development)

## Play

Hornet floats onto the center platform when the page loads. Open **Controls** in the header to see the bindings. Try cutting through the title or breaking the illustration. Move with **A** and **D**, jump with **Space**, slash with **J**, dash with **K**, and use **E** for Clawline. Click Hornet for settings. Press **R** or click **Reset** to repair the page and replay her entrance. The controls, bookmarklet and embed dialogs pause the action.

Try dropping through the center platform with **Down + Space**. Once you land, hold **Down + E** until Hornet brightens, then release **E** to catch the underside with Silk Soar. Move into a clear lane to reach the top of the page. On a touch screen, open **Controls** and choose **Show touch controls**. The **Silk** button serves as **E**.

## Bookmarklet

1. Open the [installation section](https://jakiestfu.github.io/hornet/#install) in a desktop browser and show your bookmarks bar.
2. Drag the red **hornet.ts** button onto the bar. Alternatively, use **Copy code**, create a bookmark and paste the code into its URL field.
3. Visit a regular webpage and click the bookmark. Click it again to remove Hornet and restore the content. Reloading the tab also clears the toy.

The [bookmarklet](demo/home.ts) loads the [standalone script](https://jakiestfu.github.io/hornet/dist/hornet.js) from GitHub Pages. It runs in the current tab and makes temporary changes to the page. Use it on ordinary articles and avoid sensitive pages or unsaved work. It targets the first article or main region, falling back to the body. Very large pages, editable regions and app interfaces can limit what breaks. Browser settings and site policies can block bookmarklets. The [browser extension](#browser-extension) is another option.

## Encyclopedia demo

In the [encyclopedia](article.html), let Hornet float to the bottom. To soar all the way back up, move into a clear margin first. Try bouncing off a heading, slashing its letters or chipping away at the moth image. Press **R** or **Restore page** to repair the article.

[Buy Silksong on Steam](https://store.steampowered.com/app/1030300/Hollow_Knight_Silksong/) or [visit Team Cherry](https://www.teamcherry.com.au/). All Silksong material © Team Cherry. This is an unofficial fan project with no affiliation or endorsement.

## Embed

Host the [standalone build](https://jakiestfu.github.io/hornet/dist/hornet.js) alongside your page, or run `pnpm run build` and copy `dist/hornet.js`. This single tag adds Hornet and enables breakable text, images and borders within the first matching element.

```html
<script defer src="/hornet.js" data-hornet="main"></script>
```

Use an empty `data-hornet` attribute for the character alone. The script contains the sprites and audio. The settings dialog lives inside a shadow root. Click Hornet to pause and open it. Press Escape, click outside or click the close button to resume. To repair automatically attached content, call `document.querySelector('hornet-character').restore()`. Removing the character releases audio, detaches input listeners and repairs that content.

### Browser extension

Run `pnpm run build` to generate both local packages. Click the toolbar icon once to add Hornet to the current tab. Click it again to remove her and repair the article. A page with its own `hornet-character` keeps its existing instance. The extension enables page damage on the first matching `article`, `main` or `[role=main]` element. Elsewhere, Hornet can still traverse the page. The adapter is designed for static articles. Pages that redraw their own content may replace the adapter’s changes.

- In **Chrome and Edge**, open `chrome://extensions` or `edge://extensions`, enable Developer mode, choose **Load unpacked** and select `dist/extension/chromium`. See [Chrome’s unpacked extension instructions](https://developer.chrome.com/docs/extensions/get-started/tutorial/hello-world#load-unpacked).
- In **Firefox**, open `about:debugging#/runtime/this-firefox`, choose **Load Temporary Add-on** and select `dist/hornet-firefox.zip`. This [temporary install](https://extensionworkshop.com/documentation/develop/temporary-installation-in-firefox/) lasts until restart.

The extension uses [activeTab](https://developer.chrome.com/docs/extensions/develop/concepts/activeTab) and scripting on demand. It bundles the character and sounds locally and sends no page data to a server. Browser-internal and other protected pages may disallow injection. The packages are unsigned local builds.

### Dialog appearance

Click Hornet to open settings. The dialog uses six levels of backdrop blur and switches text color based on the page background. To change the tint, set `--hornet-dialog-tint` on `hornet-character`. Use `transparent` for blur alone. Reduced transparency and forced colors use a solid surface.

### Explicit custom element

For programmatic control, place the element yourself. Add `playground="main"` for automatic article interaction, or attach the adapter manually as described below.

```html
<hornet-character></hornet-character>
<script defer src="/hornet.js"></script>
```

Hornet floats down the document and can climb either edge. On a scrolling page the uninterrupted entrance passes through one-way platforms to reach the document floor. Movement input ends that entrance early. Click her to change size, gamepad support, sound or the tools she wears. The rest of the overlay passes clicks through. On pages that use arrow keys or Space for navigation, remove the element or set its `paused` property to release the movement keys. The embed skips editable fields and buttons.

Mark existing HTML elements to add collision surfaces.

```html
<h2 data-silk-platform>Land on this heading</h2>
<header data-silk-ceiling>Silk Soar stops at the underside of this header</header>
<footer data-silk-floor>Walk along the top of this footer</footer>
```

Call `element.refresh()` after adding, removing, or repositioning these elements. Surfaces use document coordinates and are measured even when offscreen. The overlay draws just the visible area. The document scrolls to follow Hornet during play, including falls, climbs and Silk Soar. You can scroll freely while she stands still. The component observes layout size changes. Use normal document flow for platforms and ceilings. Fixed and sticky elements move independently of the world.

### Impact feedback

Click Hornet and set **Screen shake** to On, Reduced (20%), or Off. It starts off when the browser requests reduced motion. A hit shakes Hornet and scenery marked with `data-silk-camera`. Add this attribute to a single outer layer per moving region, leaving the character element and controls outside. The camera moves visually without scrolling the document or changing the physics. A prolonged fall at terminal speed triggers a rumble and a stronger landing shake.

For a custom target, confirm contact during the synchronous `silk-strike` event with `event.detail.impact('letter', count)` for newly hit letters (default 1), `event.detail.impact('break')` for destructibles or `event.detail.impact('tink')` for solid terrain. For pogo targets, pass the target’s viewport rectangle to `event.detail.contact(rect)`. Call `event.detail.bounce(point)` only when that returns a point. This checks the complete path of the needle between physics steps, including crossings of thin lines. Count each glyph once per swing, even if the strike overlaps it for several ticks. A single letter plays a tink. A second letter adds a quiet coral smash. Each additional letter raises its gain by an equal step, up to eight letters. Up to three tinks ring 25 ms apart. Borders, walls, images and solid targets use the maximum coral gain of 0.56 with no metallic layer of their own. A swing crossing text and a border shares one coral sound. A miss has no impact cue. See [source notes](SOURCES.md#impact-and-camera-audit) for the differences from the game.

### Destructible articles

The optional [page adapter](src/playground.ts) works on a static HTML subtree after layout. It turns top and bottom borders on common article blocks into breakable platforms. It wraps words and splits only the words a strike reaches into individual characters. Climb either side of an inline image or catch a corner with Clawline. From the top, press **Down + Jump** to land on the bottom edge. Repeat to drop through it. Chipping away an edge removes its support. CSS background images with a URL can also break, but you can pass through them. Each hit chips away an irregular patch of the image. Fragments spin and bounce off ledges and the floor. Holes no longer take damage or support a pogo. The original node stays in place to preserve layout and is revealed on restore. The adapter also looks for large changes in solid background color, including a footer outside the main article. It samples the middle of each edge on blocks at least half a viewport wide and 48 CSS pixels tall. An RGB distance of 80 or more creates a platform. This heuristic skips gradients and fixed or sticky layers. Use `data-silk-platform` for precise placement.

If artwork fades past its container, mark the container with `data-silk-hitbox` to limit strikes to its bounds. Use `data-silk-protect` on images that should stay intact. Add `data-silk-protect` to exclude any subtree. Forms and editable regions are skipped.

```js
await customElements.whenDefined('hornet-character')
const hornet = document.querySelector('hornet-character')
const page = hornet.playground(document.querySelector('article'))
// Call page.restore() to undo damage or page.dispose() to remove the adapter.
```

Use it on content you control. The adapter assumes static markup and simple horizontal borders. CSS that targets all spans or clips overflowing borders can change the result. Call `dispose()` before replacing the subtree. A page that changes its layout without resizing may need `hornet.refresh()`.

### Controls

| Action                         | Keyboard                                      | Standard gamepad                                  |
| ------------------------------ | --------------------------------------------- | ------------------------------------------------- |
| Run                            | A D or arrows                                 | Left stick or D-pad                               |
| Walk                           | Hold Shift while moving                       |                                                   |
| Jump / double jump / wall jump | Space                                         | A                                                 |
| Glide after double jump        | Press Space again and hold                    | Press A / Cross again and hold                    |
| Glide before double jump       | Down + a fresh Space hold in air, no steering | Down + a fresh A / Cross hold in air, no steering |
| Drop through a ledge           | Down + Space                                  | Down + A                                          |
| Dash / sprint                  | Tap / hold K while moving                     | RT / R2                                           |
| Wall scramble                  | Toward wall + K                               | Toward wall + RT / R2                             |
| Climb / let go                 | W / S or Up / Down                            | Up / Down                                         |
| Needle slash                   | J, optionally aim up or down                  | X / Square                                        |
| Pogo                           | Down + J while airborne                       | Down + X / Square in air                          |
| Clawline                       | E                                             | LT or LB / L2 or L1                               |
| Silk Soar                      | Hold Down + E, then release E                 | Hold Down + LT or LB, then release LT or LB                        |
| Fast Bind on ground or in air  | B                                             | B / Circle                                        |
| Taunt on ground                | T                                             | Click right stick (R3)                            |
| Settings                       | Click Hornet                                  | Menu / Start                                      |
| Demo restart                   | R                                             |                                                   |

**Silkspeed Anklets** start enabled under **Settings → Tools**. Hold **K** or **RT / R2** while moving to sprint after the dash. Jump during a sprint to carry momentum into the rise. The anklets increase grounded sprint speed by 34% with faster animation and silk footsteps. Ordinary running, the dash itself and air speed are unchanged. Set the element’s `silkspeedAnklets` property to `false` to disable the tool. Practice gives unlimited Silk. If the host supplies `vitals`, the anklets spend one Silk every six sprinting seconds, retain partial progress across pauses shorter than four seconds and stop boosting at zero Silk. See [movement sources](SOURCES.md#silkspeed-anklets).

Tap **B** mid-jump to try Fast Bind. Hornet keeps a little momentum, slows while wrapped in silk, then drops after the burst. The demo allows unlimited practice. To enable healing in an embed, supply live counters on the controller.

```js
const hero = document.querySelector('hornet-character').player
hero.vitals = { masks: 2, maxMasks: 5, silk: 9 }
```

With counters attached, the move requires 9 silk. The charge spends the silk immediately. The `bindBurst` action restores up to 3 masks. Removing the supporting platform before the burst cancels the charge. The host owns damage and refills. See [Fast Bind verification](SOURCES.md#fast-bind) for timing and audio details.

Hold toward an exposed ledge while airborne to catch the lip and vault onto it. Jump during the pull to cancel into a normal jump. Clawline can catch a corner in front of Hornet close to needle height. On the ground, hold Down and the ability button for about a second. Release the ability button when Hornet brightens to throw the needle. Releasing early cancels the charge. Silk Soar catches the closest overhead platform or marked ceiling directly above Hornet. A clear path takes her to the top of the document. The charge and throw sounds stop on contact so the needle impact rings out. Hornet waits for the needle to hit before moving and pauses briefly at the top. For white backgrounds the encyclopedia sets `--silk-thread-filter: brightness(0.26)` on the character to make the supplied silk visible.

Tap dash in midair to roll. For repeated jumps on the same wall, hold toward it. Steering back unlocks control after 100 ms. With neutral input the kick travels farther. Hunter strikes alternate, and a follow-up press shortly before cooldown ends must stay held until it can fire.

Running into an edge starts one short scramble. Push into either edge while falling to catch the wall. Hornet briefly sticks, then slides. Press dash into the wall for a short scramble, or hold Up to keep climbing. Press Down without pushing into the wall to drop. Enable **Cling Grip** under **Settings → Tools**, set the element's `clingGrip` property to `true`, or add the boolean `cling-grip` attribute to stop the slide while pressing into the wall. Remove the attribute to disable grip.

Use HTTPS or localhost for gamepads. Press a button so the browser can detect the controller. The game uses the first connected standard-mapped pad. The homepage and settings dialogs show only gamepad bindings while a pad is active and switch back to keyboard bindings when it disconnects. A cross-origin iframe may need gamepad permission. Gamepad support was exercised with a simulated pad in Chromium.

Hunter dives diagonally forward. The first letter, solid platform, intact image fragment or breakable border the needle touches triggers one rebound and restores the double jump and air dash. A miss has a separate recovery. The embed emits `silk-strike` repeatedly during the active part of the attack with viewport coordinates `x` and `y` and document coordinates `pageX` and `pageY` in CSS pixels. The host decides which objects can be hit. Call `event.detail.bounce()` on a downward hit. Listen for `silk-action` to respond once per action. `element.reset()` replays the entrance. `element.input('jump', true)` and `element.input('jump', false)` drive actions from custom controls.

## Sound

The [Hornet sound listing on The Sounds Resource](https://sounds.spriters-resource.com/pc_computer/hollowknightsilksong/asset/484688/) is the reference for the voice and effects pack. This local build includes 88 recordings, including the separately supplied hard landing. Sound starts enabled. If the browser blocks autoplay, a key press or click unlocks audio and can resume it after a tab switch. Moving a stick or pressing a gamepad button retries suspended audio, with longer gaps between attempts while a control stays held. Some browsers require a key press, click or tap before the first sound. A crossed-out speaker follows Hornet at her upper right whenever sound is blocked, muted or set to zero. Click it to enable audio without opening settings. Muting disables automatic retries. The bank decodes clips locally.

Every swing plays a needle sound. The supplied set has only `hornet_sword_4`, so other swings use it until you import their own recordings. The voice cues play independently. The regular jump and dash effects are also absent. Their voice cues can still play. The page uses a single hard-surface footstep bank. The fall timer selects a separate high-fall event. Ordinary landings use `land_moss.wav`. Hard falls and Silk Soar ceiling hits use `land_hard.wav` and the grunt table. The Silk Soar needle has a verified impact clip. The [flight loop](SOURCES.md#silk-soar-playback) ends at the roof with a shake and a hard landing sound.

See the [source directory](docs/references.md) and [sound inventory](docs/sounds.csv) for file locations and missing cues. Edit [the sound map](src/sounds.ts) to change a cue. The map preserves the original filenames for import and generates shorter local names. For example, `hornet land hard new.wav` maps to `assets/audio/land_hard.wav`. Use `soundGroups` for randomized variants and `stepFiles` for optional movement overrides. The importer, packer and audio player all read this map.

The [importer](scripts/import-audio.mjs) accepts a folder tree, ZIP archives or individual WAV, MP3, OGG and M4A files.

```sh
pnpm run audio "$HOME/Downloads/Hornet"
pnpm run build
```

To keep the current mix intact while filling gaps, use `pnpm run audio --missing "<folder or ZIP>"` before rebuilding. See the [missing recordings](SOURCES.md#additional-recordings).

The importer adds selected recordings to [assets/audio](assets/audio), stripping ID3 tags from WAV and MP3 files and removing WAV INFO metadata. Original input files stay untouched. Local and extension builds embed the original recordings and the lossless sprite sheet without transcoding. There is no separate ZIP to copy or request. Building without that folder produces a silent bundle.

Run `npm pack` to rebuild and create a local installable tarball. Only the npm build (`npm run build:npm`) requires FFmpeg with libmp3lame. It encodes WAVs to variable-rate MP3 without ID3 tags, optimizes the sprite sheet with Sharp (WebP quality 94, full alpha), keeps the smaller version of each asset and minifies the script. This leaves the sources and `dist/hornet.js` untouched. The tarball contains `dist/npm/hornet.js`, package metadata and documentation. Run `HORNET_BUNDLE=dist/npm/hornet.js node scripts/check-embed.mjs` after both builds to test the optimized embed. The package is private and nothing is published. A browser entry point can load the component with `import 'hornet.js'`.

[Source notes](SOURCES.md) cover clip verification, cue names, and known differences. The [input and audio tests](tests/assets.test.mjs) check the shipped recordings against playback events and use synthetic input.

## Development

Use Node 24 with npm, pnpm 12 and Python 3. On a fresh checkout, install dependencies once. Each start rebuilds the page and extension packages.

```sh
pnpm install --frozen-lockfile
pnpm start
```

Open the [homepage](http://127.0.0.1:4173/) or [article](http://127.0.0.1:4173/article.html). Press Ctrl+C to stop the server. The build prints the bundled sound count.

The [pnpm settings](pnpm-workspace.yaml) skip Sharp’s source-build hook so the atlas tools use the prebuilt binary even with Homebrew libvips installed. Keep optional dependencies enabled for those binaries.

To reproduce the packed image and run the optional original-atlas comparison, use the four supplied 4096 × 4096 PNGs under the Knight subfolder.

```sh
export HORNET_ATLASES="$HOME/Downloads/DefaultHornetAtlases"
node scripts/pack.mjs "$HORNET_ATLASES"
pnpm run build
pnpm test
```

Run `pnpm run verify:assembly "$HOME"/Downloads/decompiled-silksong-*/Assembly-CSharp` to check the supplied C# files against the pinned tree and verify impact, camera and rebound bindings offline.

Run `pnpm run verify:controller` to compare the TypeScript parameters, air dash distance, attack cadence and selected animation metadata with the pinned GitHub references. The script reads text and JSON in memory. For offline use pass `/path/to/references` with `HeroController.cs`, `HeroSlashBounceConfig.cs`, `crest-actions.json`, `action-timelines.json`, `hero_config.hpp`, `sprint.md` and `game-dump.md` in that directory. See [the audit](SOURCES.md#controller-audit) for the remaining differences.

The [controller](src/controller.ts) runs separately from the [canvas renderer](src/paint.ts). [Clip IDs](src/clips.ts) select the sprites consumed by [the packer](scripts/pack.mjs). After editing clip IDs, repack before rebuilding. The process leaves the original files untouched.

### Repeatable input and browser tests

The [fast-check tests](tests/input-sequences.test.mjs) generate 300 reproducible input sequences in the regular test run. They check wall contact, the floor and ceiling, jump and dash restoration, attack intervals and incompatible actions. Run `pnpm run test:stress` for 50,000 sequences. Set `HORNET_SEED` to try a different seed. The failure message includes a seed and a minimized sequence.

The [Playwright tests](tests/browser/controller.spec.mjs) run the article and test fixture on a temporary server at port 4174. They exercise keyboard input, a simulated standard gamepad, full-document scrolling, offscreen ceilings, pogo contact, air rolls, audio playback and camera shake. On a new machine install the matching headless browser once.

```sh
PLAYWRIGHT_SKIP_BROWSER_GC=1 pnpm exec playwright install chromium --only-shell
pnpm run test:browser
```

Both libraries are development dependencies. The embed uses the same 120 Hz simulation clock for physics, input, and animation transitions.

Run `pnpm run test:embed` with full Playwright Chromium, Firefox and WebKit installed to exercise the one-script embed on an independent page and the unpacked Chromium extension in a temporary profile. The toolbar check uses Chrome’s extension testing protocol to toggle the extension twice.

## Publishing the site

The [Pages workflow](.github/workflows/pages.yml) tests pushes to main and deploys the static files in `dist/site`. To reproduce it locally use Node 24 and FFmpeg with libmp3lame, then run `npm ci` and `npm run build:site`. The site uses the optimized npm bundle. Development and browser extension builds keep the source recordings unchanged. Forks should change the hosted URLs in `demo/home.ts` and `index.html` to their own Pages location.

## License and credits

The original project code is [MIT licensed](LICENSE). The license covers code only. The Hornet character, game artwork and audio belong to Team Cherry. The homepage uses Silksong artwork supplied for this fan project. See [SOURCES.md](SOURCES.md) for the origins and limitations of the animation data, audio and movement references. The project uses [Cinzel](demo/fonts/cinzel-OFL.txt) and [DM Sans](demo/fonts/dm-sans-OFL.txt) under the SIL Open Font License and bundles [fflate](https://github.com/101arrowz/fflate), [polygon-clipping](https://github.com/mfogel/polygon-clipping) and [splaytree](https://github.com/w8r/splay-tree) under MIT.
