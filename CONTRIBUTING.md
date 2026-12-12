# Contributing to Twitch NG

Thanks for helping improve **Twitch NG (Next-Gen)**.

## Requirements & Setup

- **Node.js 18+** (`engines` in `package.json`; CI runs on Node 22) and `npm`.
- Optional for packaging `.ipk` files: `ares-package` from the webOS CLI (`npm i -g @webos-tools/cli`).
- No runtime dependencies are shipped to the TV; `package.json` dependencies are strictly for development and testing.

## Local Checks

Run the full test suite before opening a pull request:

```bash
npm test
```

This runs:
- `npm run test:hygiene` (`node tests/hygiene.mjs` — scans for private IPs, local paths, tokens, and personal-setup wording);
- `npm run test:service` and `npm run test:proxy` (media fetch service and optional LAN CORS proxy tests);
- `npm run test:engine` (speed restore, quality step-up, toast language, and NG UI unit tests);
- `npm run test:deploy` (deploy and rollback script tests).

To build the Twitch NG package into `dist/`:

```bash
npm run build
```

## Coding & Documentation Rules

- **License:** `GPL-3.0-only`. All contributions must be compatible with GPL-3.0, and upstream notices must be preserved.
- **Target environment:**
  - `sttv-speed/sttv-speed.js` and `brand/twitchng/web/twitchng.{js,css}` target **ES5** for broad webOS Chromium compatibility.
  - `sttv-speed/sttv-v2b.js` targets **ES2015** (`sttv-hls.min.js` is vendored and must not be edited).
- **Single source of truth for version:** `brand/twitchng/web/twitchng.js` (`VERSION`).
- **Privacy / hygiene:** Never commit LAN or public IPv4 addresses (use `<TV_IP>`, `$TV_HOST`, or RFC 5737 `192.0.2.x` examples), SSH keys, tokens, email addresses, or machine-specific paths. Always run `node tests/hygiene.mjs`.
- **Documentation:** Keep `README.md` and `README.ru.md` in sync, and record user-visible changes under `## [Unreleased]` in `CHANGELOG.md`.
- **Device claims:** Only report TV behavior as verified if it was actually tested on a real TV; mark untested platforms clearly.

See [AGENTS.md](AGENTS.md) for the full architecture and internal tooling map.
