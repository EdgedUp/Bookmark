# PCB 3D Performance Budget & CI Gate

`scripts/bench-pcb3d.mjs` measures the large-board fixture
(`pcb-3d-studio/public/samples/testcase10-RevC-Full.xml`, median of 3 runs):
Node parse/DRC/connectivity wall time and sampled heap, headless-Chrome
time-to-first-render, sampled heap, and orbit long tasks, plus bundle bytes
from `scripts/check-pcb3d-assets.mjs`.

## Gating model

Timing numbers are only meaningful on the same machine, so there are two
references and they gate differently:

- **Committed baseline** (`bench-baseline.json`): timing metrics gate only
  when the machine fingerprint (platform / arch / CPU model + count / Node
  major, plus Chrome version for browser metrics) exactly matches the
  fingerprint recorded in the baseline. On mismatch or unknown (e.g. a legacy
  schema-1 baseline with no fingerprint) timing rows report
  `SKIPPED_MACHINE_MISMATCH` and do not fail the run. **Bundle bytes always
  gate**, on any machine.
- **Same-runner compare** (`--compare-to=<results.json>`): base results
  generated on the same runner (the PR workflow below). Fixture path +
  sha256 + xmlBytes and the machine fingerprint must match, otherwise the
  run fails explicitly. `--allow-cross-machine` overrides the fingerprint
  requirement and is never appropriate in CI.

Other rules, in both modes:

- Timing ceiling is the reference's `maxRegressionPct` (20% in the committed
  baseline), with per-metric minimum-delta floors so noise on small metrics
  does not fail.
- **Byte-growth policy:** entry JS or eager JS growing **>5%** vs the
  reference fails and requires a deliberate baseline update (see below),
  even when still under the absolute caps. Absolute caps (entry ≤ 768 KiB,
  eager ≤ 3.0 MB, single non-whitelisted JS/WASM ≤ 800 KB, unknown
  `*.worker-*.js` chunks, asset count/total/JS+CSS) always apply via
  `npm run assets:check` / the bench bundle check. `assets:check` prints
  entry/eager headroom and warns when entry headroom drops below 5%.
- A missing gated metric (current or reference) is an explicit `FAIL`, never
  a silent skip. The one exception: browser metrics under `--skip-browser`
  report `SKIPPED_PARTIAL` and the summary marks the run a **partial gate**.
- Fixture identity (path, sha256, xmlBytes) is validated against the
  baseline/compare file before measuring; a changed fixture fails the gate
  until the baseline is deliberately re-recorded.
- Metric definitions (TTFR predicate, sampled-not-peak heap, orbit-window
  long tasks) are recorded in every results/baseline file under
  `definitions`. TTFR ends when the board filename is visible, the
  "Converting IPC-2581" and "Loading component models" overlays are gone, a
  board-viewer.loaded is true with a sized shadow-DOM canvas, and a double `requestAnimationFrame` has painted.

## Local usage

Prerequisites: `cd pcb-3d-studio && npm ci` (esbuild), a built viewer
(`npm run build:pcb3d`, or pass `--build`), and Chrome/Chromium for browser
metrics. Chrome is located via `CHROME_BIN`, then `google-chrome` /
`google-chrome-stable` / `chromium` on `PATH`; if none is found the bench
fails with an explicit error (install Chrome or set `CHROME_BIN`), it does
not silently skip the browser. Use `--skip-browser` only for a partial
Node + bundle check.

```bash
# Gate vs committed baseline (timing only gates on the recording machine;
# bundle bytes gate everywhere). Writes bench-results/latest.json.
npm run bench:pcb3d:gate

# Rebuild the viewer first, longer per-phase timeout (default 300000 ms;
# covers build, each Node driver run, and each browser sample).
node scripts/bench-pcb3d.mjs --build --timeout-ms=600000

# Partial gate without Chrome.
node scripts/bench-pcb3d.mjs --skip-browser

# Same-runner comparison against base results generated on this machine.
node scripts/bench-pcb3d.mjs --results-only --results-file=/tmp/base-results.json   # in base checkout
node scripts/bench-pcb3d.mjs --compare-to=/tmp/base-results.json                    # in PR checkout
```

`--results-only` writes results with no comparison (bundle violations are
reported but do not fail); it exists for generating the base side of a
same-runner comparison. `--baseline-file=` / `--results-file=` relocate the
baseline/results paths. Unknown arguments fail.

## Updating the committed baseline

```bash
node scripts/bench-pcb3d.mjs --build --write-baseline
```

- Run it on the reference machine whose fingerprint should gate future local
  runs, with the full browser benchmark (`--skip-browser` is refused: no
  partial baselines).
- A baseline write **never self-compares and never reports a pass**: it
  prints `BASELINE_WRITTEN` and exits 0 only if the measurement succeeded
  and there are no bundle-budget violations (violations print
  `BASELINE_NOT_WRITTEN` and exit 1, writing nothing).
- Update the baseline only deliberately: a real perf change, a fixture
  change, or entry/eager growth >5% that has been audited. Review the
  `bench-baseline.json` diff (metrics, fingerprint, fixture sha256) in the
  PR and say why in the PR description. Never re-record to silence an
  unexplained regression.
- The written baseline is schemaVersion 2: machine fingerprint, fixture
  sha256/xmlBytes, Chrome version, metric definitions, `maxRegressionPct`
  (preserved from the previous baseline).

## PR workflow (apply to `.github/workflows/ci.yml`)

Replace the existing `perf-budget` job with the job below. It checks out the
PR, adds the base commit as a worktree **on the same runner**, builds and
benches base (`--results-only --results-file=...`), then builds and benches
the PR against those base results (`--compare-to=...`), so timing and byte
growth gate against same-machine numbers instead of the committed baseline.

Notes on the snippet:

- The bench harness (`scripts/bench-pcb3d.mjs` +
  `scripts/check-pcb3d-assets.mjs`) is copied from the PR into the base
  worktree before measuring base, so both sides are measured with the same
  harness even when the PR itself changes the harness (and the first PR
  introducing new flags still works). The code under test in the base
  worktree is untouched base code; only the measurement scripts are synced.
- Base is built with the studio build directly (not `build:pcb3d`), so a
  bundle-budget violation that already exists on base cannot block base
  measurement; absolute caps gate on the PR side via `assets:check` and the
  bench bundle check.
- Chrome is installed once via `browser-actions/setup-chrome` and pinned for
  both sides through `CHROME_BIN`, so the fingerprint Chrome version matches
  by construction. (`ubuntu-latest` usually ships Chrome, but do not rely on
  its version or presence.)
- `timeout-minutes: 30` bounds the whole job; `--timeout-ms=300000` bounds
  each bench phase (build, Node driver run, browser sample). A hung page or
  driver fails the step instead of eating the job timeout.
- If the PR changes the fixture file, `--compare-to` fails on fixture
  sha256 by design; such a PR must also re-record `bench-baseline.json`
  deliberately and note it.

```yaml
  perf-budget:
    if: github.event_name == 'pull_request'
    runs-on: ubuntu-latest
    timeout-minutes: 30
    steps:
      - uses: actions/checkout@v4
        with:
          fetch-depth: 0
      - uses: actions/setup-node@v4
        with:
          node-version: 22
          cache: 'npm'
          cache-dependency-path: pcb-3d-studio/package-lock.json
      - name: Install Chrome (pinned for base and PR benches)
        id: setup-chrome
        uses: browser-actions/setup-chrome@v1
      - name: Check out base commit as a worktree on this runner
        run: git worktree add ../pcb3d-base ${{ github.event.pull_request.base.sha }}
      - name: Sync bench harness from PR into base worktree
        run: |
          cp scripts/bench-pcb3d.mjs scripts/check-pcb3d-assets.mjs ../pcb3d-base/scripts/
      - name: Install base dependencies and build base viewer
        run: |
          (cd ../pcb3d-base/pcb-3d-studio && npm ci)
          (cd ../pcb3d-base && npm --prefix pcb-3d-studio run build)
      - name: Bench base (results only, same runner)
        env:
          CHROME_BIN: ${{ steps.setup-chrome.outputs.chrome-path }}
        run: >
          cd ../pcb3d-base && node scripts/bench-pcb3d.mjs --results-only
          --results-file=${{ runner.temp }}/pcb3d-base-results.json
          --timeout-ms=300000
      - name: Install PR dependencies
        run: cd pcb-3d-studio && npm ci
      - name: Verify PCB 3D bundle-size budgets and whitelists
        run: npm run assets:check
      - name: Bench PR vs same-runner base results
        env:
          CHROME_BIN: ${{ steps.setup-chrome.outputs.chrome-path }}
        run: >
          node scripts/bench-pcb3d.mjs --build
          --compare-to=${{ runner.temp }}/pcb3d-base-results.json
          --results-file=${{ runner.temp }}/pcb3d-pr-results.json
          --timeout-ms=300000
      - name: Upload benchmark JSON artifacts
        if: always()
        uses: actions/upload-artifact@v4
        with:
          name: pcb3d-bench-results
          path: |
            ${{ runner.temp }}/pcb3d-base-results.json
            ${{ runner.temp }}/pcb3d-pr-results.json
          if-no-files-found: ignore
```

### Push to main

The `perf-budget` job stays PR-only: on push to `main` there is no base to
compare against on the same runner, and gating timing against the committed
baseline on a GitHub-hosted runner would be cross-machine noise (the bench
reports `SKIPPED_MACHINE_MISMATCH` there by design). Bundle absolute caps
still gate on push through `npm run assets:check` in the `test` job. Do not
add `--allow-cross-machine` to make push timing "gate"; if a main-branch
timing signal is wanted later, bench main and the previous main commit on
the same runner with the same `--compare-to` pattern.
