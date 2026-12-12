# Changelog

All notable changes to Twitch NG (Next-Gen) are documented in this file.

The format is based on [Keep a Changelog](https://keepachangelog.com/en/1.1.0/), and this project adheres to [Semantic Versioning](https://semver.org/spec/v2.0.0.html).

## [Unreleased]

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
