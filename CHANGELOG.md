# Changelog

All notable changes to Twitch NG (Next-Gen) are documented in this file.

The format is based on [Keep a Changelog](https://keepachangelog.com/en/1.1.0/), and this project adheres to [Semantic Versioning](https://semver.org/spec/v2.0.0.html).

## [Unreleased]

## [2.0.2] - 2026-12-26

Patch release restoring live-updating DVR VOD (Rewind VOD) for ongoing livestreams with engine **`sttv-speed 1.4.1`**.

### Added
- **Live-Updating VOD (Rewind VOD) Entry Points (`ng-player.js`, `ng-browse.js`, `ng-shell.js`):**
  - `VOD` button directly in the Live player dock right next to Quality.
  - `Time-shift / Rewind` → `Watch live VOD (rewind & speed)` in Live `More options`, plus `Switch to Live stream` in VOD/Clip and `Open full VOD` in Clip.
  - Remote hotkeys in Live mode: `REWIND (412)` and `Green (404)` open the live-updating VOD.
  - Live card context drawer (`Hold OK`) → `Watch as VOD (rewind & speed)`.
  - Channel Hub header button `Rewind VOD` / `VOD эфира` next to `Watch Live`.
  - `LIVE VOD` badge pill in player OSD when watching an in-progress stream archive.
- **Engine `sttv-speed 1.4.1` DVR Controller (`sttv-speed/sttv-speed.js`):**
  - Automatically attaches 1× `hls.js` DVR (`msSpeed = 1`, native passthrough audio) for `index-dvr.m3u8` / negative-`seekable` live archives on webOS 25 Starfish so real duration displays, backwards seek works, and duration keeps growing while paused.
  - Seamless `dvr ↔ v2b` transitions (`1× → 1.5×–2× → 1×`) preserving playback position and falling back to DVR 1× on failure or quality change.
  - `HlsSource.prototype._refreshPl()` refreshes live-updating (`!ended`) audio playlists so catch-up playback doesn't run out of audio.
  - `v2bPrefetch()` skips blocking prefetch on `!pm.ended` DVR streams.
  - Added `tests/app/dvr-unit.mjs`.

### Fixed
- **webOS 25 Negative `seekable` Bug (`build/build-app.mjs`):** Counted patch on `webosCompatBridge.js` ignores negative `seekStartSeconds` (Starfish `INT64_MIN` window) and falls back to `buffered.end`, fixing stuck `00:10` duration and clamped seeks in `getVideoTimelineState()`, `seekMainToMs()`, `TwitchNGCore.getTime()`, and `TwitchNGCore.seekTo()`.
- **Full UI/UX Audit & Polish Pass (`ng-player.{css,js}`, `ng-app.css`, `ng-shell.js`, `ng-settings.js`, `twitchng.js`, `tools/make-ng-icons.mjs`, `ng-icons.css`, `sttv-speed.js`):**
  - 1:1 circular timeline scrubber thumb (detached from scaled `.ng-osd-track`) and instant seek-pill update inside `updateFocus()`.
  - Unified OLED-safe purple focus in player drawers and dock (no white flashbang rows), chat dimming (`0.22` under OSD, `0.06` under drawers), solid top-left Zap HUD, live prev/next hidden when empty, dead Android rows omitted on webOS, dynamic engine version label, and `hide_player_clock` support.
  - Real SVG brand mark (`TwitchNG.markHtml()`) in nav rail, optical icon centering (`vertical-align: 0 !important`), true `3:4` category posters fitting 2 full rows at 1080p, padding/fade masks eliminating clipping across nav/settings/drawers/recent chips, zero-jitter `inset` focus in settings rows, D-pad reachable recent search chips, `gridCols = 1` on Account screen, signed-in empty state on Followed/Channels, Russian runtime formatting, centered About with `.ng-logo` fix, close hints and backdrop click-to-close on modals.
  - Removed misleading Android ExoPlayer `speed_adjust` toggle, localized `live_notification_position` values (`0..5`), wired `hide_main_clock` / `app_animations` (`ng-no-anim`), fixed index-0 scroll-back and settings picker focus restoration (`lastContentZone`), and defaulted fresh `dvrMaintain()` takeover to `play = true`.

## [2.0.1] - 2026-12-25

Patch release fixing contextual screen initialization across Channel Hub and Category Hub (engine stays **`sttv-speed 1.4.0`**).

### Added
- **Channel & Category Hub Filter Pills:** Added right-side `Past Broadcasts` / `Highlights` pills for VODs and period pills (`24h` / `7d` / `30d` / `All time`) for Clips inside Channel Hub and Category Hub, persisting the matching upstream storage keys in `TwitchNGCore.setHighlight()` / `setPeriod()`.

### Fixed
- **Empty Channel Hub VODs & Clips (`build/build-app.mjs`):** `TwitchNGCore.openChannel()` now initializes `lastselectedChannel` on both `M[PS]` (VODs) and `M[MS]` (Clips) and resets `DataObj`, `FirstRunEnd`, `cursor`, and `dataEnded` so GQL requests no longer send `user(id: "")` or `user(id: "undefined")`.
- **Empty Category Hub Live & HTTP 400 on Category Clips (`build/build-app.mjs`):** `TwitchNGCore.openGame()` now initializes `gameSelected_Id`, `gameSelected_name`, and `isReloadScreen = !0` on `M[OS]`, `M[TS]`, and `M[DS]` so Helix requests no longer send `game_id=undefined`.
- **Self-Healing Contextual Cache & Loading State:** `TwitchNGCore.loadScreen()` now detects stale `lastselectedChannel`, `gameSelected_Id`, or `lastData` mismatches, guards duplicate in-flight loads, and forces a clean reload; `NgShell` computes `loading = st.loading && !items.length` so channel/category switches show a skeleton grid instead of flashing an empty state.
- **Channel Hub "Watch Live" Button & Route Sync:** `TwitchNGCore.getChannelInfo().live` now exposes `.raw` (`W1` / `oJ(db[0])`) so "Watch Live" launches playback; `NgShell.go('channel'|'category', opts)` and `popHistory()` keep `channelCtx` / `gameCtx` synced with `TwitchNGCore`.

## [2.0.0] - 2026-12-25

Major release of **Twitch NG (Next-Gen)** with engine **`sttv-speed 1.4.0`**: unified webOS input router (`NgInput`), Clip pitch-preserving speed on webOS 25 via progressive MP4 → fMP4 remux and HTTP `206` range streaming, CMAF fMP4 VOD audio stripping, TV-native remote superpowers, Magic Remote polish, and major cold-launch and navigation performance gains.

### Added
- **Clip Playback Speed (0.25×–2×) on webOS 25 (`sttv-speed 1.4.0`):** On-the-fly progressive MP4 → video-only fMP4 remux (`parseProgressiveMp4(u8, totalBytes)`, `buildVideoInitSegment`, `buildVideoFragment`) feeding the v2b MSE hook with `ClipAudioSource` (AAC → WSOLA) and `ClipRangeStore` HTTP `206` range streaming (`mode: "range"`, `-43%` first-load startup time vs. full download, safe fallback to native 1×).
- **Unified webOS Input Router (`NgInput`):** Single capture-phase priority stack handling real LG webOS remote keyCodes (`461` Back, `37–40` D-pad, `13` OK, `427`/`428` CH±, `403–406` color keys, media keys) across `NgShell` and `NgPlayer` with zero `main.js` leaks or trapped focus states.
- **TV-Native Remote Superpowers:** `CH+` / `CH−` live channel zapping with a 400 ms debounced OLED Zap HUD card; `Red` (chat), `Green` (speed), `Yellow` (quality), and `Blue` (persistent compact stats overlay across Live, VOD, and Clip) hotkeys; updated RU/EN Controls Help legend.
- **Playback QoL Settings:** Remember VOD/Clip playback speed (`_ng_remember_speed`), configurable D-pad seek step (`_ng_seek_step`: Auto / 10 / 15 / 30 / 60 s), and burn-in-safe persistent mini speed badge (`_ng_mini_speed_badge`).
- **Magic Remote Polish:** Throttled wheel scrolling across browsing grids, side drawer, settings, and player drawers; timeline click-to-seek with hover timestamp preview.

### Changed
- **Cold-Launch & Runtime Performance:** 5.4× faster cold launch (~`1.99 s`), suppressed hidden legacy `#screens_holder` remote images/twemoji when `#ng_app` owns the viewport, lazy Category Hub tabs with 90 s TTL cache, right-sized `70×70` avatars, O(1) focus updates, and in-place player dock updates (verified on LG OLED TV: `60 FPS` side menu, `48 FPS` settings, `40.9 FPS` player OSD, zero memory leaks).
- **Safe OLED Mode Switching:** Toggling OLED surface inside `NgSettings` never unmounts `#ng_app`; switching to Classic layout opens a confirmation dialog.
- **Test Coverage:** Added `tests/app/clip-remux-unit.mjs` (60 checks), expanded `tests/v2bhook/run.mjs` (29 checks including unquoted `hls.js` MIME + stripped fMP4 fragment verification and CI-safe H.264 fallback), `tests/app/ng-player-unit.mjs` (47 checks), and `tests/app/ng-shell-unit.mjs` (43 checks).

### Fixed
- **fMP4 VOD `hls:bufferAppendError` (`sttv-v2b.js`):** `videoOnlyMime()` now strips audio codec tokens from unquoted `hls.js` MIME strings (`video/mp4;codecs=mp4a.40.2,avc1.4D402A`), `stripFragmentAudioTraf()` drops `sidx` when modifying `moof` and respects explicit `tfhd` `base_data_offset` (`0x1`), and `sb.changeType()` strips muxed audio codecs when active.
- **`ClipRangeStore` Fallback to `mode: "full"` (`sttv-speed.js`):** Passed `totalBytes` into `parseProgressiveMp4(moovBytes, totalBytes)` so file-level offsets are validated against the full clip length instead of the `moov` slice; fixed `this.inflight` typo in `prefetchAfter()`; added `findTopMoov(u8, allowTrunc)` and `findTailMoov(u8)` for truncated/tail `moov` clips; guarded `copyRange()` against zero-length chunks.
- **VOD T7 Quality Switch & Promise Safety:** Preserved VOD position and cleanly re-engaged `v2b` across quality switches at `2×`; wrapped async `play()` / `close()` promises with `quietPromise()` for zero unhandled promise rejections under rapid clip speed switching.
- **Category Hub 400s & `Blue (406)` Stats Overlay:** `normalizeGame()` now uses numeric game ID `d[3]` instead of cell key; `Blue (406)` deterministically toggles the compact stats overlay across Live, VOD, and Clip.

## [1.1.1] - 2026-12-12

Maintenance and security-hardening release of **Twitch NG (Next-Gen)** — an unofficial Twitch client for LG webOS Smart TVs with pitch-preserving VOD speed (0.25×–2×) and true-black OLED Next-Gen UI.

### Changed
- **Single Source of Truth for Versioning:** `build/build-app.mjs`, `tests/app/twitchng.mjs`, `tests/probe/cdp-cli.mjs`, and `ng-ui.js` now read the app version dynamically from `brand/twitchng/web/twitchng.js` (`1.1.1`); synced stale headers and docs (`package.json`, `AGENTS.md`, `DESIGN.md`, `ROADMAP.md`, `CODEX_TV_TEST.md`).
- **SSH Installer Security:** Removed `eval` on remote TV output in `deploy/install.sh` and replaced it with strict POSIX `KEY=VALUE` parsing, character/prefix allowlist validation, and POSIX single-quote escaping (`shq()`), with regression tests in `tests/deploy/run.sh`.
- **Dual-Path URL Security Testing:** Exported `parseUrl` from `deploy/service/sttv_media_fetch.js` and ran all 25 malicious URL tests (plus valid/redirect cases) against both WHATWG `URL` and the legacy `url.parse()` fallback.
- **Dynamic Toast Language & Observer Dedup:** `sttv-speed/sttv-speed.js` now resolves toast language at display time (`localStorage.app_lang_string` → `navigator.language`); `brand/twitchng/web/ng-ui.js` drains self-mutations via `takeRecords()` to avoid redundant observer passes.
- **Build Determinism & Licensing:** Pinned upstream `TBSniller/SmartTwitchWebOSTV` checkout to exact commit `439860b950216cb8e6a92baa803bfb3c8b261f16`; aligned `build-info.json` license metadata to `GPL-3.0-only` and bundled `LICENSE` from this repository. Documented personal-use scope for default `L3` branding vs. neutral `--icon B`/`C` icons for redistribution.
- **Expanded CI & Cross-Platform Tooling:** Added the `build-and-browser` GitHub Actions job (staged build, IPK build, and Playwright browser tests with WebM/Opus MIME fallback in `tests/v2bhook/run.mjs`); removed macOS-only `sips` and `/tmp` from `tools/tv-capture-suite.mjs`; pinned dev/test dependencies in `package.json` (zero runtime dependencies shipped to the TV); cleaned up tracked test logs and `.DS_Store` files.
- **Roadmap & Architectural Debt:** Documented honest provenance for `sttv-v2b.js` (no `v2b/src/` in git history), an `hls.js 1.5.20` upgrade checklist, `requiredACG: ["systemconfig.query"]` tracking, and a staged modularization plan for `sttv-speed.js` and `main.js` patches.

### Fixed
- **Probe CLI Stability:** Fixed a race in `probe/sttv-cdp.mjs` where a `noEngine` sample during page reload cleared `lastUp` and suppressed the `pageReloaded` flag.

## [1.1.0] - 2026-12-08

Stable update of **Twitch NG (Next-Gen)** — an unofficial Twitch client for LG webOS Smart TVs with pitch-preserving VOD speed (0.25×–2×) and true-black OLED Next-Gen UI.

### Changed
- **Player OSD & Dialog Performance:** Removed heavy CPU-bound `box-shadow` transitions from player OSD control buttons, pill toggles, and dialogs for smoother focus navigation during VOD playback.
- **Resilient Side Panel Styling:** Added an explicit `.ng-side-open` state class in `ng-ui.js` instead of relying solely on an inline `style` attribute match.
- **Updated In-App "What's New":** Synced both EN and RU release notes inside the app to reflect `STTV Speed 1.3.9` improvements (automatic quality step-up after bandwidth recovery and freeze-free return to 1×) alongside 1.1.0 updates.
- **Security & Modern Node Compatibility (WHATWG URL):** Migrated both the built-in media service (`sttv_media_fetch.js 1.2.2`) and the optional LAN CORS proxy (`sttv-cors-proxy.js 1.1.1`) from deprecated `url.parse()` to standard `URL` (with a fallback for older webOS Node runtimes), eliminating Node `DEP0169` warnings.
- **Portable Deploy Scripts & CI/CD:** Fixed the case-insensitive filesystem collision (`svc/` vs `SVC`) and GNU-only `sed -i` calls in `deploy/install.sh` and `deploy/rollback.sh` so all 32 deploy tests pass on both macOS and Linux; added `restore-unit` & `stepup-unit` to `tests/run-all.sh`, added `package.json`, and set up GitHub Actions CI (`.github/workflows/ci.yml`).

## [1.0.0] - 2026-11-07

The first stable release of Twitch NG — an independent, community-driven Twitch client designed specifically for LG webOS TVs.

### Added
- **Next-Gen UI (Stages 1–4):**
  - Pure black OLED background (`#000`) with purple and lavender accents (`#9146FF`, `#BF94FF`).
  - **Onest** typeface (Latin + Cyrillic) and geometric **Lucide** vector icons.
  - TV-optimized pill-style tab switches, stream/video/clip cards, category browsing, and 52.4 FPS focus response on live TV.
  - Complete player redesign (Stage 3): centered Play/Pause button, purple gradient progress bar with unclipped 100% marker, asymmetric `clip-path` boundary, glass-styled bottom OSD (`z-index: 10`), and multi-layer timecode shadows.
- **Pitch-Preserving VOD Speed Control (STTV Speed 1.3.9):**
  - Speeds from 0.25× to 2.0× for supported VODs with pitch preservation (WSOLA algorithm).
  - Smooth 1× restore without the 10–24 s decoder stall.
  - Auto quality step-up after temporary bandwidth drops; position preserved across quality switches.
- **Optimization & Privacy:**
  - Package size reduced from 6.0 MB to 1.2 MB by pruning unused legacy assets.
  - Fully standalone package without external hosting, telemetry, or analytics.
