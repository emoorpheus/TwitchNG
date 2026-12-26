#!/usr/bin/env node
/*
 * build-app.mjs 2.0.2 - standalone webOS IPK: the TV web app with sttv-speed built in (optional Twitch NG app layer).
 * Base: a SmartTwitchWebOSTV checkout (webOS wrapper app + webosCompatBridge.js + the bundled web app in release/),
 * used as is except:
 *   release/index.html   + <script src="githubio/js/sttv-speed.js?v=X" data-v2b="auto"> right after the bridge tag
 *   release/githubio/js  + sttv-speed.js, sttv-v2b.js, sttv-hls.min.js (../sttv-speed)
 *   service              + sttv_media_fetch.js and one hook line in its main file (media over Luna = CORS fallback)
 *   appinfo.json         id / version / title;  services.json + package.json: service id <id>.hls;  + LICENSE (GPL text)
 *   index.js             DEFAULT_TARGET_URL (local: release/index.html inside the IPK, hosted: --target-url)
 *   release/             dev-only files dropped (githubio/temp, scripts, main_uncompressed.js, *.xcf; --keep-dev-files)
 * --brand twitchng: "Twitch NG" (NG = Next-Gen) - a standalone app: id com.twitchng.tv, own version
 *   line (read from brand/twitchng/web/twitchng.js, independent of the engine), icon / splash from brand/twitchng/variants/<--icon>/,
 *   release/githubio/{js/twitchng.js, css/twitchng.css} (+ <link> in head, <script> after sttv-speed: OLED preset on by
 *   default, intro, About, What's new) + the Next-Gen UI (DESIGN.md: css/ng-ui.css, css/ng-icons.css, js/ng-ui.js,
 *   css/fonts/ng-sans-*.woff2 = Onest, OFL; on by default), main.js exact patches (each with a count check): speed menu
 *   0.25/0.5/0.75/1/1.25/1.5/2 in VOD + clips only, app name, purple default focus; About / update dialog /
 *   changelog / side-menu entry / sign-in help from twitchng.js, no update check or update settings, local
 *   empty-screen image and icon-font fallback, Russian copy fixes (typos, cut words); index.html without the Firebase / Google Analytics tags and the preconnects of the original
 *   project; donation images dropped.
 *   --icon L3  (default) own TV mark drawn in Twitch's outline style, white on Twitch purple (two 'eye' bars);
 *              --icon L4 the same TV with a play sign. Original artwork, but Twitch-like: own TV / GitHub, not a store
 *   --icon A   official-style Glitch + "NG" badge (the Glitch is a Twitch trademark: personal use only)
 *   --icon B   own mark (double play-chevron) + "NG" badge;  --icon C  "NG" letters  (B / C: publishable artwork)
 *   --title T  app name everywhere (launcher, title, app texts, About); for a public release pick one without "Twitch"
 *   --source-url URL   shown in About + sign-in help (GPL-3.0 section 6: tell users where the source is)
 * Modes:
 *   local  (default) the web app is inside the IPK: no hosting needed
 *   hosted the wrapper opens --target-url (must end in /release/index.html); publish <out>/pages/ there
 * Usage:
 *   node build/build-app.mjs [--repo DIR | --ref v1.1.0] [--mode local|hosted] [--target-url URL]
 *        [--id ID | --replace] [--title T] [--version X.Y.Z] [--v2b auto|off|force] [--out DIR]
 *        [--brand none|twitchng] [--icon L3|L4|A|B|C] [--source-url URL] [--ares PATH] [--no-package] [--keep-dev-files]
 * Needs Node >= 18, git (without --repo), ares-package (npm i -g @webos-tools/cli) unless --no-package.
 */
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import zlib from 'node:zlib';
import crypto from 'node:crypto';
import { spawnSync } from 'node:child_process';
import { fileURLToPath } from 'node:url';

const KIT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const ENGINE_DIR = path.join(KIT, 'sttv-speed');
const SVC_EXT = path.join(KIT, 'deploy', 'service', 'sttv_media_fetch.js');
const ENGINE_FILES = ['sttv-speed.js', 'sttv-v2b.js', 'sttv-hls.min.js'];
const UPSTREAM_GIT = 'https://github.com/TBSniller/SmartTwitchWebOSTV.git';
const DEFAULT_REF = '439860b950216cb8e6a92baa803bfb3c8b261f16'; // SmartTwitchWebOSTV v1.1.0
const STOCK_ID = 'com.tbsniller.smarttwitchwebostv';
const HOOK = "try { require('./sttv_media_fetch').hookService(require('webos-service')); } catch (e) {} // sttv-speed";
const PRUNE = ['githubio/temp', 'scripts', 'githubio/js/main_uncompressed.js'];      // + **/*.xcf (not used at runtime)
const BRIDGE_RE = /<script\b(?=[^>]*\bsrc\s*=\s*['"][^'"]*githubio\/js\/webosCompatBridge\.js(?:\?[^'"]*)?['"])[^>]*>\s*<\/script>/i;
const MAIN_RE = /<script\b(?=[^>]*\bsrc\s*=\s*['"][^'"]*githubio\/js\/main\.js(?:\?[^'"]*)?['"])[^>]*>\s*<\/script>/i;
const SPEED_RE_G = /<script\b(?=[^>]*\bsrc\s*=\s*['"][^'"]*sttv-speed\.js(?:\?[^'"]*)?['"])[^>]*>\s*<\/script>/gi;
// ---- TwitchNG brand layer (--brand twitchng)
const BRAND_DIR = path.join(KIT, 'brand', 'twitchng');
// single source of truth for the Twitch NG app version: brand/twitchng/web/twitchng.js
function ngVersion() {
    const s = fs.readFileSync(path.join(BRAND_DIR, 'web', 'twitchng.js'), 'utf8');
    const m = /\bVERSION\s*=\s*'(\d+\.\d+\.\d+)'/.exec(s);
    if (!m) die('cannot read VERSION from brand/twitchng/web/twitchng.js');
    return m[1];
}
const NG = { id: 'com.twitchng.tv', title: 'Twitch NG', version: ngVersion(), iconColor: { L3: '#9146FF', L4: '#9146FF', A: '#9146FF', B: '#2F6FE0', C: '#2F6FE0' } };
const NG_WEB = [['web/twitchng.js', 'githubio/js/twitchng.js'], ['web/twitchng.css', 'githubio/css/twitchng.css'],
    // Next-Gen UI (DESIGN.md; on by default, twitchng.js switches html.ng-ui + these stylesheets): tokens / NG Sans,
    // self-owned app shell (ng-app.css, ng-browse.js, ng-settings.js, ng-shell.js), self-owned cinema player (ng-player.{css,js}),
    // Lucide icons (GENERATED: tools/make-ng-icons.mjs), and the font (GENERATED: tools/make-ng-fonts.py)
    ['web/ng-ui.css', 'githubio/css/ng-ui.css'], ['web/ng-app.css', 'githubio/css/ng-app.css'],
    ['web/ng-player.css', 'githubio/css/ng-player.css'], ['web/ng-icons.css', 'githubio/css/ng-icons.css'],
    ['web/ng-ui.js', 'githubio/js/ng-ui.js'], ['web/ng-input.js', 'githubio/js/ng-input.js'],
    ['web/ng-player.js', 'githubio/js/ng-player.js'],
    ['web/ng-browse.js', 'githubio/js/ng-browse.js'], ['web/ng-settings.js', 'githubio/js/ng-settings.js'],
    ['web/ng-shell.js', 'githubio/js/ng-shell.js'],
    ['web/fonts/ng-sans-400.woff2', 'githubio/css/fonts/ng-sans-400.woff2'], ['web/fonts/ng-sans-600.woff2', 'githubio/css/fonts/ng-sans-600.woff2'],
    ['web/fonts/ng-sans-700.woff2', 'githubio/css/fonts/ng-sans-700.woff2'], ['web/fonts/ng-sans-900.woff2', 'githubio/css/fonts/ng-sans-900.woff2'],
    ['web/fonts/OFL-Onest.txt', 'githubio/css/fonts/OFL-Onest.txt']];
// pre-release number comes from the app layer (twitchng.js: PRE = true, PRE_N = '02'), the one place to bump per build;
// null = release build (PRE = false)
function ngPreRelease() {
    const s = fs.readFileSync(path.join(BRAND_DIR, 'web', 'twitchng.js'), 'utf8');
    if (!/\bPRE\s*=\s*true\b/.test(s)) return null;
    const m = /\bPRE_N\s*=\s*'(\d*)'/.exec(s);
    return m ? m[1] : '';
}
// LG appinfo spec: icon 80x80, largeIcon 130x130 (same design, opaque, >= 5 px padding), splash 1920x1080;
// brand/twitchng/variants/<L3|L4|A|B|C>/ (icon.png 512 = master, empty.png = the app's empty-screen banner image)
const NG_ASSETS = [['icon-80.png', 'assets/icon.png'], ['icon-130.png', 'assets/largeIcon.png'], ['splash.png', 'assets/splash.png']];
const NG_EMPTY = ['empty.png', 'githubio/images/twitchng-empty.png'];
const NG_PRUNE = ['githubio/images/bitcoin.png', 'githubio/images/paypal.png',      // donation artwork of the original project
    // + artwork of the original project's web site, store listings and Android build that the TV app never loads (its 404
    // images are data: URIs in main.js, smarthub.json is a Samsung Smart Hub feed): ~13 MB unpacked, ~4.6 MB of the IPK.
    // Build check (unusedRefs): none of these names may appear in a shipped text file, else the build stops.
    'githubio/images/icon_512.png', 'githubio/images/icon_black_round_corner.png', 'githubio/images/icon_black.png',
    'githubio/images/banner_test.png', 'githubio/images/banner_store.png', 'githubio/images/banner_store_500.png',
    'githubio/images/icon_circle_debug.png', 'githubio/images/icon_circle.png', 'githubio/images/w_90d.png',
    'githubio/images/icon_512_yelow.png', 'githubio/images/icon_yelow.png', 'githubio/images/joy.png',
    'githubio/images/free-banner-background.jpg', 'githubio/images/free-banner-background-1639360.jpg', 'githubio/images/temp.mp4',
    'githubio/images/404_game.png', 'githubio/images/404_video.png', 'githubio/images/404_logo.png', 'githubio/images/refresh.png',
    'githubio/json/smarthub.json', 'githubio/images/games.png', 'githubio/images/add_user.png'];
// index.html: analytics of the original project (Firebase / gtag -> its Google Analytics property) + its preconnects
const NG_INDEX_DROP = [
    { what: 'Firebase + Google Analytics tags', n: 3, re: /<script\b[^>]*\bsrc\s*=\s*['"]https:\/\/www\.(?:gstatic\.com\/firebasejs|googletagmanager\.com)\/[^'"]*['"][^>]*>\s*<\/script>/gi },
    { what: 'dns-prefetch / preconnect to the original project site', n: 2, re: /<link\b[^>]*\brel\s*=\s*['"](?:dns-prefetch|preconnect)['"][^>]*\bhref\s*=\s*['"]https:\/\/fgl27\.github\.io\/?['"][^>]*>/gi }
];
const NG_TAG_RE_G = /<script\b(?=[^>]*\bsrc\s*=\s*['"][^'"]*(?:twitchng|ng-ui|ng-input|ng-player|ng-browse|ng-settings|ng-shell)\.js(?:\?[^'"]*)?['"])[^>]*>\s*<\/script>/gi;
const NG_LINK_RE_G = /<link\b(?=[^>]*\bhref\s*=\s*['"][^'"]*(?:twitchng|ng-ui|ng-app|ng-player|ng-icons)\.css(?:\?[^'"]*)?['"])[^>]*>/gi;
// main.js (minified bundled web app) - exact strings, each must occur exactly `n` times; T = app name (--title)
const NG_GATE = 'window.TwitchNG&&TwitchNG.';
function ngMain(T) {
    return [
    { what: 'speed menu: VOD + clips only (no speed in live / PP / multi on this TV)', n: 1,
        from: 'ShowInLive:!0,ShowInVod:!0,ShowInClip:!0,ShowInPP:!0,ShowInMulti:!0,ShowInChat:!1,ShowInAudio:!1,ShowInAudioPP:!1,ShowInAudioMulti:!1,ShowInPreview:!1,ShowInStay:!1,icons:"speedometer"',
        to: 'ShowInLive:!1,ShowInVod:!0,ShowInClip:!0,ShowInPP:!1,ShowInMulti:!1,ShowInChat:!1,ShowInAudio:!1,ShowInAudioPP:!1,ShowInAudioMulti:!1,ShowInPreview:!1,ShowInStay:!1,icons:"speedometer"' },
    { what: 'speed menu: 0.25 0.5 0.75 1 1.25 1.5 2 (1x stays index 3 = defaultValue / Play_CurrentSpeed reset)', n: 1,
        from: 'values:[.25,.5,.75,1,1.05,1.1,1.15,1.2,1.25,1.5,1.75,2,2.25,2.5,2.75,3,3.25,3.5,3.75,4,5,6,7,8],defaultValue:3',
        to: 'values:[.25,.5,.75,1,1.25,1.5,2],defaultValue:3' },
    { what: 'app name en (exit dialog)', n: 1, from: 'exit the SmartTV Client for Twitch?', to: 'exit ' + T + '?' },
    { what: 'app name en/fr', n: 2, from: 'SmartTV Client for Twitch', to: T },
    { what: 'app name es (exit dialog)', n: 1, from: 'del Cliente SmartTV para Twitch', to: 'de ' + T },
    { what: 'app name es/pt', n: 3, from: 'Cliente SmartTV para Twitch', to: T },
    { what: 'app name ru/uk', n: 3, from: 'SmartTV Client \u0434\u043b\u044f Twitch', to: T },
    { what: 'app name tr (exit dialog)', n: 1, from: 'Twitch i\u00e7in SmartTV \u0130stemcisinden', to: T + ' uygulamas\u0131ndan' },
    { what: 'app name tr', n: 1, from: 'Twitch i\u00e7in SmartTV \u0130stemcisi', to: T },
    { what: 'default focus style: purple border + watched bar (Settings > style "Default")', n: 1,
        from: '=[["rgba(0,0,0,1)","rgba(255,255,255,1)","rgba(235,235,235,1)","rgba(195,0,0,1)"],[],',
        to: '=[["rgba(0,0,0,1)","rgba(255,255,255,1)","rgba(145,70,255,1)","rgba(145,70,255,1)"],[],' },
    // ---- standalone app (1.0.0): no identity, update channel, contact / donation links or remote images of the original project
    { what: 'About: this app (TwitchNG.aboutHtml: version, platform, run time, license + no-warranty notice)', n: 1,
        from: 'r("dialog_about_text",lh+a+c+Wf+sg+"</div>"+c+\'<span id="about_runningtime"></span>\'+rh)',
        to: 'r("dialog_about_text",' + NG_GATE + 'aboutHtml?TwitchNG.aboutHtml(ua):lh+a+c+Wf+sg+"</div>"+c+\'<span id="about_runningtime"></span>\'+rh)' },
    { what: 'update dialog: What\'s new of this app instead of the original version / changelog', n: 1,
        from: 'r("update_dialog_text",e+="</div>")', to: 'r("update_dialog_text",' + NG_GATE + 'newsHtml?TwitchNG.newsHtml():e+="</div>")' },
    { what: 'changelog view: What\'s new of this app', n: 1,
        from: 'r("dialog_changelod_text",t+Xf+pa+"</div></div>")', to: 'r("dialog_changelod_text",' + NG_GATE + 'newsHtml?TwitchNG.newsHtml(pa):t+Xf+pa+"</div></div>")' },
    { what: 'side menu: "What\'s new" instead of "Updates & Changelog"', n: 1,
        from: 'r("side_panel_movel_new_14",p+Ju)', to: 'r("side_panel_movel_new_14",p+(' + NG_GATE + 'newsLabel?TwitchNG.newsLabel(Ju):Ju))' },
    { what: 'no update check (update dialog button)', n: 1, from: 'function xj(){ZC=!0,', to: 'function xj(){if(window.TwitchNG)return;ZC=!0,' },
    { what: 'settings: no "Updates" section', n: 1,
        from: '+cQ("update_settings",[wi],nc,null))', to: '+(window.TwitchNG?"":cQ("update_settings",[wi],nc,null)))' },
    { what: 'sign-in help: this app\'s source link (--source-url) or none', n: 1,
        from: 'Ua=_h("https://github.com/fgl27/SmartTwitchTV#authorization",Ua,!0)',
        to: 'Ua=' + NG_GATE + 'authHelp?TwitchNG.authHelp(Ua,_h):_h("https://github.com/fgl27/SmartTwitchTV#authorization",Ua,!0)' },
    { what: 'empty-screen banner image: local file (was loaded from the original project site)', n: 1,
        from: 'image:"https://fgl27.github.io/SmartTwitchTV/apk/app/src/main/res/mipmap-nodpi/ic_splash.png"', to: 'image:"' + NG_EMPTY[1] + '"' },
    { what: 'proxy info: TTV LOL home page instead of its donation page', n: 1, from: 'gh("https://ttv.lol/donate")', to: 'gh("https://ttv.lol")' },
    { what: 'icon-font check fallback: reload the local stylesheet (was the copy on the original project site)', n: 1,
        from: '"https://fgl27.github.io/SmartTwitchTV/release/githubio/css/icons.min.css"', to: '"githubio/css/icons.min.css"' },
    // ---- Russian copy (pre-release 06; owner: fix the Russian texts freely): typos and cut words of the bundled translation
    { what: 'side menu: "About" label from the app layer (ru: "About the app"; the shared word U also titles a channel description)', n: 1,
        from: 'r("side_panel_movel_new_11",p+U)', to: 'r("side_panel_movel_new_11",p+(' + NG_GATE + 'aboutLabel?TwitchNG.aboutLabel(U):U))' },
    { what: 'ru: typo ("Uzherzhivayte") in the live feed refresh hint; lower case after "Refresh:"', n: 1, from: 'ho="\u0423\u0436\u0435\u0440\u0436\u0438\u0432\u0430\u0439\u0442\u0435 \u0432\u0432\u0435\u0440\u0445"', to: 'ho="\u0443\u0434\u0435\u0440\u0436\u0438\u0432\u0430\u0439\u0442\u0435 \u0432\u0432\u0435\u0440\u0445"' },
    { what: 'ru: typo ("Vrmemya") in "wait time"', n: 1, from: 'ru="\u0412\u0440\u043c\u0435\u043c\u044f \u043e\u0436\u0438\u0434\u0430\u043d\u0438\u044f"', to: 'ru="\u0412\u0440\u0435\u043c\u044f \u043e\u0436\u0438\u0434\u0430\u043d\u0438\u044f"' },
    { what: 'ru: refresh hint in full words ("Refresh: hold OK", was the cut "Uderzh.")', n: 1, from: 'vt="\u0423\u0434\u0435\u0440\u0436. \u041e\u041a"', to: 'vt="\u0443\u0434\u0435\u0440\u0436\u0438\u0432\u0430\u0439\u0442\u0435 \u041e\u041a"' },
    { what: 'ru: card options hint in full words ("Options: hold left")', n: 1, from: 'hs="\u0423\u0434\u0435\u0440\u0436. \u0432\u043b\u0435\u0432\u043e \u0434\u043b\u044f \u0434\u043e\u043f. \u043e\u043f\u0446\u0438\u0439"', to: 'hs="\u041e\u043f\u0446\u0438\u0438: \u0443\u0434\u0435\u0440\u0436\u0438\u0432\u0430\u0439\u0442\u0435 \u0432\u043b\u0435\u0432\u043e"' },
    { what: 'ru: live feed title "Now live" (was the cut "Akt. kanaly")', n: 1, from: 'qi="\u0410\u043a\u0442. \u043a\u0430\u043d\u0430\u043b\u044b"', to: 'qi="\u0421\u0435\u0439\u0447\u0430\u0441 \u0432 \u044d\u0444\u0438\u0440\u0435"' },
    { what: 'ru: Featured = "Recommended" (was "On the front page")', n: 1, from: 'jt="\u041d\u0430 \u0433\u043b\u0430\u0432\u043d\u043e\u0439 \u0441\u0442\u0440\u0430\u043d\u0438\u0446\u0435"', to: 'jt="\u0420\u0435\u043a\u043e\u043c\u0435\u043d\u0434\u0443\u0435\u043c\u044b\u0435"' },
    { what: 'ru: month names in dates in the genitive, lower case (5 maya, was 5 Mai; clock, video / clip dates)', n: 1, from: 'bt=["\u042f\u043d\u0432","\u0424\u0435\u0432","\u041c\u0430\u0440","\u0410\u043f\u0440","\u041c\u0430\u0439","\u0418\u044e\u043d\u044c","\u0418\u044e\u043b\u044c","\u0410\u0432\u0433","\u0421\u0435\u043d","\u041e\u043a\u0442","\u041d\u043e\u044f","\u0414\u0435\u043a"]', to: 'bt=["\u044f\u043d\u0432","\u0444\u0435\u0432","\u043c\u0430\u0440","\u0430\u043f\u0440","\u043c\u0430\u044f","\u0438\u044e\u043d","\u0438\u044e\u043b","\u0430\u0432\u0433","\u0441\u0435\u043d","\u043e\u043a\u0442","\u043d\u043e\u044f","\u0434\u0435\u043a"]' },
    { what: 'ru: the About hint names the menu entry by its new label', n: 1, from: '\u043d\u0430 \u0431\u043e\u043a\u043e\u0432\u043e\u0439 \u043f\u0430\u043d\u0435\u043b\u0438 \u043d\u0430\u0436\u043c\u0438\u0442\u0435 \u041e\u043f\u0438\u0441\u0430\u043d\u0438\u0435"', to: '\u043d\u0430 \u0431\u043e\u043a\u043e\u0432\u043e\u0439 \u043f\u0430\u043d\u0435\u043b\u0438 \u043d\u0430\u0436\u043c\u0438\u0442\u0435 \u00ab\u041e \u043f\u0440\u0438\u043b\u043e\u0436\u0435\u043d\u0438\u0438\u00bb"' },
    { what: 'ru: settings entry, spaces after the commas ("Interface settings, color style, ...")', n: 1, from: '"\u041d\u0430\u0441\u0442\u0440\u043e\u0439\u043a\u0430 \u0438\u043d\u0442\u0435\u0440\u0444\u0435\u0439\u0441\u0430,\u0446\u0432\u0435\u0442\u043e\u0432\u043e\u0439 \u0441\u0442\u0438\u043b\u044c,\u0430\u043d\u0438\u043c\u0430\u0446\u0438\u044f \u0438 \u0442.\u043f."', to: '"\u041d\u0430\u0441\u0442\u0440\u043e\u0439\u043a\u0430 \u0438\u043d\u0442\u0435\u0440\u0444\u0435\u0439\u0441\u0430, \u0446\u0432\u0435\u0442\u043e\u0432\u043e\u0439 \u0441\u0442\u0438\u043b\u044c, \u0430\u043d\u0438\u043c\u0430\u0446\u0438\u044f \u0438 \u0442. \u043f."' },
    { what: 'ru: settings entry, spaces after the commas ("Content settings, sorting, ...")', n: 1, from: '"\u041d\u0430\u0441\u0442\u0440\u043e\u0439\u043a\u0430 \u043a\u043e\u043d\u0442\u0435\u043d\u0442\u0430,\u0441\u043e\u0440\u0442\u0438\u0440\u043e\u0432\u043a\u0430,\u0430\u0432\u0442\u043e\u043e\u0431\u043d\u043e\u0432\u043b\u0435\u043d\u0438\u0435,\u0442\u0430\u0439\u043c-\u0430\u0443\u0442\u044b \u0438 \u0442.\u043f."', to: '"\u041d\u0430\u0441\u0442\u0440\u043e\u0439\u043a\u0430 \u043a\u043e\u043d\u0442\u0435\u043d\u0442\u0430, \u0441\u043e\u0440\u0442\u0438\u0440\u043e\u0432\u043a\u0430, \u0430\u0432\u0442\u043e\u043e\u0431\u043d\u043e\u0432\u043b\u0435\u043d\u0438\u0435, \u0442\u0430\u0439\u043c-\u0430\u0443\u0442\u044b \u0438 \u0442. \u043f."' },
    { what: 'ru: settings entry in sentence case ("Sync, backup and restore")', n: 1, from: '"\u0421\u0438\u043d\u0445\u0440\u043e\u043d\u0438\u0437\u0430\u0446\u0438\u044f, \u0420\u0435\u0437\u0435\u0440\u0432\u043d\u043e\u0435 \u043a\u043e\u043f\u0438\u0440\u043e\u0432\u0430\u043d\u0438\u0435 \u0438 \u0412\u043e\u0441\u0441\u0442\u0430\u043d\u043e\u0432\u043b\u0435\u043d\u0438\u0435"', to: '"\u0421\u0438\u043d\u0445\u0440\u043e\u043d\u0438\u0437\u0430\u0446\u0438\u044f, \u0440\u0435\u0437\u0435\u0440\u0432\u043d\u043e\u0435 \u043a\u043e\u043f\u0438\u0440\u043e\u0432\u0430\u043d\u0438\u0435 \u0438 \u0432\u043e\u0441\u0441\u0442\u0430\u043d\u043e\u0432\u043b\u0435\u043d\u0438\u0435"' },
    { what: 'ru: settings entry in sentence case ("Video start dialog")', n: 1, from: '"\u0414\u0438\u0430\u043b\u043e\u0433 \u0437\u0430\u043f\u0443\u0441\u043a\u0430 \u0412\u0438\u0434\u0435\u043e"', to: '"\u0414\u0438\u0430\u043b\u043e\u0433 \u0437\u0430\u043f\u0443\u0441\u043a\u0430 \u0432\u0438\u0434\u0435\u043e"' },
    { what: 'ru: hide-title summary (was a comma list without spaces)', n: 1, from: '"\u0426\u0435\u043d\u0442\u0440\u0430\u043b\u044c\u043d\u044b\u0439 \u0437\u0430\u0433\u043e\u043b\u043e\u0432\u043e\u043a,\u041f\u0440\u044f\u043c\u0430\u044f \u0442\u0440\u0430\u043d\u0441\u043b\u044f\u0446\u0438\u044f,\u041a\u043b\u0438\u043f,\u041d\u0430\u0441\u0442\u0440\u043e\u0439\u043a\u0438 \u0438 \u0442.\u0434."', to: '"\u0417\u0430\u0433\u043e\u043b\u043e\u0432\u043e\u043a \u044d\u043a\u0440\u0430\u043d\u0430 \u043f\u043e \u0446\u0435\u043d\u0442\u0440\u0443: \u00ab\u0412 \u044d\u0444\u0438\u0440\u0435\u00bb, \u00ab\u041a\u043b\u0438\u043f\u044b\u00bb, \u00ab\u041d\u0430\u0441\u0442\u0440\u043e\u0439\u043a\u0438\u00bb \u0438 \u0442. \u0434."' },
    { what: 'ru: controls help, media keys list with spaces ("play, pause, stop, seek")', n: 1, from: '(\u043f\u043b\u0435\u0439,\u043f\u0430\u0443\u0437\u0430,\u0441\u0442\u043e\u043f,\u043f\u0435\u0440\u0435\u043c\u043e\u0442\u043a\u0430 \u0438 \u0442.\u0434.)', to: '(\u0432\u043e\u0441\u043f\u0440\u043e\u0438\u0437\u0432\u0435\u0434\u0435\u043d\u0438\u0435, \u043f\u0430\u0443\u0437\u0430, \u0441\u0442\u043e\u043f, \u043f\u0435\u0440\u0435\u043c\u043e\u0442\u043a\u0430 \u0438 \u0442. \u0434.)' },
    { what: 'ru: "mature content" = "content for adults" (was the literal "zrelyi"), entry', n: 1, from: '"\u0417\u0440\u0435\u043b\u044b\u0439 \u043a\u043e\u043d\u0442\u0435\u043d\u0442"', to: '"\u041a\u043e\u043d\u0442\u0435\u043d\u0442 \u0434\u043b\u044f \u0432\u0437\u0440\u043e\u0441\u043b\u044b\u0445"' },
    { what: 'ru: "mature content", disabled', n: 1, from: '"\u0417\u0440\u0435\u043b\u044b\u0439 \u043a\u043e\u043d\u0442\u0435\u043d\u0442 \u043e\u0442\u043a\u043b\u044e\u0447\u0451\u043d"', to: '"\u041a\u043e\u043d\u0442\u0435\u043d\u0442 \u0434\u043b\u044f \u0432\u0437\u0440\u043e\u0441\u043b\u044b\u0445 \u043e\u0442\u043a\u043b\u044e\u0447\u0451\u043d"' },
    { what: 'ru: "mature content", enabled', n: 1, from: '"\u0417\u0440\u0435\u043b\u044b\u0439 \u043a\u043e\u043d\u0442\u0435\u043d\u0442 \u0432\u043a\u043b\u044e\u0447\u0451\u043d, \u0441\u0442\u0430\u0440\u044b\u0439 \u043f\u0430\u0440\u043e\u043b\u044c \u0443\u0434\u0430\u043b\u0451\u043d"', to: '"\u041a\u043e\u043d\u0442\u0435\u043d\u0442 \u0434\u043b\u044f \u0432\u0437\u0440\u043e\u0441\u043b\u044b\u0445 \u0432\u043a\u043b\u044e\u0447\u0451\u043d, \u0441\u0442\u0430\u0440\u044b\u0439 \u043f\u0430\u0440\u043e\u043b\u044c \u0443\u0434\u0430\u043b\u0451\u043d"' },
    { what: 'ru: "mature content", summary (also the "pomechyonnye" typo)', n: 1, from: '"\u041a\u043e\u0433\u0434\u0430 \u043e\u0442\u043a\u043b\u044e\u0447\u0435\u043d\u043e, \u043f\u0440\u0438\u043b\u043e\u0436\u0435\u043d\u0438\u0435 \u0431\u0443\u0434\u0435\u0442 \u0431\u043b\u043e\u043a\u0438\u0440\u043e\u0432\u0430\u0442\u044c \u0432\u0435\u0441\u044c \u043a\u043e\u043d\u0442\u0435\u043d\u0442, \u043f\u043e\u043c\u0435\u0447\u0435\u043d\u043d\u044b\u0439 \u043a\u0430\u043a \u0437\u0440\u0435\u043b\u044b\u0439, \u0432\u043a\u043b\u044e\u0447\u0430\u044f \u043a\u043e\u043d\u0442\u0435\u043d\u0442 \u0438\u0437 \u043f\u043e\u0434\u043f\u0438\u0441\u043e\u043a, \u043f\u0440\u044f\u043c\u044b\u0435 \u0442\u0440\u0430\u043d\u0441\u043b\u044f\u0446\u0438\u0438, \u043f\u043e\u043c\u0435\u0447\u0451\u043d\u043d\u044b\u0435 \u043a\u0430\u043a \u0437\u0440\u0435\u043b\u044b\u0435, \u0438 \u0432\u0435\u0441\u044c \u043a\u043e\u043d\u0442\u0435\u043d\u0442 \u0438\u0437 \u0440\u0430\u0437\u0434\u0435\u043b\u043e\u0432 \u043a\u043b\u0438\u043f\u043e\u0432 \u0438 VOD"', to: '"\u041a\u043e\u0433\u0434\u0430 \u043e\u0442\u043a\u043b\u044e\u0447\u0435\u043d\u043e, \u043f\u0440\u0438\u043b\u043e\u0436\u0435\u043d\u0438\u0435 \u0431\u043b\u043e\u043a\u0438\u0440\u0443\u0435\u0442 \u0432\u0435\u0441\u044c \u043a\u043e\u043d\u0442\u0435\u043d\u0442 \u0441 \u043f\u043e\u043c\u0435\u0442\u043a\u043e\u0439 \u00ab\u0434\u043b\u044f \u0432\u0437\u0440\u043e\u0441\u043b\u044b\u0445\u00bb, \u0432\u043a\u043b\u044e\u0447\u0430\u044f \u043f\u043e\u0434\u043f\u0438\u0441\u043a\u0438 \u0438 \u043f\u0440\u044f\u043c\u044b\u0435 \u0442\u0440\u0430\u043d\u0441\u043b\u044f\u0446\u0438\u0438 \u0441 \u0442\u0430\u043a\u043e\u0439 \u043f\u043e\u043c\u0435\u0442\u043a\u043e\u0439, \u0430 \u0442\u0430\u043a\u0436\u0435 \u0432\u0441\u0435 \u043a\u043b\u0438\u043f\u044b \u0438 \u0432\u0438\u0434\u0435\u043e (VOD)"' },
    { what: 'ru: "mature content", no password', n: 1, from: '"\u041d\u0435\u0442 \u0438\u0437\u043c\u0435\u043d\u0435\u043d\u0438\u0439 \u0432 \u0437\u0440\u0435\u043b\u043e\u043c \u043a\u043e\u043d\u0442\u0435\u043d\u0442\u0435 \u0438\u0437-\u0437\u0430 \u043e\u0442\u0441\u0443\u0442\u0441\u0442\u0432\u0443\u044e\u0449\u0435\u0433\u043e \u043f\u0430\u0440\u043e\u043b\u044f"', to: '"\u041d\u0430\u0441\u0442\u0440\u043e\u0439\u043a\u0430 \u043a\u043e\u043d\u0442\u0435\u043d\u0442\u0430 \u0434\u043b\u044f \u0432\u0437\u0440\u043e\u0441\u043b\u044b\u0445 \u043d\u0435 \u0438\u0437\u043c\u0435\u043d\u0435\u043d\u0430: \u043d\u0435\u0442 \u043f\u0430\u0440\u043e\u043b\u044f"' },
    { what: 'ru: "mature content", password protection', n: 1, from: '"\u0417\u0430\u0449\u0438\u0442\u0438\u0442\u044c \u0438\u0437\u043c\u0435\u043d\u0435\u043d\u0438\u044f \u0437\u0440\u0435\u043b\u043e\u0433\u043e \u043a\u043e\u043d\u0442\u0435\u043d\u0442\u0430 \u043f\u0430\u0440\u043e\u043b\u0435\u043c"', to: '"\u0417\u0430\u0449\u0438\u0449\u0430\u0442\u044c \u043d\u0430\u0441\u0442\u0440\u043e\u0439\u043a\u0443 \u043a\u043e\u043d\u0442\u0435\u043d\u0442\u0430 \u0434\u043b\u044f \u0432\u0437\u0440\u043e\u0441\u043b\u044b\u0445 \u043f\u0430\u0440\u043e\u043b\u0435\u043c"' },
    { what: 'ru: "mature content", set password', n: 1, from: '"\u0423\u0441\u0442\u0430\u043d\u043e\u0432\u0438\u0442\u0435 \u043f\u0430\u0440\u043e\u043b\u044c \u0438 \u043d\u0430\u0436\u043c\u0438\u0442\u0435 \u041f\u043e\u0434\u0442\u0432\u0435\u0440\u0434\u0438\u0442\u044c, \u0432\u044b\u0445\u043e\u0434 \u0441\u0431\u0440\u043e\u0441\u0438\u0442 \u043d\u0430\u0441\u0442\u0440\u043e\u0439\u043a\u0438 \u0437\u0440\u0435\u043b\u043e\u0433\u043e \u043a\u043e\u043d\u0442\u0435\u043d\u0442\u0430"', to: '"\u0423\u0441\u0442\u0430\u043d\u043e\u0432\u0438\u0442\u0435 \u043f\u0430\u0440\u043e\u043b\u044c \u0438 \u043d\u0430\u0436\u043c\u0438\u0442\u0435 \u00ab\u041f\u043e\u0434\u0442\u0432\u0435\u0440\u0434\u0438\u0442\u044c\u00bb; \u0432\u044b\u0445\u043e\u0434 \u0441\u0431\u0440\u043e\u0441\u0438\u0442 \u043d\u0430\u0441\u0442\u0440\u043e\u0439\u043a\u0443 \u043a\u043e\u043d\u0442\u0435\u043d\u0442\u0430 \u0434\u043b\u044f \u0432\u0437\u0440\u043e\u0441\u043b\u044b\u0445"' },
    { what: 'ru: "mature content", enter password', n: 1, from: '"\u0412\u0432\u0435\u0434\u0438\u0442\u0435 \u0441\u043e\u0445\u0440\u0430\u043d\u0451\u043d\u043d\u044b\u0439 \u043f\u0430\u0440\u043e\u043b\u044c \u0438 \u043d\u0430\u0436\u043c\u0438\u0442\u0435 \u041f\u043e\u0434\u0442\u0432\u0435\u0440\u0434\u0438\u0442\u044c, \u0432\u044b\u0445\u043e\u0434 \u0441\u0431\u0440\u043e\u0441\u0438\u0442 \u043d\u0430\u0441\u0442\u0440\u043e\u0439\u043a\u0438 \u0437\u0440\u0435\u043b\u043e\u0433\u043e \u043a\u043e\u043d\u0442\u0435\u043d\u0442\u0430"', to: '"\u0412\u0432\u0435\u0434\u0438\u0442\u0435 \u0441\u043e\u0445\u0440\u0430\u043d\u0451\u043d\u043d\u044b\u0439 \u043f\u0430\u0440\u043e\u043b\u044c \u0438 \u043d\u0430\u0436\u043c\u0438\u0442\u0435 \u00ab\u041f\u043e\u0434\u0442\u0432\u0435\u0440\u0434\u0438\u0442\u044c\u00bb; \u0432\u044b\u0445\u043e\u0434 \u0441\u0431\u0440\u043e\u0441\u0438\u0442 \u043d\u0430\u0441\u0442\u0440\u043e\u0439\u043a\u0443 \u043a\u043e\u043d\u0442\u0435\u043d\u0442\u0430 \u0434\u043b\u044f \u0432\u0437\u0440\u043e\u0441\u043b\u044b\u0445"' },
    // ---- Quality label null-guards (prevents "undefined + undefined" = "NaN" -> "ИсточникNaN" in webOS)
    { what: 'quality label null-guard 1 (s[u])', n: 1,
        from: 's[u].id=s[u].id+s[u].band+s[u].codec;',
        to: 's[u].id=s[u].id+(s[u].band||"")+(s[u].codec||"");' },
    { what: 'quality label null-guard 2 (I.qualities[1])', n: 1,
        from: 'I.qualities[1].id.replace("source",Wi)+I.qualities[1].band+I.qualities[1].codec:',
        to: 'I.qualities[1].id.replace("source",Wi)+(I.qualities[1].band||"")+(I.qualities[1].codec||""):' },
    { what: 'quality label null-guard 3 (I.qualities[I.qualityIndex])', n: 1,
        from: 'w(I.quality,"Auto")?"":I.qualities[I.qualityIndex].band+I.qualities[I.qualityIndex].codec',
        to: 'w(I.quality,"Auto")?"":(I.qualities[I.qualityIndex].band||"")+(I.qualities[I.qualityIndex].codec||"")' },
    { what: 'quality label null-guard 4 (KL[1])', n: 1,
        from: 'KL[1].id.replace("source",Wi)+KL[1].band+KL[1].codec:',
        to: 'KL[1].id.replace("source",Wi)+(KL[1].band||"")+(KL[1].codec||""):' },
    { what: 'quality label null-guard 5 (KL[WL])', n: 1,
        from: 'w(QL,"Auto")?"":KL[WL].band+KL[WL].codec',
        to: 'w(QL,"Auto")?"":(KL[WL].band||"")+(KL[WL].codec||"")' },
    // ---- Russian copy polish: missing leading space in Controls Help suffix and redundant "это."
    { what: 'ru: controls help suffix leading space (fixes D-PadВверх/Внизили, кнопка 3или, вправоили, клипы)или)', n: 1,
        from: 'uh="\u0438\u043b\u0438 \u0432 \u043d\u0438\u0436\u043d\u0438\u0445 \u044d\u043b\u0435\u043c\u0435\u043d\u0442\u0430\u0445 ',
        to: 'uh=" \u0438\u043b\u0438 \u0432 \u043d\u0438\u0436\u043d\u0438\u0445 \u044d\u043b\u0435\u043c\u0435\u043d\u0442\u0430\u0445 ' },
    { what: 'ru: close dialog hint ("чтобы закрыть это." -> "чтобы закрыть")', n: 1,
        from: 'ua="\u041d\u0430\u0436\u043c\u0438\u0442\u0435 \u041e\u041a \u0438\u043b\u0438 \u043d\u0430\u0437\u0430\u0434, \u0447\u0442\u043e\u0431\u044b \u0437\u0430\u043a\u0440\u044b\u0442\u044c \u044d\u0442\u043e."',
        to: 'ua="\u041d\u0430\u0436\u043c\u0438\u0442\u0435 \u041e\u041a \u0438\u043b\u0438 \u043d\u0430\u0437\u0430\u0434, \u0447\u0442\u043e\u0431\u044b \u0437\u0430\u043a\u0440\u044b\u0442\u044c"' },
    { what: 'ru: close dialog hint 2 ("чтобы закрыть это." -> "чтобы закрыть")', n: 1,
        from: 'ca="\u041d\u0430\u0436\u043c\u0438\u0442\u0435 \u043d\u0430\u0437\u0430\u0434, \u0447\u0442\u043e\u0431\u044b \u0437\u0430\u043a\u0440\u044b\u0442\u044c \u044d\u0442\u043e."',
        to: 'ca="\u041d\u0430\u0436\u043c\u0438\u0442\u0435 \u043d\u0430\u0437\u0430\u0434, \u0447\u0442\u043e\u0431\u044b \u0437\u0430\u043a\u0440\u044b\u0442\u044c"' },
    // ---- Lifecycle notification hooks for self-owned app shell (ng-shell.js)
    { what: 'ng-shell hook: Screens_loadDataSuccessFinish (H9)', n: 1,
        from: 'function H9(e){',
        to: 'function H9(e){setTimeout(function(){if(window.NgShell&&NgShell.onData)try{NgShell.onData(e)}catch(x){}},0);' },
    { what: 'ng-shell hook: Screens_loadDataError (E9)', n: 1,
        from: 'function E9(e){',
        to: 'function E9(e){setTimeout(function(){if(window.NgShell&&NgShell.onData)try{NgShell.onData(e)}catch(x){}},0);' },
    { what: 'ng-shell hook: ChannelContent render (Db)', n: 1,
        from: 'function Db(){',
        to: 'function Db(){setTimeout(function(){if(window.NgShell&&NgShell.onChannel)try{NgShell.onChannel()}catch(x){}},0);' },
    { what: 'ng-shell hook: ChannelContent follow state (Tb)', n: 1,
        from: 'function Tb(){',
        to: 'function Tb(){setTimeout(function(){if(window.NgShell&&NgShell.onChannel)try{NgShell.onChannel()}catch(x){}},0);' },
    { what: 'ng-shell hook: Game follow state (bH)', n: 1,
        from: 'function bH(){',
        to: 'function bH(){setTimeout(function(){if(window.NgShell&&NgShell.onGameFollow)try{NgShell.onGameFollow(!!pH)}catch(x){}},0);' },
    { what: 'ng-shell hook: Device auth code received (Ig)', n: 1,
        from: 'function Ig(e){var a,t;',
        to: 'function Ig(e){var a,t;if(200===e.status)try{var _ngd=JSON.parse(e.responseText);if(_ngd&&_ngd.user_code){if(window.TwitchNGCore)TwitchNGCore._auth={code:_ngd.user_code,uri:_ngd.verification_uri};if(window.NgShell&&NgShell.onAuthCode)NgShell.onAuthCode(_ngd.user_code,_ngd.verification_uri)}}catch(x){}' },
    { what: 'ng-shell hook: Player exit cleanup (fO)', n: 1,
        from: 'function fO(){',
        to: 'function fO(){setTimeout(function(){try{if(window.NgPlayer&&NgPlayer.close)NgPlayer.close();if(window.NgShell&&NgShell.onReturnFromPlayer)NgShell.onReturnFromPlayer()}catch(x){}},0);' },
    { what: 'ng-player hook: Stream start notification (W7)', n: 1,
        from: 'function W7(e,a,t,i,n,o){',
        to: 'function W7(e,a,t,i,n,o){setTimeout(function(){try{if(window.NgPlayer&&NgPlayer.onStreamStart)NgPlayer.onStreamStart(e,a)}catch(x){}},0);' },
    { what: 'ng-shell perf: suppress hidden legacy #screens_holder remote images & twemoji when #ng_app owns the viewport', n: 1,
        from: 'a.innerHTML=M[e].tempHtml.join("")',
        to: 'a.innerHTML=(window.NgShell&&NgShell.isActive&&NgShell.isActive())?M[e].tempHtml.join("").replace(/src="https?:\\/\\/[^"]*"/gi,\'src="data:image/gif;base64,R0lGODlhAQABAIAAAAAAAP///yH5BAEAAAAALAAAAAABAAEAAAIBRAA7"\'):M[e].tempHtml.join("")' },
    // ---- Direct core bridge (window.TwitchNGCore) for self-owned cinema player (ng-player.js) & app shell (ng-shell.js)
    { what: 'expose window.TwitchNGCore bridge for ng-player.js and ng-shell.js', n: 1,
        from: 'Screens_PlaybackTimeSetVodDuration:uH};e.smartTwitchTV=cS',
        to: 'Screens_PlaybackTimeSetVodDuration:uH};e.TwitchNGCore={' +
            '_auth:null,' +
            'SCREENS:{live:_S,users:gS,featured:vS,games:bS,vod:yS,clip:wS,userLive:kS,userGames:AS,userVod:xS,userChannels:SS,' +
            'searchGames:CS,searchLive:jS,searchChannels:IS,channelContent:VS,channelVod:PS,channelClip:MS,addUser:zS,' +
            'aGame:OS,aGameVod:TS,aGameClip:DS,histLive:ES,histVod:BS,histClip:qS,blocked:NS,searchVod:GS},' +
            'isScene1Visible:function(){try{return!!Gj()}catch(x){return!1}},' +
            'isScene2Visible:function(){try{return!!Jj()}catch(x){return!1}},' +
            'isWelcomeVisible:function(){try{var el=document.getElementById("welcome_dialog");return!!(el&&!el.classList.contains("hide")&&el.style.display!=="none")}catch(x){return!1}},' +
            'isNativeBlockingModal:function(){try{var ids=["backup_dialog","dialog_codecs","dialog_settings","yes_no_dialog"],i,el;for(i=0;i<ids.length;i++){el=document.getElementById(ids[i]);if(el&&!el.classList.contains("hide")&&el.style.display!=="none"){var cs=window.getComputedStyle?getComputedStyle(el):null;if(!cs||(cs.display!=="none"&&cs.visibility!=="hidden"&&parseFloat(cs.opacity||"1")>0.05))return!0}}return!1}catch(x){return!1}},' +
            'isScreenOff:function(){try{return!!o5}catch(x){return!1}},' +
            'clearScreenOff:function(){try{s5();return!0}catch(x){return!1}},' +
            'isChatSendVisible:function(){try{var el=document.getElementById("chat_send");return!!(el&&!el.classList.contains("hide")&&el.style.display!=="none")}catch(x){return!1}},' +
            'getScreen:function(k){var sc=M&&M[k];if(!sc)return null;var items=[],keys=[],i,p,raw=sc.DataObj||{};' +
            'for(p in raw)if(Object.prototype.hasOwnProperty.call(raw,p))keys.push(p);' +
            'keys.sort(function(a,b){var x=a.split("_"),y=b.split("_");var r=(parseInt(x[0],10)||0)-(parseInt(y[0],10)||0);return r||((parseInt(x[1],10)||0)-(parseInt(y[1],10)||0))});' +
            'for(i=0;i<keys.length;i++)if(raw[keys[i]]&&Array.isArray(raw[keys[i]]))items.push({id:keys[i],data:raw[keys[i]]});' +
            'return{key:k,loading:!!sc.loadingData,ended:!!sc.dataEnded,empty:!!sc.emptyContent,status:!!sc.status,firstRunEnd:!!sc.FirstRunEnd,' +
            'screenType:sc.screenType,lastRefresh:sc.lastRefresh||0,periodPos:sc.periodPos||2,highlight:!!sc.highlight,itemsCount:items.length,items:items}},' +
            'loadScreen:function(k,force){try{d.Main_Go=k;var sc=M&&M[k];if(!sc)return!1;' +
            'if((k===PS||k===MS)&&sc.lastselectedChannel!==d.Main_selectedChannel_id){sc.lastselectedChannel=d.Main_selectedChannel_id;sc.OffSetPos=0;sc.extraoffset=0;sc.DataObj={};sc.status=!1;sc.FirstRunEnd=!1;sc.cursor=null;sc.dataEnded=!1;force=!0}' +
            'if((k===OS||k===TS||k===DS)&&sc.gameSelected_Id!==d.Main_gameSelected_id){sc.gameSelected_Id=d.Main_gameSelected_id;sc.gameSelected_name=d.Main_gameSelected;sc.DataObj={};sc.status=!1;sc.FirstRunEnd=!1;sc.cursor=null;sc.dataEnded=!1;sc.isReloadScreen=!0;force=!0}' +
            'if((k===CS||k===jS||k===IS||k===GS)&&sc.lastData!==d.Search_data){sc.lastData=d.Search_data;sc.DataObj={};sc.status=!1;sc.FirstRunEnd=!1;sc.cursor=null;sc.dataEnded=!1;force=!0}' +
            'if(!force&&sc.loadingData)return!0;' +
            'var hasItems=sc.DataObj&&Object.keys(sc.DataObj).length>0;' +
            'var fresh=!force&&sc.status&&sc.lastRefresh&&((new Date).getTime()-sc.lastRefresh<90000)&&hasItems;' +
            'if(force||!sc.status||!fresh){if(k===OS||k===TS||k===DS)sc.isReloadScreen=!0;z9(k);return!0}' +
            'if(window.NgShell&&NgShell.onData)setTimeout(function(){NgShell.onData(k)},0);return!0}catch(x){return!1}},' +
            'loadMore:function(k){try{var sc=M&&M[k];if(sc&&!sc.loadingData&&!sc.dataEnded){T9(k);return!0}}catch(x){}return!1},' +
            'setPeriod:function(k,pos){try{var sc=M&&M[k];if(!sc)return!1;sc.periodPos=pos;' +
            'if(k===wS)g("Clip_periodPos",pos);else if(k===yS)g("vod_periodPos",pos);else if(k===PS)g("ChannelVod_periodPos",pos);else if(k===MS)g("ChannelClip_periodPos",pos);else if(k===TS)g("AGameVod_periodPos",pos);else if(k===DS)g("AGameClip_periodPos",pos);' +
            'if(k===OS||k===TS||k===DS)sc.isReloadScreen=!0;z9(k);return!0}catch(x){return!1}},' +
            'setHighlight:function(k,on){try{var sc=M&&M[k];if(!sc)return!1;sc.highlight=!!on;' +
            'if(sc.highlightSTR)g(sc.highlightSTR,on?"true":"false");else if(k===yS)g("Vod_highlight",on?"true":"false");' +
            'if(k===OS||k===TS||k===DS)sc.isReloadScreen=!0;z9(k);return!0}catch(x){return!1}},' +
            'setSearchQuery:function(q){try{d.Search_data=String(q||"");return!0}catch(x){return!1}},' +
            'openChannel:function(info){try{if(!info)return!1;var cid=String(info.id||"");d.Main_selectedChannel=String(info.login||"");d.Main_selectedChannelDisplayname=String(info.displayName||info.login||"");' +
            'd.Main_selectedChannel_id=cid;d.Main_selectedChannelLogo=String(info.logo||"");d.Main_selectedChannelPartner=!!info.partner;' +
            'd.Main_Go=VS;kb();var ks=[PS,MS],i,sc;for(i=0;i<ks.length;i++){sc=M&&M[ks[i]];if(sc){sc.lastselectedChannel=cid;sc.OffSetPos=0;sc.extraoffset=0;sc.DataObj={};sc.status=!1;sc.FirstRunEnd=!1;sc.cursor=null;sc.dataEnded=!1}}' +
            'if(M&&M[PS])z9(PS);return!0}catch(x){return!1}},' +
            'getChannelInfo:function(){return{id:d.Main_selectedChannel_id||"",login:d.Main_selectedChannel||"",displayName:d.Main_selectedChannelDisplayname||"",' +
            'logo:d.Main_selectedChannelLogo||"",partner:!!d.Main_selectedChannelPartner,banner:typeof _b==="string"?_b:"",offlineImg:typeof hb==="string"?hb:"",' +
            'bio:typeof pb==="string"?pb:"",followers:typeof cb==="number"||typeof cb==="string"?cb:"",isFollowing:!!M_,live:db&&db.length?{id:db[0].id||"",game_name:db[0].game_name||"",title:db[0].title||"",viewer_count:db[0].viewer_count||0,raw:(W1&&W1.length?W1:oJ(db[0]))}:null}},' +
            'toggleChannelFollow:function(){try{if(Ug()){O_=!1;T_=d.Main_selectedChannel_id;(M_?ag:Z_)();return!0}}catch(x){}return!1},' +
            'openGame:function(id,name){try{var gid=String(id||""),gname=String(name||"");d.Main_gameSelected_id=gid;d.Main_gameSelected=gname;d.Main_OldGameSelected=gid;d.Main_Go=OS;fH();' +
            'var ks=[OS,TS,DS],i,sc;for(i=0;i<ks.length;i++){sc=M&&M[ks[i]];if(sc){sc.gameSelected_Id=gid;sc.gameSelected_name=gname;sc.DataObj={};sc.status=!1;sc.FirstRunEnd=!1;sc.cursor=null;sc.dataEnded=!1;sc.isReloadScreen=!0}}' +
            'if(M&&M[OS])z9(OS);return!0}catch(x){return!1}},' +
            'getGameFollow:function(){return!!pH},' +
            'toggleGameFollow:function(){try{if(Rg()){AH();return!0}}catch(x){}return!1},' +
            'playLive:function(data,screenName){try{if(!data)return!1;n3();s=data;I.data=data;d.Play_isHost=!1;Wj();W7("live",s[6],s[3],s[15],screenName||"Live");return!0}catch(x){return!1}},' +
            'playVod:function(data,screenName){try{if(!data)return!1;n3();s=data;d.Main_selectedChannelDisplayname=s[1];XH=s[2];I.data[3]=s[3]||"";ZH=I.data[3]?wt+ae+I.data[3]:"";KH=s[4];' +
            'if(s[16])I.data[18]=s[16];d.Main_selectedChannel=s[6];d.ChannelVod_vodId=s[7];QH=s[9];WH=s[10];oM=parseInt(s[11],10)||0;LP=!1;d.Main_selectedChannel_id=s[14];d.Main_selectedChannelLogo=(s[15]&&String(s[15]).indexOf("http")===0)?s[15]:"";' +
            'e3();W7("vod",s[6],s[3],s[9],screenName||"Vod");return!0}catch(x){return!1}},' +
            'playClip:function(data,screenName){try{if(!data)return!1;n3();RH=(s=data)[0];oM=parseInt(s[1],10)||0;d.Main_selectedChannel_id=s[2];I.data[3]=s[3]||"";LH=I.data[3]?ae+I.data[3]:"";' +
            'if(s[18]){YH=s[18];I.data[18]=YH}d.Main_selectedChannelDisplayname=s[4];d.Main_selectedChannelLogo=s[5];HH=s[7];d.Main_selectedChannel=s[6];d.ChannelVod_vodId=s[8];' +
            'JH=parseInt(s[9],10)||0;GH=s[10];FH=s[11];UH=It+s[16];NH=s[14]+je;Fj(function(){Hj();t3();XT();W7("clip",s[6],s[3],s[17],screenName||"Clip")});return!0}catch(x){return!1}},' +
            'getUsers:function(){var out=[],i,u;if(b&&b.length)for(i=0;i<b.length;i++){u=b[i];if(!u)continue;out.push({index:i,id:String(u.id||""),name:String(u.name||""),displayName:String(u.display_name||u.name||""),logo:String(u.logo||""),hasToken:!!u.access_token})}return out},' +
            'isLoggedIn:function(){try{return!!Rg()}catch(x){return!1}},' +
            'hasToken:function(){try{return!!Ug()}catch(x){return!1}},' +
            'switchUser:function(idx){try{if(b&&b[idx]){Zg(idx);return!0}}catch(x){}return!1},' +
            'removeUser:function(idx){try{if(b&&b[idx]){Xg(idx);return!0}}catch(x){}return!1},' +
            'startDeviceAuth:function(){try{d.Main_Go=zS;e.TwitchNGCore._auth=null;Ag();return!0}catch(x){return!1}},' +
            'cancelDeviceAuth:function(){try{bg();return!0}catch(x){return!1}},' +
            'getAuthState:function(){return e.TwitchNGCore._auth||null},' +
            'getHistory:function(type){try{if(m&&b&&b.length&&m[b[0].id]&&m[b[0].id][type])return m[b[0].id][type].slice()}catch(x){}return[]},' +
            'removeHistoryItem:function(type,id){try{if(!m||!b||!b.length||!m[b[0].id]||!m[b[0].id][type])return!1;var arr=m[b[0].id][type],i,sid=String(id);' +
            'for(i=0;i<arr.length;i++)if(String(arr[i].id)===sid){var it=arr.splice(i,1)[0];try{mU();fU(it,type)}catch(y){}g("Main_values_History_data",JSON.stringify(m));return!0}}catch(x){}return!1},' +
            'clearHistory:function(type){try{if(!m||!b||!b.length||!m[b[0].id]||!m[b[0].id][type])return!1;m[b[0].id][type]=[];g("Main_values_History_data",JSON.stringify(m));return!0}catch(x){return!1}},' +
            'getSetting:function(k){try{var v=O&&O[k];if(!v)return null;return{key:k,index:typeof v.defaultValue==="number"?v.defaultValue:0,values:v.values?v.values.slice():[]}}catch(x){return null}},' +
            'setSetting:function(k,idx){try{var v=O&&O[k];if(!v)return!1;var mx=v.values&&v.values.length?v.values.length-1:999;idx=Math.max(0,Math.min(mx,idx));v.defaultValue=idx;g(k,idx+1);' +
            'try{LQ(k)}catch(y){}try{UC()}catch(y){}return!0}catch(x){return!1}},' +
            'openNativeSettingsDialog:function(k){try{if(k==="blocked_codecs"){tK();return!0}if(k==="backup_sync"){TK();return!0}}catch(x){}return!1},' +
            'getRunTimeMs:function(){try{return(new Date).getTime()-(u4||(new Date).getTime())}catch(x){return 0}},' +
            'getControlsHtml:function(){try{return typeof oh==="string"?oh:""}catch(x){return""}},' +
            'exitApp:function(minimize){try{bV(!minimize);return!0}catch(x){return!1}},' +
            'getMode:function(){return $L?"vod":zT?"clip":"live"},' +
            'isLive:function(){return!!pM},isVod:function(){return!!$L},isClip:function(){return!!zT},' +
            'isPlaying:function(){return!!Py},isPip:function(){return!!jq},isMulti:function(){return!!eM},' +
            'isStay:function(){try{return!!$5()}catch(x){return!1}},' +
            'isFullscreen:function(){return!!C},' +
            'isChatShown:function(){try{return!!XO()}catch(x){return!1}},' +
            'isStatsShown:function(){return dq===1},' +
            'isEndDialog:function(){try{return!!N5()}catch(x){return!1}},' +
            'isVodStartDialog:function(){try{return!!gG()}catch(x){return!1}},' +
            'isUserFeed:function(){try{return!!Eee()}catch(x){return!1}},' +
            'isMultiDialog:function(){try{return!!qL()}catch(x){return!1}},' +
            'isElementShowing:function(id){try{return!!aC(id)}catch(x){return!1}},' +
            'getTime:function(){var c=0,v=null,liveDur=0;try{v=document.getElementById("sttv_main")||d1}catch(x){}' +
            'try{if(v){if(isFinite(v.duration)&&v.duration>0)liveDur=v.duration;' +
            'else if(e.STTVSpeed&&e.STTVSpeed.dvrDur&&e.STTVSpeed.dvrDur()>0)liveDur=e.STTVSpeed.dvrDur();' +
            'else{try{if(v.seekable&&v.seekable.length>0){var sk0=v.seekable.start(0),sk1=v.seekable.end(v.seekable.length-1);if(isFinite(sk0)&&isFinite(sk1)&&sk0>=0&&sk1>sk0)liveDur=sk1}}catch(x){}' +
            'if(!(liveDur>0)&&v.buffered&&v.buffered.length>0){var be=v.buffered.end(v.buffered.length-1);if(isFinite(be)&&be>0)liveDur=be}}}}catch(x){}' +
            'try{c=h?(ZI()||0)/1e3:zT&&d1&&d1.currentTime?d1.currentTime:(ZI()||0)/1e3}catch(x){c=0}' +
            'if(v&&isFinite(v.currentTime)&&(c<=0||($L&&c<=12&&v.currentTime>15)))c=v.currentTime;' +
            'var dur=oM||0;if($L&&liveDur>0&&(liveDur>dur||dur<=12)){dur=liveDur;oM=liveDur}' +
            'var buf=GO||0;if(v&&v.buffered&&v.buffered.length>0){try{var be2=v.buffered.end(v.buffered.length-1);if(isFinite(be2)&&be2>buf)buf=be2}catch(x){}}' +
            'var isLv=!!(($L&&LP)||(e.STTVSpeed&&e.STTVSpeed.isDvr&&e.STTVSpeed.isDvr()));' +
            'return{cur:c||0,dur:dur,buf:buf,jumpTo:uN||0,jumpDelta:aN||0,isJumping:!!tN,isOs:!!h,isLiveVod:isLv}},' +
            'togglePlay:function(m){try{iV(m)}catch(x){}},' +
            'seekTo:function(s){try{if($L||zT){var maxD=oM||0;try{var v=document.getElementById("sttv_main")||d1;if(v){if(isFinite(v.duration)&&v.duration>maxD)maxD=v.duration;else if(e.STTVSpeed&&e.STTVSpeed.dvrDur&&e.STTVSpeed.dvrDur()>maxD)maxD=e.STTVSpeed.dvrDur();else if(v.buffered&&v.buffered.length>0){var be=v.buffered.end(v.buffered.length-1);if(isFinite(be)&&be>maxD)maxD=be}}}catch(x){}if(maxD>oM&&$L)oM=maxD;uN=Math.max(0,Math.min(maxD||0,s));iG()}}catch(x){}},' +
            'seekBy:function(d){try{var t=e.TwitchNGCore.getTime(),b=t.isJumping?t.jumpTo:t.cur;e.TwitchNGCore.seekTo(b+d)}catch(x){}},' +
            'hasLiveRewind:function(){try{return!!(pM&&I&&I.data&&I.data[7]&&rM&&rM[I.data[7]])}catch(x){return!1}},' +
            'openLiveRewind:function(cb){try{if(!pM||!I||!I.data||!I.data[7]){if(cb)cb(!1,"not_live");return!1}' +
            'var sid=String(I.data[7]),uid=String(I.data[14]||"");' +
            'if(rM&&rM[sid]){j[_E].enterKey();if(cb)cb(!0,rM[sid]);return!0}' +
            'if(!uid){if(cb)cb(!1,"no_uid");return!1}' +
            'C3(b4+"videos?first=1&user_id="+uid+"&type=archive&sort=time",function(txt){' +
            'try{var o=JSON.parse(txt),v=o&&o.data&&o.data.length?o.data[0]:null;' +
            'if(v&&v.stream_id&&v.stream_id.toString()===sid){try{K3(sid,v.id,null)}catch(y){}rM[sid]=v.id;j[_E].enterKey();if(cb)cb(!0,v.id)}' +
            'else if(cb)cb(!1,"no_vod")}catch(y){if(cb)cb(!1,"parse")}},function(){if(cb)cb(!1,"net")},0,null,!0);return!0}catch(x){return!1}},' +
            'openLiveVodForStream:function(raw,cb){try{if(!raw||!raw[14]||!raw[7])return!1;var uid=String(raw[14]),sid=String(raw[7]);' +
            'var go=function(vid){try{rM[sid]=vid;n3();s=raw;I.data=raw;' +
            'd.Main_selectedChannel=raw[6]||"";d.Main_selectedChannelDisplayname=raw[1]||raw[6]||"";' +
            'd.Main_selectedChannel_id=uid;d.Main_selectedChannelLogo=(raw[9]&&String(raw[9]).indexOf("http")===0)?raw[9]:"";' +
            'd.ChannelVod_vodId=vid;XH=raw[2]||"";ZH=raw[3]?wt+ae+raw[3]:"";QH=raw[15]||"";WH="";' +
            'oM=0;D4=0;pM=!1;LP=!0;e3();W7("vod",raw[6],raw[3],raw[15],"Rewind");if(cb)cb(!0,vid)}catch(y){if(cb)cb(!1,"")}};' +
            'if(rM&&rM[sid]){go(rM[sid]);return!0}' +
            'C3(b4+"videos?first=1&user_id="+uid+"&type=archive&sort=time",function(txt){' +
            'try{var o=JSON.parse(txt),v=o&&o.data&&o.data.length?o.data[0]:null;' +
            'if(v&&v.stream_id&&v.stream_id.toString()===sid){try{K3(sid,v.id,null)}catch(y){}go(v.id)}' +
            'else if(cb)cb(!1,"no_vod")}catch(y){if(cb)cb(!1,"parse")}},function(){if(cb)cb(!1,"net")},0,null,!0);return!0}catch(x){return!1}},' +
            'canOpenLive:function(){try{return!!((zT||$L)&&TD&&TD.length)}catch(x){return!1}},' +
            'canOpenClipVod:function(){try{return!!(zT&&NT&&d.ChannelVod_vodId)}catch(x){return!1}},' +
            'hasNext:function(){return!!RT},hasPrev:function(){return!!UT},' +
            'playNext:function(){try{kD()}catch(x){}},playPrev:function(){try{AD()}catch(x){}},' +
            'getCurrentLiveId:function(){try{return I&&I.data?String(I.data[6]||I.data[14]||""):""}catch(x){return""}},' +
            'getZapList:function(){try{var sc=(Rg()&&M&&M[kS]&&M[kS].DataObj)?M[kS]:(M&&M[_S]?M[_S]:null);if(!sc||!sc.DataObj)return[];' +
            'var keys=[],p,i,out=[],raw=sc.DataObj,d0;for(p in raw)if(Object.prototype.hasOwnProperty.call(raw,p))keys.push(p);' +
            'keys.sort(function(a,b){var x=a.split("_"),y=b.split("_");var r=(parseInt(x[0],10)||0)-(parseInt(y[0],10)||0);return r||((parseInt(x[1],10)||0)-(parseInt(y[1],10)||0))});' +
            'for(i=0;i<keys.length;i++){d0=raw[keys[i]];if(!Array.isArray(d0)||!d0[6])continue;' +
            'out.push({id:String(d0[14]||d0[6]),login:String(d0[6]),channel:String(d0[1]||d0[6]),game:String(d0[3]||""),viewers:String(d0[4]||""),avatar:String(d0[10]||""),raw:d0});}' +
            'if(!out.length&&sc!==M[_S]&&M&&M[_S]&&M[_S].DataObj){raw=M[_S].DataObj;keys=[];for(p in raw)if(Object.prototype.hasOwnProperty.call(raw,p))keys.push(p);' +
            'keys.sort(function(a,b){var x=a.split("_"),y=b.split("_");var r=(parseInt(x[0],10)||0)-(parseInt(y[0],10)||0);return r||((parseInt(x[1],10)||0)-(parseInt(y[1],10)||0))});' +
            'for(i=0;i<keys.length;i++){d0=raw[keys[i]];if(!Array.isArray(d0)||!d0[6])continue;' +
            'out.push({id:String(d0[14]||d0[6]),login:String(d0[6]),channel:String(d0[1]||d0[6]),game:String(d0[3]||""),viewers:String(d0[4]||""),avatar:String(d0[10]||""),raw:d0});}}' +
            'return out}catch(x){return[]}},' +
            'zapLive:function(data){try{if(!data)return!1;try{CO();QO();I6()}catch(y){}pM=!1;s=data;I.data=data;d.Play_isHost=!1;EM();W7("live",s[6],s[3],s[15],"Zap");return!0}catch(x){return!1}},' +
            'openFeed:function(){try{Nee()}catch(x){}},' +
            'exitPlayer:function(){try{if(zT){fD();return!0}if($L){CO();QO();CG();EN();return!0}if(eM){j[AE].enterKey();return!0}if(jq){mT();return!0}CO();QO();I6();pO();return!0}catch(x){return!1}},' +
            'hideLegacyPanel:function(){try{zO()}catch(x){}},' +
            'showStats:function(m){try{IO(m)}catch(x){}},' +
            'getSpeedIndex:function(){return WP},' +
            'getQualities:function(){var arr=$L?KL:zT?ET:I&&I.qualities,idx=$L?WL:zT?DT:I&&I.qualityIndex,out=[],i,q;' +
            'if(arr&&arr.length)for(i=0;i<arr.length;i++){q=arr[i];if(!q)continue;out.push({index:i,id:String(q.id||""),band:String(q.band||""),codec:String(q.codec||"")})}' +
            'return{items:out,active:typeof idx==="number"?idx:0}},' +
            'getKeys:function(){return{search:rE,channel:dE,game:uE,openLive:cE,openVod:pE,follow:mE,speed:fE,external:hE,' +
            'rewind:_E,quality:gE,screenOff:yE,lowLatency:wE,chapters:kE,multi:AE,audio:xE,chatSide:SE,chat:CE,' +
            'chatSettings:jE,chatSend:IE,status:VE,preview:PE,chatForceDis:ME,chatDisShared:zE,chatDelay:OE,' +
            'chatPos:TE,chatSize:DE,chatBright:EE,chatFont:BE,audioAll:qE,audioVol100:LE,contentLang:ZE,controls:$E}},' +
            'getControl:function(k){return j&&j[k]?j[k]:null},' +
            'callControl:function(k,act,arg){var c=j&&j[k];if(!c)return!1;var m=$L?2:zT?3:1;try{' +
            'if(act==="enter"&&c.enterKey){c.enterKey(m);return!0}' +
            'if(act==="up"&&c.updown){c.updown(1,m);return!0}' +
            'if(act==="down"&&c.updown){c.updown(-1,m);return!0}' +
            'if(act==="set"&&typeof arg==="number"){if(k===gE){if(m===1)I.qualityIndex=arg;else if(m===2)WL=arg;else if(m===3)DT=arg}c.defaultValue=arg;if(c.setLabel)c.setLabel();if(c.setLable)c.setLable();if(c.enterKey)c.enterKey(m);return!0}' +
            '}catch(x){}return!1}' +
            '};e.smartTwitchTV=cS' }
    ];
}
const NG_TITLE_FROM = '<title>SmartTV Twitch</title>';
const htmlEsc = (x) => String(x).replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;');
const titleTag = (t) => '<title>' + htmlEsc(t) + '</title>';

const read = (f) => fs.readFileSync(f, 'utf8');
const readJson = (f) => JSON.parse(read(f));
const writeJson = (f, o) => fs.writeFileSync(f, JSON.stringify(o, null, 2) + '\n');
const sha256 = (b) => crypto.createHash('sha256').update(b).digest('hex');
const ENGINE_VER = (/var VERSION = '([^']+)'/.exec(read(path.join(ENGINE_DIR, 'sttv-speed.js'))) || [])[1];

function die(msg) { console.error('build-app: ' + msg); process.exit(2); }
function step(msg) { console.log('== ' + msg); }
function run(cmd, args, opts = {}) {
    // .cmd shims (Windows npm) need a shell since Node 18.20 / 20.12
    const r = spawnSync(cmd, args, { stdio: opts.capture ? 'pipe' : 'inherit', encoding: 'utf8', shell: /\.cmd$/i.test(cmd), ...opts });
    if (r.error) die(cmd + ': ' + r.error.message);
    if (r.status !== 0) die(cmd + ' ' + args.join(' ') + ' -> exit ' + r.status + (opts.capture ? '\n' + r.stdout + r.stderr : ''));
    return r;
}
function usage() {
    const m = /\/\*\n([\s\S]*?)\n \*\//.exec(read(fileURLToPath(import.meta.url)));
    console.log(m ? m[1].split('\n').map((l) => l.replace(/^ \* ?/, '')).join('\n') : 'see the header of build/build-app.mjs');
}

function parseArgs(argv) {
    const a = { repo: '', ref: DEFAULT_REF, mode: 'local', targetUrl: '', id: '', replace: false, title: '', version: '',
        v2b: 'auto', out: path.join(KIT, 'dist'), ares: '', pkg: true, keepDev: false, brand: 'none', icon: '', sourceUrl: '' };
    const flags = { '--replace': () => { a.replace = true; }, '--no-package': () => { a.pkg = false; }, '--keep-dev-files': () => { a.keepDev = true; } };
    const vals = { '--repo': 'repo', '--ref': 'ref', '--mode': 'mode', '--target-url': 'targetUrl', '--id': 'id', '--title': 'title',
        '--version': 'version', '--v2b': 'v2b', '--out': 'out', '--ares': 'ares', '--brand': 'brand', '--icon': 'icon', '--source-url': 'sourceUrl' };
    for (let i = 0; i < argv.length; i++) {
        let k = argv[i], v;
        if (k === '-h' || k === '--help') { usage(); process.exit(0); }
        const eq = k.indexOf('=');
        if (k.startsWith('--') && eq > 0) { v = k.slice(eq + 1); k = k.slice(0, eq); }
        if (flags[k] && v === undefined) { flags[k](); continue; }
        if (!vals[k]) die('unknown argument ' + argv[i] + ' (--help)');
        if (v === undefined) { v = argv[++i]; if (v === undefined) die('missing value for ' + k); }
        a[vals[k]] = v;
    }
    if (!ENGINE_VER) die('cannot read VERSION from ' + path.join(ENGINE_DIR, 'sttv-speed.js'));
    if (!/^(local|hosted)$/.test(a.mode)) die('--mode must be local or hosted');
    if (!/^(auto|off|force)$/.test(a.v2b)) die('--v2b must be auto, off or force');
    if (!/^(none|twitchng)$/.test(a.brand)) die('--brand must be none or twitchng');
    a.ng = a.brand === 'twitchng';
    if (!a.ng && (a.icon || a.sourceUrl)) die('--icon / --source-url need --brand twitchng');
    a.icon = String(a.icon || 'L3').toUpperCase();
    if (!/^(L3|L4|A|B|C)$/.test(a.icon)) die('--icon must be L3, L4, A, B or C');
    if (a.sourceUrl && !/^https:\/\/[^\s"'<>\\]+$/.test(a.sourceUrl)) die('--source-url must be an https:// URL');
    if (a.replace && a.id && a.id !== STOCK_ID) die('--replace means --id ' + STOCK_ID);
    a.id = a.replace ? STOCK_ID : (a.id || (a.ng ? NG.id : STOCK_ID + '.speed'));
    if (!/^[a-z0-9][a-z0-9.+-]*[a-z0-9]$/.test(a.id) || /^(com\.palm|com\.webos|com\.lge)\./.test(a.id)) die('invalid app id ' + a.id);
    a.version = a.version || (a.ng ? NG.version : ENGINE_VER);   // Twitch NG has its own version line (engine: build-info)
    if (!/^\d+\.\d+\.\d+$/.test(a.version)) die('--version must be X.Y.Z (numbers only)');
    a.title = a.title || (a.ng ? NG.title : (a.id === STOCK_ID ? 'SmartTwitchTV' : 'SmartTwitchTV Speed'));
    if (a.ng && !/^[^"'\\<>&]{1,40}$/.test(a.title)) die('--title: 1-40 characters without quotes, backslash, < > &');
    if (a.mode === 'hosted') {
        if (!/^https:\/\/[^\s'"<>]+\/release\/index\.html$/.test(a.targetUrl)) die('--mode hosted needs --target-url https://.../release/index.html');
    } else if (a.targetUrl) die('--target-url is only for --mode hosted');
    a.out = path.resolve(a.out);
    return a;
}

function getRepo(a) {
    const dir = a.repo ? path.resolve(a.repo) : path.join(a.out, 'src', 'SmartTwitchWebOSTV');
    if (!a.repo) {
        step('clone ' + UPSTREAM_GIT + ' @ ' + a.ref);
        fs.rmSync(dir, { recursive: true, force: true });
        fs.mkdirSync(dir, { recursive: true });
        if (/^[0-9a-f]{40}$/i.test(a.ref)) {
            run('git', ['init', '--quiet', dir]);
            run('git', ['-C', dir, 'remote', 'add', 'origin', UPSTREAM_GIT]);
            run('git', ['-C', dir, 'fetch', '--quiet', '--depth', '1', 'origin', a.ref]);
            run('git', ['-C', dir, '-c', 'advice.detachedHead=false', 'checkout', '--quiet', 'FETCH_HEAD']);
        } else {
            run('git', ['-c', 'advice.detachedHead=false', 'clone', '--quiet', '--depth', '1', '--branch', a.ref, UPSTREAM_GIT, dir]);
        }
    }
    for (const f of ['webos/app/appinfo.json', 'webos/app/index.js', 'webos/service/services.json', 'webos/service/package.json',
        'webos/bridge/webosCompatBridge.js', 'release/index.html', 'tools/upstream/prepareHostedRelease.js']) {
        if (!fs.existsSync(path.join(dir, f))) die('not a SmartTwitchWebOSTV checkout (missing ' + f + '): ' + dir);
    }
    const git = (args) => { const r = spawnSync('git', ['-C', dir, ...args], { encoding: 'utf8' }); return r.status === 0 ? r.stdout.trim() : null; };
    const isGit = git(['rev-parse', '--git-dir']) !== null;
    // build-info.json goes into release notes / bug reports: no local paths, no credentials from a remote URL
    const remote = a.repo && isGit ? git(['remote', 'get-url', 'origin']) : null;
    const source = a.repo ? (remote ? remote.replace(/^([a-z+]+:\/\/)[^@/]*@/i, '$1') : 'local checkout (--repo)') : UPSTREAM_GIT;
    return { dir, source, ref: a.repo ? null : a.ref, commit: isGit ? git(['rev-parse', 'HEAD']) : null,
        tags: isGit ? (git(['tag', '--points-at', 'HEAD']) || '').split('\n').filter(Boolean) : null, dirty: isGit ? !!git(['status', '--porcelain']) : null };
}

function walk(dir, out = []) {
    for (const e of fs.readdirSync(dir, { withFileTypes: true })) {
        const p = path.join(dir, e.name);
        if (e.isDirectory()) walk(p, out); else out.push(p);
    }
    return out;
}
function bytesOf(p) { return fs.statSync(p).isDirectory() ? walk(p).reduce((n, f) => n + fs.statSync(f).size, 0) : fs.statSync(p).size; }
function prune(root) {
    const removed = [];
    const rm = (rel) => {
        const p = path.join(root, rel);
        if (!fs.existsSync(p)) return;
        removed.push({ path: rel, bytes: bytesOf(p) });
        fs.rmSync(p, { recursive: true, force: true });
    };
    PRUNE.forEach(rm);
    walk(root).filter((f) => /\.xcf$/i.test(f)).forEach((f) => rm(path.relative(root, f).split(path.sep).join('/')));
    return removed;
}

function speedTag(v2b) { return '<script src="githubio/js/sttv-speed.js?v=' + ENGINE_VER + '" data-v2b="' + v2b + '"></script>'; }
function checkIndex(html, tag) {
    const n = (html.match(SPEED_RE_G) || []).length, b = html.search(BRIDGE_RE), s = html.indexOf(tag), m = html.search(MAIN_RE);
    if (n !== 1 || s < 0) return 'sttv-speed tag count ' + n;
    if (b < 0 || m < 0) return 'bridge or main.js tag missing';
    if (!(b < s && s < m)) return 'tag order is not bridge < sttv-speed < main.js';
    return '';
}
function injectEngine(web, v2b) {
    const js = path.join(web, 'githubio', 'js');
    for (const f of ENGINE_FILES) fs.copyFileSync(path.join(ENGINE_DIR, f), path.join(js, f));
    const idx = path.join(web, 'index.html'), tag = speedTag(v2b);
    let html = read(idx).replace(SPEED_RE_G, '');
    if (!BRIDGE_RE.test(html)) die('webosCompatBridge.js tag not found in ' + idx);
    html = html.replace(BRIDGE_RE, (m) => m + tag);
    const bad = checkIndex(html, tag);
    if (bad) die('index.html: ' + bad);
    fs.writeFileSync(idx, html);
    return tag;
}
// ---- TwitchNG brand layer
function ngTags(a) {
    const at = ' data-name="' + htmlEsc(a.title) + '" data-variant="' + a.icon + '"' + (a.sourceUrl ? ' data-source="' + htmlEsc(a.sourceUrl) + '"' : '');
    const v = '?v=' + a.version;
    return { link: '<link rel="stylesheet" href="githubio/css/twitchng.css' + v + '">' +
            '<link rel="stylesheet" href="githubio/css/ng-ui.css' + v + '" id="ng-ui-css">' +
            '<link rel="stylesheet" href="githubio/css/ng-app.css' + v + '" id="ng-app-css">' +
            '<link rel="stylesheet" href="githubio/css/ng-player.css' + v + '" id="ng-player-css">' +
            '<link rel="stylesheet" href="githubio/css/ng-icons.css' + v + '" id="ng-icons-css">',
        script: '<script src="githubio/js/twitchng.js' + v + '"' + at + '></script>' +
            '<script src="githubio/js/ng-ui.js' + v + '"></script>' +
            '<script src="githubio/js/ng-input.js' + v + '"></script>' +
            '<script src="githubio/js/ng-player.js' + v + '"></script>' +
            '<script src="githubio/js/ng-browse.js' + v + '"></script>' +
            '<script src="githubio/js/ng-settings.js' + v + '"></script>' +
            '<script src="githubio/js/ng-shell.js' + v + '"></script>' };
}
function checkNgIndex(html, tags, a) {
    const nl = (html.match(NG_LINK_RE_G) || []).length, ns = (html.match(NG_TAG_RE_G) || []).length;
    if (nl !== 5 || ns !== 7) return 'twitchng / ng-ui / ng-app / ng-input / ng-player / ng-shell link + script count ' + nl + '/' + ns;
    const l = html.indexOf(tags.link), t = html.indexOf(tags.script), sp = html.search(SPEED_RE_G), m = html.search(MAIN_RE), d = html.indexOf('<div');
    if (l < 0 || t < 0) return 'twitchng tags differ';
    if (!(l < d)) return 'twitchng.css link is not in the head';
    if (!(sp < t && t < m)) return 'tag order is not sttv-speed < twitchng < main.js';
    if (html.indexOf(titleTag(a.title)) < 0) return 'title';
    for (const x of NG_INDEX_DROP) { x.re.lastIndex = 0; if (x.re.test(html)) return 'still in index.html: ' + x.what; }
    return '';
}
// local references to dropped files (by basename) left in a shipped text file of the app; skipped: other names that end
// with the same text (smart_games.png) and absolute URLs (https://.../bitcoin.png is a remote image, not the dropped file)
function unusedRefs(root, names) {
    const hits = [];
    for (const f of walk(root)) {
        if (!/\.(?:js|mjs|html?|css|json|xml|svg|txt)$/i.test(f)) continue;
        const t = fs.readFileSync(f, 'utf8');
        for (const n of names) {
            for (let i = t.indexOf(n); i >= 0; i = t.indexOf(n, i + 1)) {
                if (i > 0 && /[\w.-]/.test(t[i - 1])) continue;
                let b = i;
                while (b > 0 && !/["'`()\s<>=,;]/.test(t[b - 1])) b--;
                if (t.slice(b, i).indexOf('://') >= 0) continue;
                hits.push(n + ' in ' + path.relative(root, f).split(path.sep).join('/'));
                break;
            }
        }
    }
    return hits;
}
const BRIDGE_PATCHES = [
    { what: 'webosCompatBridge: ignore negative seekable window (webOS 25 index-dvr.m3u8)', n: 1,
        from: 'if (isFinite(out.seekStartSeconds) && isFinite(out.seekEndSeconds) && out.seekEndSeconds > out.seekStartSeconds) {',
        to: 'if (isFinite(out.seekStartSeconds) && out.seekStartSeconds >= 0 && isFinite(out.seekEndSeconds) && out.seekEndSeconds > out.seekStartSeconds) {' },
    { what: 'webosCompatBridge: fallback to buffered end when duration/seekable unavailable', n: 1,
        from: '            } catch (e) {}\n        }\n        if (out.durationMs > 0) {',
        to: '            } catch (e) {}\n        }\n        if (out.durationMs <= 0) {\n            try {\n                if (video.buffered && video.buffered.length > 0) {\n                    var bufEnd = parseFloat(video.buffered.end(video.buffered.length - 1));\n                    if (isFinite(bufEnd) && bufEnd > 0) {\n                        out.durationMs = Math.floor(Math.max(bufEnd, isFinite(currentSeconds) && currentSeconds > 0 ? currentSeconds : 0) * 1000);\n                    }\n                }\n            } catch (e2) {}\n        }\n        if (out.durationMs > 0) {' },
    { what: 'webosCompatBridge: seekMainToMs requires non-negative seekStartSeconds', n: 1,
        from: 'if (timeline.useSeekableWindow && isFinite(timeline.seekStartSeconds) && isFinite(timeline.seekEndSeconds) && timeline.seekEndSeconds > timeline.seekStartSeconds) {',
        to: 'if (timeline.useSeekableWindow && isFinite(timeline.seekStartSeconds) && timeline.seekStartSeconds >= 0 && isFinite(timeline.seekEndSeconds) && timeline.seekEndSeconds > timeline.seekStartSeconds) {' }
];
function patchBridge(web) {
    const f = path.join(web, 'githubio', 'js', 'webosCompatBridge.js');
    let src = read(f);
    for (const p of BRIDGE_PATCHES) {
        const n = src.split(p.from).length - 1;
        if (n !== p.n) die('webosCompatBridge.js: "' + p.what + '" expects ' + p.n + ', found ' + n);
        src = src.split(p.from).join(p.to);
    }
    fs.writeFileSync(f, src);
    return BRIDGE_PATCHES.map((p) => ({ what: p.what, n: p.n }));
}
function patchMain(src, list) {
    const done = [];
    for (const p of list) {
        const n = src.split(p.from).length - 1;
        if (n !== p.n) die('main.js: "' + p.what + '" expects ' + p.n + ' x ' + JSON.stringify(p.from.slice(0, 60)) + ', found ' + n + ' (bundled web app changed?)');
        src = src.split(p.from).join(p.to);
        done.push({ what: p.what, n });
    }
    return { src, done };
}
function injectBrand(web, a) {
    for (const [from, to] of NG_WEB) fs.copyFileSync(path.join(BRAND_DIR, from), path.join(web, to));
    fs.copyFileSync(path.join(BRAND_DIR, 'variants', a.icon, NG_EMPTY[0]), path.join(web, NG_EMPTY[1]));
    const idx = path.join(web, 'index.html'), tags = ngTags(a), dropped = [];
    let html = read(idx).replace(NG_LINK_RE_G, '').replace(NG_TAG_RE_G, '');
    for (const x of NG_INDEX_DROP) {
        const n = (html.match(x.re) || []).length;
        if (n !== x.n) die('index.html: "' + x.what + '" expects ' + x.n + ', found ' + n);
        html = html.replace(x.re, '');
        dropped.push({ what: x.what, n });
    }
    if (html.split(NG_TITLE_FROM).length !== 2) die('index.html: ' + NG_TITLE_FROM + ' not found once');
    html = html.replace(NG_TITLE_FROM, titleTag(a.title) + tags.link);
    const sp = html.match(SPEED_RE_G);
    if (!sp || sp.length !== 1) die('index.html: sttv-speed tag missing (inject the engine first)');
    html = html.replace(sp[0], sp[0] + tags.script);
    const bad = checkNgIndex(html, tags, a);
    if (bad) die('index.html (twitchng): ' + bad);
    fs.writeFileSync(idx, html);
    const mainJs = path.join(web, 'githubio', 'js', 'main.js'), r = patchMain(read(mainJs), ngMain(a.title));
    fs.writeFileSync(mainJs, r.src);
    const pruned = [];
    for (const f of NG_PRUNE) { const q = path.join(web, f); if (fs.existsSync(q)) { pruned.push({ path: f, bytes: fs.statSync(q).size }); fs.rmSync(q); } }
    return { tags, main: r.done, index: dropped, pruned, mainSha256: sha256(fs.readFileSync(mainJs)) };
}
function brandApp(app, ai, a) {
    const dir = path.join(BRAND_DIR, 'variants', a.icon);
    for (const [from, to] of NG_ASSETS) fs.copyFileSync(path.join(dir, from), path.join(app, to));
    Object.assign(ai, { vendor: a.title.replace(/\s+/g, ''), iconColor: NG.iconColor[a.icon], icon: 'assets/icon.png', largeIcon: 'assets/largeIcon.png', splashBackground: 'assets/splash.png' });
    const ih = path.join(app, 'index.html');
    if (fs.existsSync(ih)) fs.writeFileSync(ih, read(ih).replace(/<title>[^<]*<\/title>/, titleTag(a.title)));
}
function patchTarget(indexJs, target) {
    const src = read(indexJs), re = /var DEFAULT_TARGET_URL = '[^']*';/;
    if (!re.test(src)) die('DEFAULT_TARGET_URL not found in ' + indexJs);
    fs.writeFileSync(indexJs, src.replace(re, "var DEFAULT_TARGET_URL = '" + target + "';"));
}
function insertHook(file) {
    let src = read(file);
    src = src.split('\n').filter((l) => l.indexOf('sttv_media_fetch') < 0).join('\n');
    const lines = src.split('\n');
    let at = -1;
    for (let i = 0; i < Math.min(20, lines.length); i++) if (/^\s*["']use strict["']/.test(lines[i])) { at = i; break; }
    if (at < 0 && /^#!/.test(lines[0] || '')) at = 0;
    lines.splice(at + 1, 0, HOOK);
    fs.writeFileSync(file, lines.join('\n'));
    if (read(file).split('sttv_media_fetch').length !== 2) die('service hook not inserted exactly once in ' + file);
}
function serviceSelfTest(svcDir, mainFile, sid) {
    // runs the patched service against a stub webos-service: name, registered methods, {sttvMedia, ping} -> pong
    const tmp = fs.mkdtempSync(path.join(os.tmpdir(), 'sttv-svc-'));
    fs.mkdirSync(path.join(tmp, 'webos-service'));
    fs.writeFileSync(path.join(tmp, 'webos-service', 'index.js'),
        'function Service(name) { this.name = name; global.__svc = { name: name, methods: {} }; }\n' +
        'Service.prototype.register = function (m, cb) { global.__svc.methods[m] = cb; return { on: function () {} }; };\n' +
        'Service.prototype.subscriptionAdd = function () {};\nmodule.exports = Service;\n');
    const probe = 'require(' + JSON.stringify(path.join(svcDir, mainFile)) + ');\n' +
        'var s = global.__svc, out = { name: s && s.name, methods: s ? Object.keys(s.methods) : [] };\n' +
        'if (s && s.methods.fetchPlaylist) s.methods.fetchPlaylist({ payload: { sttvMedia: true, ping: true }, respond: function (r) { out.pong = r; } });\n' +
        'setTimeout(function () { console.log(JSON.stringify(out)); process.exit(0); }, 100);\n';
    const r = spawnSync(process.execPath, ['-e', probe], { encoding: 'utf8', env: { ...process.env, NODE_PATH: tmp }, timeout: 20000 });
    fs.rmSync(tmp, { recursive: true, force: true });
    let res = null;
    try { res = JSON.parse((r.stdout || '').trim().split('\n').pop()); } catch (e) {}
    const ok = !!res && res.name === sid && res.methods.indexOf('fetchPlaylist') >= 0 && !!res.pong && res.pong.pong === true;
    if (!ok) die('service self-test failed: ' + JSON.stringify(res) + ' ' + (r.stderr || '').slice(0, 400));
    return res;
}

function findAres(a) {
    const exe = process.platform === 'win32' ? 'ares-package.cmd' : 'ares-package';
    const c = [a.ares, path.join(KIT, 'node_modules', '.bin', exe)].concat((process.env.PATH || '').split(path.delimiter).map((d) => path.join(d, exe)));
    for (const p of c) if (p && fs.existsSync(p)) return p;
    return '';
}
function readAr(buf) {
    if (buf.toString('latin1', 0, 8) !== '!<arch>\n') throw new Error('not an ar archive');
    const m = {};
    let off = 8;
    while (off + 60 <= buf.length) {
        const name = buf.toString('latin1', off, off + 16).trim().replace(/\/$/, '');
        const size = parseInt(buf.toString('latin1', off + 48, off + 58).trim(), 10);
        m[name] = buf.subarray(off + 60, off + 60 + size);
        off += 60 + size + (size & 1);
    }
    return m;
}
function readTarGz(buf) {
    const t = zlib.gunzipSync(buf), files = {};
    let off = 0, longName = null;
    while (off + 512 <= t.length) {
        const h = t.subarray(off, off + 512);
        if (h.every((x) => x === 0)) break;
        let name = h.toString('utf8', 0, 100).replace(/\0.*$/s, '');
        const prefix = h.toString('utf8', 345, 500).replace(/\0.*$/s, '');
        const size = parseInt(h.toString('latin1', 124, 136).replace(/\0.*$/s, '').trim() || '0', 8);
        const type = String.fromCharCode(h[156] || 48);
        if (prefix && h.toString('latin1', 257, 262) === 'ustar') name = prefix + '/' + name;
        if (longName) { name = longName; longName = null; }
        const body = t.subarray(off + 512, off + 512 + size);
        if (type === 'L') longName = body.toString('utf8').replace(/\0.*$/s, '');
        else if (type === 'x') { const mm = /\d+ path=([^\n]*)\n/.exec(body.toString('utf8')); if (mm) longName = mm[1]; }
        else if (type === '0') files[name.replace(/^\.\//, '')] = body;
        off += 512 + Math.ceil(size / 512) * 512;
    }
    return files;
}
function verifyIpk(ipk, a, tag, sid, mainFile) {
    const ar = readAr(fs.readFileSync(ipk)), errs = [];
    const need = (c, msg) => { if (!c) errs.push(msg); };
    need(ar['debian-binary'] && ar['debian-binary'].toString() === '2.0\n', 'debian-binary');
    const ctl = ar['control.tar.gz'] ? readTarGz(ar['control.tar.gz']) : {}, control = (ctl.control || Buffer.from('')).toString();
    need(new RegExp('^Package: ' + a.id.replace(/[.+]/g, '\\$&') + '$', 'm').test(control) && new RegExp('^Version: ' + a.version + '$', 'm').test(control), 'control Package/Version');
    const d = ar['data.tar.gz'] ? readTarGz(ar['data.tar.gz']) : {};
    const A = 'usr/palm/applications/' + a.id + '/', S = 'usr/palm/services/' + sid + '/', P = 'usr/palm/packages/' + a.id + '/packageinfo.json';
    const j = (k) => { try { return JSON.parse(d[k].toString()); } catch (e) { return null; } };
    const ai = j(A + 'appinfo.json'), pi = j(P), sj = j(S + 'services.json');
    need(ai && ai.id === a.id && ai.version === a.version && ai.title === a.title, 'appinfo.json id/version/title');
    need(pi && pi.id === a.id && pi.app === a.id && Array.isArray(pi.services) && pi.services.indexOf(sid) >= 0, 'packageinfo.json app + service');
    need(sj && sj.id === sid && sj.services && sj.services[0] && sj.services[0].name === sid, 'services.json id/name');
    need(d[A + 'index.js'] && d[A + 'index.js'].toString().indexOf("var DEFAULT_TARGET_URL = '" + (a.mode === 'local' ? 'release/index.html' : a.targetUrl) + "';") >= 0, 'index.js target');
    const svcMain = d[S + mainFile] ? d[S + mainFile].toString() : '';
    need(svcMain.split('sttv_media_fetch').length === 2, 'service hook line once');
    need(d[S + 'sttv_media_fetch.js'] && sha256(d[S + 'sttv_media_fetch.js']) === sha256(fs.readFileSync(SVC_EXT)), 'sttv_media_fetch.js byte-identical');
    if (a.mode === 'local') {
        const R = A + 'release/';
        need(d[R + 'index.html'] && !checkIndex(d[R + 'index.html'].toString(), tag), 'release/index.html tags');
        for (const f of ENGINE_FILES) need(d[R + 'githubio/js/' + f] && sha256(d[R + 'githubio/js/' + f]) === sha256(fs.readFileSync(path.join(ENGINE_DIR, f))), f + ' byte-identical');
        need(d[R + 'githubio/js/main.js'] && d[R + 'githubio/js/webosCompatBridge.js'], 'main.js + bridge present');
        if (a.ng) {
            need(d[R + 'index.html'] && !checkNgIndex(d[R + 'index.html'].toString(), ngTags(a), a), 'twitchng tags in release/index.html, no analytics tags');
            for (const [from, to] of NG_WEB) need(d[R + to] && sha256(d[R + to]) === sha256(fs.readFileSync(path.join(BRAND_DIR, from))), to + ' byte-identical');
            const mj = d[R + 'githubio/js/main.js'] ? d[R + 'githubio/js/main.js'].toString() : '';
            for (const p of ngMain(a.title)) need(mj.indexOf(p.from) < 0 || p.to.indexOf(p.from) >= 0, 'main.js patched: ' + p.what);
            need(d[R + NG_EMPTY[1]] && sha256(d[R + NG_EMPTY[1]]) === sha256(fs.readFileSync(path.join(BRAND_DIR, 'variants', a.icon, NG_EMPTY[0]))), NG_EMPTY[1]);
            for (const f of NG_PRUNE) need(!d[R + f], 'pruned ' + f);
            need(mj.indexOf('values:[.25,.5,.75,1,1.25,1.5,2],defaultValue:3') >= 0, 'main.js speed values');
        }
    }
    if (a.ng) {
        for (const [from, to] of NG_ASSETS) need(d[A + to] && sha256(d[A + to]) === sha256(fs.readFileSync(path.join(BRAND_DIR, 'variants', a.icon, from))), to + ' (brand ' + a.icon + ')');
        need(ai && ai.icon === 'assets/icon.png' && ai.largeIcon === 'assets/largeIcon.png' && ai.splashBackground === 'assets/splash.png' && ai.iconColor === NG.iconColor[a.icon], 'appinfo brand fields');
    }
    need(d[A + 'LICENSE'] && /GNU GENERAL PUBLIC LICENSE/.test(d[A + 'LICENSE'].toString().slice(0, 200)), 'LICENSE (GPL text) in the app');
    const names = Object.keys(d);
    return { errs, files: names.length, bytes: names.reduce((n, k) => n + d[k].length, 0) };
}

function main() {
    if (+process.versions.node.split('.')[0] < 18) die('Node >= 18 required (found ' + process.version + ')');
    const a = parseArgs(process.argv.slice(2));
    const sid = a.id + '.hls';
    console.log('sttv-speed ' + ENGINE_VER + ' -> ' + a.id + ' ' + a.version + ' (' + a.mode + ', v2b default ' + a.v2b + (a.ng ? ', ' + a.title + ', icon ' + a.icon : '') + ')');
    if (a.ng && (/^(A|L3|L4)$/.test(a.icon) || /twitch/i.test(a.title) || /twitch/i.test(a.id))) console.log('note: Twitch trademarks in ' + [a.icon === 'A' ? 'the icon (Glitch)' : /^L[34]$/.test(a.icon) ? 'the icon style (Twitch purple + outline look, own artwork)' : '', /twitch/i.test(a.title) ? 'the name' : '', /twitch/i.test(a.id) ? 'the app id' : ''].filter(Boolean).join(', ') + ' - fine for your own TV; for a public release use --icon B|C, --title and --id without "Twitch"');
    fs.mkdirSync(a.out, { recursive: true });
    const repo = getRepo(a);
    a.repoDir = repo.dir;
    const stage = path.join(a.out, 'stage');
    fs.rmSync(stage, { recursive: true, force: true });

    step('web app: upstream release + bridge (prepareHostedRelease.js), then sttv-speed');
    run(process.execPath, [path.join(repo.dir, 'tools', 'upstream', 'prepareHostedRelease.js'), '--out-dir', path.join(stage, 'web'), '--channel', 'release']);
    const web = path.join(stage, 'web', 'release');
    const bridgePatches = patchBridge(web);
    for (const p of bridgePatches) console.log('  webosCompatBridge.js ' + p.n + 'x ' + p.what);
    const tag = injectEngine(web, a.v2b);
    let brand = null;
    if (a.ng) {
        step('app layer: ' + a.title + ' ' + a.version + ' (twitchng.js/css, icon ' + a.icon + ', main.js + index.html patches)');
        brand = injectBrand(web, a);
        for (const p of brand.main) console.log('  main.js ' + p.n + 'x ' + p.what);
        for (const p of brand.index) console.log('  index.html -' + p.n + ' ' + p.what);
        for (const p of brand.pruned) console.log('  dropped ' + p.path);
    }
    const pruned = a.keepDev ? [] : prune(web);
    if (a.ng) {
        const refs = unusedRefs(web, NG_PRUNE.map((f) => path.basename(f)));
        if (refs.length) die('dropped files are still referenced (keep them or patch the reference): ' + refs.join('; '));
    }
    let upstreamWeb = null;
    try { const v = readJson(path.join(web, 'githubio', 'version', 'version.json')); upstreamWeb = { WebVersion: v.WebVersion, WebTag: v.WebTag }; } catch (e) {}

    step('wrapper app ' + a.id);
    const app = path.join(stage, 'app');
    fs.cpSync(path.join(repo.dir, 'webos', 'app'), app, { recursive: true });
    const ai = readJson(path.join(app, 'appinfo.json'));
    const base = { id: ai.id, version: ai.version, title: ai.title };
    const ngPre = a.ng ? ngPreRelease() : null;
    Object.assign(ai, { id: a.id, version: a.version, title: a.title,
        appDescription: a.ng ? a.title + ' ' + a.version + (ngPre === null ? '' : ' (pre-release' + (ngPre ? ' ' + ngPre : '') + ')')
            + ' - unofficial client for Twitch on LG webOS, pitch-preserving VOD speed'
            : String(ai.appDescription || 'SmartTwitchTV') + ' + sttv-speed ' + ENGINE_VER + ' (pitch-preserving VOD speed)' });
    if (a.ng) brandApp(app, ai, a);
    writeJson(path.join(app, 'appinfo.json'), ai);
    // GPL-3.0 sections 4 + 6: every copy of the app carries the license text (prefer this repository's LICENSE)
    const kitLicense = path.join(KIT, 'LICENSE');
    const upstreamLicense = path.join(repo.dir, 'LICENSE');
    const licenseSrc = fs.existsSync(kitLicense) ? kitLicense : (fs.existsSync(upstreamLicense) ? upstreamLicense : null);
    if (licenseSrc) fs.copyFileSync(licenseSrc, path.join(app, 'LICENSE'));
    const target = a.mode === 'local' ? 'release/index.html' : a.targetUrl;
    patchTarget(path.join(app, 'index.js'), target);
    let pages = null;
    if (a.mode === 'local') fs.cpSync(web, path.join(app, 'release'), { recursive: true });
    else {
        pages = path.join(a.out, 'pages');
        fs.rmSync(pages, { recursive: true, force: true });
        fs.cpSync(web, path.join(pages, 'release'), { recursive: true });
        fs.writeFileSync(path.join(pages, '.nojekyll'), '');
    }

    step('service ' + sid + ' + sttv_media_fetch.js');
    const svc = path.join(stage, 'service');
    fs.cpSync(path.join(repo.dir, 'webos', 'service'), svc, { recursive: true });
    const sj = readJson(path.join(svc, 'services.json')), pj = readJson(path.join(svc, 'package.json'));
    if (!Array.isArray(sj.services) || sj.services.length !== 1) die('services.json: expected exactly one service');
    sj.id = sid; sj.services[0].name = sid; pj.name = sid;
    if (a.ng) sj.description = pj.description = a.title + ' local HLS playlist service';   // standalone app: own name in the metadata
    writeJson(path.join(svc, 'services.json'), sj);
    writeJson(path.join(svc, 'package.json'), pj);
    fs.copyFileSync(SVC_EXT, path.join(svc, 'sttv_media_fetch.js'));
    const mainFile = pj.main || 'hls_service.js';
    insertHook(path.join(svc, mainFile));
    run(process.execPath, ['--check', path.join(svc, mainFile)]);
    const selftest = serviceSelfTest(svc, mainFile, sid);
    console.log('service self-test: ' + JSON.stringify(selftest));

    const info = {
        kit: ENGINE_VER, builtAt: new Date().toISOString(), node: process.version,
        base: { source: repo.source, ref: repo.ref, commit: repo.commit, tags: repo.tags, dirty: repo.dirty, app: base, upstreamWeb,
            bridgeSha256: sha256(fs.readFileSync(path.join(web, 'githubio', 'js', 'webosCompatBridge.js'))) },
        app: { id: a.id, version: a.version, preRelease: a.ng ? ngPre : undefined, title: a.title, mode: a.mode, target, serviceId: sid, v2bDefault: a.v2b, brand: a.brand, engine: ENGINE_VER },
        brand: brand ? { name: 'twitchng', icon: a.icon, sourceUrl: a.sourceUrl || null, tags: brand.tags, mainPatches: brand.main, indexDropped: brand.index,
            pruned: brand.pruned, mainSha256: brand.mainSha256,
            files: Object.fromEntries(NG_WEB.map(([f]) => [f, sha256(fs.readFileSync(path.join(BRAND_DIR, f)))])
                .concat(NG_ASSETS.concat([NG_EMPTY]).map(([f]) => ['variants/' + a.icon + '/' + f, sha256(fs.readFileSync(path.join(BRAND_DIR, 'variants', a.icon, f)))]))) } : null,
        injected: { tag, hook: HOOK, files: Object.fromEntries(ENGINE_FILES.map((f) => [f, sha256(fs.readFileSync(path.join(ENGINE_DIR, f)))]).concat([['sttv_media_fetch.js', sha256(fs.readFileSync(SVC_EXT))]])) },
        pruned, license: licenseSrc ? 'GPL-3.0-only (LICENSE in the app dir)' : null, pages: pages ? { dir: pages, publishAs: a.targetUrl } : null, ipk: null
    };
    if (a.pkg) {
        const ares = findAres(a);
        if (!ares) die('ares-package not found: npm i -g @webos-tools/cli (or --ares PATH, or --no-package)');
        step('package (' + ares + ')');
        const ipkName = a.id + '_' + a.version + '_all.ipk', ipk = path.join(a.out, ipkName);
        fs.rmSync(ipk, { force: true });
        run(ares, ['--no-minify', app, svc, '-o', a.out]);      // byte-identical files (ares-package minifies JS by default)
        if (!fs.existsSync(ipk)) die('ares-package did not produce ' + ipk);
        const v = verifyIpk(ipk, a, tag, sid, mainFile);
        if (v.errs.length) die('IPK check failed: ' + v.errs.join('; '));
        const buf = fs.readFileSync(ipk);
        info.ipk = { file: ipkName, bytes: buf.length, sha256: sha256(buf), files: v.files, unpackedBytes: v.bytes,
            ares: (run(ares, ['--version'], { capture: true }).stdout || '').trim() };
        fs.writeFileSync(path.join(a.out, 'SHA256SUMS'), info.ipk.sha256 + '  ' + ipkName + '\n');
        console.log('IPK ok: ' + ipk + ' (' + (buf.length / 1048576).toFixed(1) + ' MB, ' + v.files + ' files, sha256 ' + info.ipk.sha256 + ')');
    } else console.log('--no-package: staged dirs in ' + stage);
    writeJson(path.join(a.out, 'build-info.json'), info);
    const ipkName = a.id + '_' + a.version + '_all.ipk';
    console.log('\nInstall (Developer Mode, device set up with ares-setup-device):  ares-install -d <device> ' + ipkName);
    console.log("Install (root SSH / Homebrew Channel):  scp " + ipkName + " root@TV:/tmp/ && ssh root@TV \"luna-send -i -f " +
        "luna://com.webos.appInstallService/dev/install '{\\\"id\\\":\\\"" + a.id + "\\\",\\\"ipkUrl\\\":\\\"/tmp/" + ipkName + "\\\",\\\"subscribe\\\":true}'\"");
    if (pages) console.log('Publish ' + pages + '/ so that ' + a.targetUrl + ' serves pages/release/index.html');
}

main();
