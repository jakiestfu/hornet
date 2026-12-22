# Image performance

## Results

Chromium 156.0.8078.4 on the same host, three runs per case. Each build generated 407 textured shards per ten strikes. Times are in milliseconds. Frame p95 is the interval that 95% of animation callbacks met or beat.

| Page         | CPU       | Median hit, 71075c6 | Median hit, cached | Frame p95, 71075c6 | Frame p95, cached |
| ------------ | --------- | ------------------: | -----------------: | -----------------: | ----------------: |
| Photo        | Normal    |                 7.7 |                4.5 |               17.6 |              17.5 |
| 600 comments | Normal    |                29.9 |                3.9 |               37.1 |              17.6 |
| Photo        | 4× slower |                46.9 |               19.7 |               22.2 |              19.7 |
| 600 comments | 4× slower |               176.9 |               21.5 |              223.5 |              36.7 |

On the throttled thread, ten strikes previously triggered 20 full terrain measurements and 751 browser layouts. Updating the damaged perimeter in place and batching shard creation brought that to zero full measurements and 167 layouts. The percentage of frame intervals above 33.34 ms fell from 39.38% to 5.67%.

Before adding the toggle, we tested temporary copies of both builds with shard generation disabled. On the throttled thread, the old build still took 148.8 ms per median strike without debris. The cached build without debris measured 16.2 ms per strike and 19.5 ms for frame p95.

With **Performance mode** enabled in v0.7.0, Hornet also skips calculating the outline of the detached pieces. Across three runs on the throttled thread, all 30 strikes damaged the photo and generated zero shards. Median strike time was 10.7 ms and frame p95 was 18.7 ms.

## Repeat the benchmark

Run `npm run bench:images` with Playwright Chromium installed. For a quick check on the heavy page, use `CPU=4 POSTS=600 RUNS=1 npm run bench:images`. To compare builds, save a copy of the unminified `dist/hornet.js` and pass its path to `node scripts/benchmark-images.mjs`. Run one benchmark at a time.

To test the saved **Performance mode** setting in v0.7.0 or later, run `PERFORMANCE_MODE=1 CPU=4 POSTS=600 npm run bench:images`. The benchmark checks that all ten swings damage the photo and no debris appears.

The benchmark loads the bookmarklet in headless Chromium at 1280 × 720. It uses a 900 × 480 photo on its own and above 600 comments with avatars, links and separators. Each run moves Hornet along a platform and triggers ten horizontal attacks through the controller, with audio and shake off. Each impact uses a fixed random seed. The clock includes the last shards settling, and excludes page startup.

- `hitMedian` and `hitP95` measure the synchronous strike handler in milliseconds across three runs.
- `frameP95` and `frameP99` measure intervals between animation callbacks in milliseconds, including physics and rendering delays. `over33pct` is the percentage over 33.34 ms. `over50` is the mean number over 50 ms per run.
- `refreshes`, `refreshMs`, `layouts` and `taskMs` report median per-run totals for full terrain rebuilds, time spent rebuilding, Chromium layouts and main-thread task time. `chips` and `peak` count total and simultaneous image fragments.

The 4× setting slows the browser CPU. It cannot reproduce a particular laptop's GPU, RAM limits or background tabs. Compare runs on the same machine and browser.
