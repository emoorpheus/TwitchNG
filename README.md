<p align="center">
  <img src="brand/twitchng/variants/L3/icon-130.png" width="120" height="120" alt="Twitch Next-Gen Logo" />
</p>

<h1 align="center">Twitch Next-Gen for LG webOS</h1>

<p align="center">
  <b>Modern, lightweight, ad-free standalone Twitch client for LG webOS Smart TVs</b><br>
  Featuring pitch-preserving 0.25–2× VOD &amp; Clip speed, self-owned 10-foot OLED UI, Channel &amp; Category Hubs, CH± live zapping, LG color hotkeys, and Magic Remote polish.
</p>

<p align="center">
  <a href="https://github.com/emoorpheus/TwitchNG/releases/latest"><img src="https://img.shields.io/github/v/release/emoorpheus/TwitchNG?style=flat-square&color=9146FF" alt="Latest Release" /></a>
  <img src="https://img.shields.io/badge/webOS-3.0%2B%20%7C%2022%2B%20%7C%2024%2B%20%7C%2025%2B-brightgreen.svg?style=flat-square" alt="Supported webOS" />
  <a href="LICENSE"><img src="https://img.shields.io/badge/license-GPL--3.0-blue.svg?style=flat-square" alt="License" /></a>
  <img src="https://img.shields.io/badge/lang-English%20%7C%20Русский-orange.svg?style=flat-square" alt="Languages" />
</p>

<p align="center">
  <a href="README.ru.md"><b>🇷🇺 Читать документацию на русском языке</b></a>
</p>

---

## 🌟 Overview

**Twitch Next-Gen (Twitch NG)** is a community-driven, standalone Twitch application designed from the ground up for LG webOS Smart TVs. It installs under its own dedicated application identity (`com.twitchng.tv`), running side-by-side with the stock Twitch app without overwriting, replacing, or interfering with it.

With **Twitch NG 2.0.2** and **`sttv-speed 1.4.1`**, the entire app runs on a self-owned 10-foot True Black (`#000000`) OLED interface (`NgShell`, `NgBrowse`, `NgSettings`, `NgPlayer`, `NgInput`) with **Onest** typography and sharp **Lucide** vector icons — delivering pitch-preserving **0.25×–2×** speed on **live-updating DVR VODs, VODs (including CMAF fMP4), and Clips on webOS 25**, Channel &amp; Category Hubs with VOD/Clip filters, instant **CH±** live channel zapping, LG color hotkeys, and full Magic Remote wheel &amp; click-to-seek support.

<p align="center">
  <img src="docs/screenshots/en/home.jpg" width="90%" alt="Twitch Next-Gen 2.0.1 Home Screen in OLED Mode" />
  <br>
  <i>Home screen in Twitch NG 2.0.1: self-owned 10-foot OLED UI, live stream cards, header pills, Onest typography, and True Black (#000000) background</i>
</p>

---

## 🆕 What's New in 2.0.2 / 2.0.1 / 2.0.0

- **2.0.2 (Live-Updating VOD / Rewind VOD &amp; UI Polish, Engine 1.4.1):** Restored opening the ongoing stream's live-updating VOD archive from the player dock (`VOD` button), Live `More options`, `REWIND` / `Green` remote keys, live card context menu, and Channel Hub. Added a 1× `hls.js` DVR controller for webOS 25 `index-dvr.m3u8` (real duration, rewind, growing duration while paused), seamless `1× ↔ 1.5×–2×` catch-up with live audio playlist refresh and auto-play on open, and fixed negative `seekable` handling in `webosCompatBridge.js`. Completed a full UI/UX polish pass: 1:1 circular timeline thumb and instant seek pill, unified OLED-safe purple focus in player drawers and dock, chat dimming under OSD/drawers, solid top-left Zap HUD, optical icon centering, SVG brand mark in nav rail, true `3:4` category posters, D-pad recent search chips, settings cleanup (`speed_adjust` removed, localized notification positions, `hide_main_clock` / `hide_player_clock` / `app_animations` wired), and index-0 scroll-back/focus fixes.
- **2.0.1 (Hotfix &amp; Hub Filters):** Fixed empty Channel Hub Videos (VODs) &amp; Clips, empty Category Hub Live streams &amp; `HTTP 400` on Category Clips, Channel Hub "Watch Live" action, and stale cache resets when switching channels or categories. Added **Past Broadcasts / Highlights** and **Clip period** filter pills inside Channel and Category Hubs.
- **2.0.0 (Major Release, Engine 1.4.0):** Complete ground-up UI rebuild (`NgShell`, `NgPlayer`, `NgInput`), pitch-preserving **0.25×–2× Clip speed** on webOS 25 (`ClipRangeStore` HTTP `206` range streaming, `-43%` startup time), `hls.js` fMP4 audio stripping with `0` `bufferAppendError`, **CH±** live channel zapping with Zap HUD, **Red/Green/Yellow/Blue** player hotkeys, playback QoL settings (remember speed, D-pad seek step, dimmed mini speed badge), Magic Remote wheel &amp; timeline click-to-seek, and **5.4× faster cold launch** (~`2 s`).

Full release history: [CHANGELOG.md](CHANGELOG.md).

---

## ✨ Features

- 🎮 **Self-Owned 10-Foot OLED UI (`NgShell`, `NgBrowse`, `NgSettings`, `NgInput`)**: Purpose-built true-black (`#000000`) interface with Onest typography, sharp Lucide vector icons, 2-column Settings hub, unified Search, Channel &amp; Category Hubs, and smooth navigation measured live on LG OLED TV (**5.4× faster cold launch ~2 s**, **60 FPS** side menu, **48 FPS** settings, **40.9 FPS** player OSD, zero memory leaks).
- ⚡ **Pitch-Preserving VOD &amp; Clip Speed (0.25× – 2×)**: Bundled **STTV Speed 1.4.0** engine provides time-stretching with pitch preservation using WSOLA across 0.25×, 0.5×, 0.75×, 1×, 1.25×, 1.5×, and 2× speeds — including CMAF fMP4 VODs (`stripMuxedAudio` with unquoted `hls.js` MIME support and `0` `bufferAppendError`) and Clips on webOS 25 via on-the-fly MP4 → video-only fMP4 remux (`ClipRangeStore` HTTP `206` range streaming, `-43%` startup time, safe fallback to 1×, zero unhandled promise rejections).
- 📺 **TV-Native Remote Superpowers**: Instant **CH+ / CH−** live channel zapping with a 400 ms debounced OLED Zap HUD card, **Red/Green/Yellow/Blue** LG remote hotkeys (chat, speed, quality, persistent stats overlay), configurable D-pad seek step, remembered VOD/Clip speed, and a burn-in-safe mini speed badge.
- 🖱️ **Magic Remote Polish**: Throttled wheel scrolling across grids, side drawer, settings, and player drawers, plus timeline click-to-seek with hover timestamp preview.
- 🔄 **Instantaneous 1× Speed Restoration**: Zero-delay transition back to native 1× playback, eliminating the 10–24 second decoder stalls and black-screen freezes common in webOS media pipelines.
- 📈 **Dynamic Quality Step-Up**: Intelligent network recovery automatically restores high-definition stream variants after transient Wi-Fi drops once bandwidth stabilizes.
- 🌑 **True Black OLED Mode**: Replaces washed-out greys with pure `#000000` pixels across the browse interface, player controls, and dialogs to eliminate panel glow and maximize contrast.
- 🎬 **Cinema Player (`NgPlayer`)**:
  - Unified floating transport &amp; action dock with TV safe-area margins and precision timeline scrubbing.
  - Slide-over drawers for **Playback Speed (0.25×–2×)**, **Quality / Codecs**, and **More Options** (audio, subtitles, chat layout, stats, screen-off).
  - Persistent compact playback stats overlay (`Blue` hotkey) across Live, VOD, and Clip modes.
  - OLED-friendly side-by-side and overlay live chat modes.
- 🔍 **Channel &amp; Category Hubs + Unified Search**: Dedicated Channel Hub (avatar, banner, Watch Live, Follow, Videos/Clips tabs, Past Broadcasts/Highlights &amp; period pills), Category Hub (box-art header, Live/Videos/Clips tabs &amp; filters), Followed Channels, Watch History, and instant tabbed Search.
- 🎛️ **Dual Language Support**: Full out-of-the-box support for both **English** and **Russian**, with automatic system locale detection and manual overrides in Settings.
- 🛡️ **Zero Telemetry &amp; Private Session**: Completely ad-free stream viewing without analytics or telemetry tracking. App data and credentials remain fully isolated on your TV.

---

## 📸 Screenshots

Screenshots demonstrate the **Twitch NG 2.0.1** interface captured directly from a real LG OLED TV at `1920×1080`. Individual stream cards, channels, and thumbnails reflect live browsing content.

<table align="center" width="100%">
  <tr>
    <td width="50%" align="center"><b>Home &amp; Live Streams</b></td>
    <td width="50%" align="center"><b>Side Navigation Drawer</b></td>
  </tr>
  <tr>
    <td align="center"><img src="docs/screenshots/en/home.jpg" width="100%" alt="Twitch NG 2.0.1 Home Screen" /></td>
    <td align="center"><img src="docs/screenshots/en/side.jpg" width="100%" alt="Twitch NG 2.0.1 Side Navigation" /></td>
  </tr>
  <tr>
    <td align="center"><i>Live streams with viewer badges, category/uptime metadata, and header switch pills</i></td>
    <td align="center"><i>Expandable left rail with sharp Lucide icons and quick access to all sections</i></td>
  </tr>
  <tr>
    <td width="50%" align="center"><b>Channel Hub (VODs &amp; Filters)</b></td>
    <td width="50%" align="center"><b>Categories &amp; Games</b></td>
  </tr>
  <tr>
    <td align="center"><img src="docs/screenshots/en/channel-hub.jpg" width="100%" alt="Twitch NG 2.0.1 Channel Hub" /></td>
    <td align="center"><img src="docs/screenshots/en/games.jpg" width="100%" alt="Twitch NG 2.0.1 Categories & Games" /></td>
  </tr>
  <tr>
    <td align="center"><i>Channel banner, avatar, Follow button, Videos/Clips tabs, and Past Broadcasts/Highlights pills</i></td>
    <td align="center"><i>5-column 3:4 box-art catalog with live viewer counts</i></td>
  </tr>
  <tr>
    <td width="50%" align="center"><b>Category Hub (Live Streams)</b></td>
    <td width="50%" align="center"><b>Video Library (VODs)</b></td>
  </tr>
  <tr>
    <td align="center"><img src="docs/screenshots/en/game-streams.jpg" width="100%" alt="Twitch NG 2.0.1 Category Hub" /></td>
    <td align="center"><img src="docs/screenshots/en/videos.jpg" width="100%" alt="Twitch NG 2.0.1 Video Library" /></td>
  </tr>
  <tr>
    <td align="center"><i>Selected category header with Follow toggle and Live / Videos / Clips tabs</i></td>
    <td align="center"><i>Past broadcasts with duration pills, views, and broadcast dates</i></td>
  </tr>
  <tr>
    <td width="50%" align="center"><b>Clips Grid</b></td>
    <td width="50%" align="center"><b>Search (Channels Tab)</b></td>
  </tr>
  <tr>
    <td align="center"><img src="docs/screenshots/en/clips.jpg" width="100%" alt="Twitch NG 2.0.1 Clips Grid" /></td>
    <td align="center"><img src="docs/screenshots/en/search-channels.jpg" width="100%" alt="Twitch NG 2.0.1 Search Channels" /></td>
  </tr>
  <tr>
    <td align="center"><i>Popular clips filtered by 24h, 7d, 30d, or all time</i></td>
    <td align="center"><i>Unified tabbed search across Channels, Live, Categories, and Videos</i></td>
  </tr>
  <tr>
    <td width="50%" align="center"><b>2-Column Settings Hub</b></td>
    <td width="50%" align="center"><b>What's New Dialog (2.0.1)</b></td>
  </tr>
  <tr>
    <td align="center"><img src="docs/screenshots/en/settings.jpg" width="100%" alt="Twitch NG 2.0.1 Settings Hub" /></td>
    <td align="center"><img src="docs/screenshots/en/news.jpg" width="100%" alt="Twitch NG 2.0.1 What's New Dialog" /></td>
  </tr>
  <tr>
    <td align="center"><i>Player &amp; Speed settings: pitch-preserving speed, remembered speed, seek step, and mini badge</i></td>
    <td align="center"><i>Concise OLED-safe release notes directly inside the app</i></td>
  </tr>
  <tr>
    <td width="50%" align="center"><b>Cinema Player OSD (<code>NgPlayer</code>)</b></td>
    <td width="50%" align="center"><b>Playback Speed Drawer (0.25×–2×)</b></td>
  </tr>
  <tr>
    <td align="center"><img src="docs/screenshots/en/player.jpg" width="100%" alt="Twitch NG 2.0.1 Cinema Player OSD" /></td>
    <td align="center"><img src="docs/screenshots/en/player-drawer.jpg" width="100%" alt="Twitch NG 2.0.1 Speed Drawer" /></td>
  </tr>
  <tr>
    <td align="center"><i>Clean floating transport &amp; action dock with precision timeline scrubber</i></td>
    <td align="center"><i>Slide-over speed drawer powered by <code>sttv-speed 1.4.0</code></i></td>
  </tr>
</table>

---

## 📦 Package Selection

| Package | Supported webOS | Target Architecture | Size |
|---|---|---|---|
| **`com.twitchng.tv_2.0.1_all.ipk`** | **webOS 3.0+ \| 22+ \| 24+ \| 25+** | Universal (All webOS Smart TVs) | **~1.3 MB** *(Standalone client, engine `1.4.0`)* |

---

## 🚀 Installation

Ensure your TV is in **Developer Mode** or has **Root** (via [webosbrew.org](https://webosbrew.org)).

### Method 1: webOS Dev Manager (Recommended GUI)
1. Download `com.twitchng.tv_2.0.1_all.ipk` from the [Releases](https://github.com/emoorpheus/TwitchNG/releases) page.
2. Launch [webOS Dev Manager](https://github.com/webosbrew/dev-manager-desktop) on your computer.
3. Click **Install...**, select the `.ipk` file, and wait for confirmation.

### Method 2: webOS CLI (ares-cli)
```bash
ares-install -d tv com.twitchng.tv_2.0.2_all.ipk
ares-launch -d tv com.twitchng.tv
```

### Method 3: Rooted TV over SSH
```bash
scp com.twitchng.tv_2.0.2_all.ipk root@$TV_HOST:/tmp/com.twitchng.tv.ipk
ssh root@$TV_HOST 'luna-send -n 1 luna://com.webos.appInstallService/dev/install "{\"id\":\"com.twitchng.tv\",\"ipkUrl\":\"/tmp/com.twitchng.tv.ipk\",\"subscribe\":false}"'
```

*To uninstall:* `ares-install -d tv -r com.twitchng.tv`

---

## 🎮 Remote Control &amp; Shortcuts

| Button | Action |
|---|---|
| **D-Pad (Arrows)** | Navigate grids, hubs, tabs, side drawer, settings, and player drawers |
| **OK / Enter** | Open selected stream, VOD, clip, channel, category, or toggle setting |
| **Hold OK** | Open card context drawer (Open Channel, Open Category, Follow, Remove History) |
| **Back / Return** | Close active drawer/dialog, go back in hub history, open side menu, or exit |
| **Up (in Player)** | Show player OSD and move focus up to the timeline scrubber |
| **Left / Right (in Player)** | Seek backwards / forwards in VODs &amp; Clips by configured seek step |
| **Play / Pause** | Toggle video playback |
| **CH+ / CH−** | Zap to next / previous live stream with 400 ms debounced OLED Zap HUD |
| **Red / Green / Yellow / Blue** | In Player: toggle Chat / open Speed drawer / open Quality drawer / toggle compact Stats overlay |
| **Magic Remote Wheel &amp; Click** | Scroll grids, drawers, settings, and chat; click directly on the timeline to seek |

---

## 🌍 Language Configuration

Twitch Next-Gen includes complete localization for both **English** and **Russian**:
- The app automatically detects your TV's system locale on initial setup.
- To switch language manually:
  1. Open the left sidebar and select **Settings** (⚙️).
  2. Open **General** → **App language**.
  3. Select **English [EN]** or **Русский [RU]**.

---

## 🛠️ Building from Source

**Requirements:** Node.js 18+ (`engines` in `package.json`; CI runs on Node 22), npm, and `ares-package` from the webOS CLI (`npm i -g @webos-tools/cli`) to produce the `.ipk` (without it the build stops after staging; use `--no-package` to skip packaging).

```bash
# Clone the repository
git clone https://github.com/emoorpheus/TwitchNG.git
cd TwitchNG

# Run the full test suite (hygiene, service, proxy, engine, deploy)
npm test

# Build the Twitch NG package into dist/ (equivalent to `node build/build-app.mjs --brand twitchng --source-url …`)
npm run build
```

The resulting package will be created at:
- `dist/com.twitchng.tv_2.0.2_all.ipk`

---

## 💡 Notes &amp; Details

- **Independent Session**: Twitch NG maintains its own authentication tokens and local preferences separate from the stock Twitch app. You can log into your account via device activation code (`twitch.tv/activate`) without touching other installed apps.
- **Dedicated Application ID**: Installed as `com.twitchng.tv` — will never conflict with or replace official store applications.
- **Optional CORS proxy**: only needed if the probe reports `audioFetch: network_or_cors` and the app service patch is not used; see [proxy/README.md](proxy/README.md).
- **Privacy &amp; Safety**: Twitch NG connects directly to official Twitch GraphQL, Usher, and HLS streaming endpoints. Zero telemetry, user tracking, or third-party analytical requests.
- **Documentation**: [CHANGELOG.md](CHANGELOG.md) · [ROADMAP.md](ROADMAP.md) · [DESIGN.md](DESIGN.md) · [SECURITY.md](SECURITY.md) · [docs/engineering-notes.ru.md](docs/engineering-notes.ru.md) (historical archive up to `1.0.0 pre-release 06`).

---

## 📜 Credits &amp; License

- Licensed under **GPL-3.0-only**. See [LICENSE](LICENSE).
- Fork and evolution of [SmartTwitchTV](https://github.com/fgl27/SmartTwitchTV) by fgl27, with enhancements by TBSniller.
- Engineering, modern Next-Gen UI overhaul, STTV Speed 1.4.0 engine, and webOS 24/25 adaptations developed in human-AI pairing by **emoorpheus** with **Anthropic Claude 3.7 / Opus 5.5**, **Google Gemini 3.8 Flash**, and **Luna 6**.
- *Disclaimer:* Twitch is a trademark of Twitch Interactive, Inc. This project is an independent community open-source initiative and is not affiliated with, endorsed by, or authorized by Twitch Interactive, Inc. or LG Electronics.
- *Personal-use vs. redistribution:* The default build (`Twitch NG`, app ID `com.twitchng.tv`, icon `L3`) uses Twitch-inspired naming/styling and is intended for personal/home TV use. For public redistribution, build with neutral artwork and custom identifiers: `--icon B` or `--icon C`, plus custom `--title` and `--id`.
