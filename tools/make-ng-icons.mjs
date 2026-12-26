// make-ng-icons.mjs - Twitch NG UI icons: the vendored Lucide SVGs (brand/twitchng/src/icons/lucide, ISC, see LICENSE there)
// -> brand/twitchng/web/ng-icons.css: each upstream icon-font class (and a few ng-ico-* helpers) becomes a CSS mask filled with
// currentColor, so icons follow the text colour / focus state like the old font did, but in one consistent outline style.
// Style (owner pick, pre-release 06: variant B "sharp"): square line caps, mitred joins, square rect corners (rx / ry dropped),
// stroke 2.5 - crisper at TV distance than Lucide's round default. --style round = the stock Lucide look.
// Usage: node tools/make-ng-icons.mjs [--style sharp|round] [--stroke 2.5]
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const SRC = path.join(ROOT, 'brand/twitchng/src/icons/lucide'), OUT = path.join(ROOT, 'brand/twitchng/web/ng-icons.css');
const argv = process.argv.slice(2), opt = (k, d) => (argv.indexOf(k) >= 0 ? argv[argv.indexOf(k) + 1] : d);
const STYLE = opt('--style', 'sharp'), STROKE = opt('--stroke', STYLE === 'sharp' ? '2.5' : '2.25');
if (!/^(sharp|round)$/.test(STYLE) || !/^\d(\.\d+)?$/.test(STROKE)) { console.error('bad --style / --stroke'); process.exit(2); }
// upstream class (icons.css / main.js) -> Lucide icon
const MAP = [
    ['icon-search', 'search'], ['icon-user', 'user-round'], ['icon-play', 'radio'], ['icon-star', 'star'],
    ['icon-gamepad', 'gamepad-2'], ['icon-movie-play', 'square-play'], ['icon-movie', 'clapperboard'], ['icon-history', 'history'],
    ['icon-blocked', 'ban'], ['icon-arrow-left', 'chevron-left'], ['icon-arrow-right', 'arrow-right'], ['icon-refresh', 'refresh-cw'],
    ['icon-options', 'ellipsis-vertical'], ['icon-circle', 'circle'], ['icon-return', 'corner-down-left'],
    // side-menu bottom entries and player/drawer helpers: ng-ico-* is set directly by our UI layer
    ['ng-ico-settings', 'settings'], ['ng-ico-about', 'info'], ['ng-ico-controls', 'keyboard'], ['ng-ico-exit', 'power'],
    ['ng-ico-news', 'sparkles'], ['ng-ico-viewers', 'users'], ['ng-ico-eye', 'eye'], ['ng-ico-play', 'play'],
    ['ng-ico-pause', 'pause'], ['ng-ico-next', 'skip-forward'], ['ng-ico-back', 'skip-back'], ['ng-ico-rewind', 'rotate-ccw'],
    ['ng-ico-speed', 'gauge'], ['ng-ico-quality', 'sliders'], ['ng-ico-chat', 'message-square'], ['ng-ico-chat-off', 'message-square-off'],
    ['ng-ico-heart', 'heart'], ['ng-ico-feed', 'list-video'], ['ng-ico-more', 'more-horizontal'], ['ng-ico-check', 'check'],
    ['ng-ico-close', 'x'], ['ng-ico-chevron-left', 'chevron-left'], ['ng-ico-chevron-right', 'chevron-right'],
    ['ng-ico-clock', 'clock'], ['ng-ico-stats', 'activity'], ['ng-ico-subtitles', 'subtitles'], ['ng-ico-volume', 'volume-2'],
    ['ng-ico-volume-mute', 'volume-x'], ['ng-ico-pip', 'picture-in-picture-2'], ['ng-ico-multi', 'layout-grid'],
    ['ng-ico-side-by-side', 'columns-2'], ['ng-ico-screen-off', 'monitor-off'], ['ng-ico-external', 'external-link'],
    ['ng-ico-audio', 'volume-1'], ['ng-ico-globe', 'globe'], ['ng-ico-send', 'send'], ['ng-ico-radio', 'radio'],
    ['ng-ico-video', 'video'], ['ng-ico-clapperboard', 'clapperboard'], ['ng-ico-refresh', 'refresh-cw'],
    // self-owned app shell, hubs, search, settings & dialogs
    ['ng-ico-bell', 'bell'], ['ng-ico-bookmark', 'bookmark'], ['ng-ico-check-circle', 'check-circle'],
    ['ng-ico-cpu', 'cpu'], ['ng-ico-filter', 'filter'], ['ng-ico-flame', 'flame'], ['ng-ico-help', 'help-circle'],
    ['ng-ico-home', 'home'], ['ng-ico-login', 'log-in'], ['ng-ico-logout', 'log-out'], ['ng-ico-palette', 'palette'],
    ['ng-ico-plus', 'plus'], ['ng-ico-trash', 'trash-2'], ['ng-ico-wifi', 'wifi'],
    ['ng-ico-search', 'search'], ['ng-ico-gamepad', 'gamepad-2'], ['ng-ico-history', 'history'],
    ['ng-ico-user', 'user-round'], ['ng-ico-star', 'star'], ['ng-ico-tv', 'tv'], ['ng-ico-shield', 'shield'],
    ['ng-ico-sliders', 'sliders-horizontal'], ['ng-ico-users', 'users'],
    // switch rows (a game's / channel's Videos - Clips - Follow, "Play all")
    ['icon-play-1', 'play'], ['icon-heart-o', 'heart'], ['icon-heart', 'heart'],
    // player controls & dialogs (all remaining upstream icons.css classes)
    ['icon-pause', 'pause'], ['icon-rewind', 'rotate-ccw'], ['icon-next', 'skip-forward'], ['icon-back', 'skip-back'],
    ['icon-speedometer', 'gauge'], ['icon-videocamera', 'video'], ['icon-screen-off', 'monitor-off'],
    ['icon-volume', 'volume-2'], ['icon-speaker', 'volume-1'], ['icon-mute', 'volume-x'],
    ['icon-vol-level-0', 'volume-x'], ['icon-vol-level-1', 'volume'], ['icon-vol-level-2', 'volume-1'],
    ['icon-vol-level-3', 'volume-2'], ['icon-vol-level-4', 'volume-2'],
    ['icon-resize-up', 'maximize'], ['icon-resize-down', 'minimize'], ['icon-pp', 'picture-in-picture-2'],
    ['icon-chat', 'message-square'], ['icon-chat-stop', 'message-square-off'], ['icon-chat-settings', 'sliders-horizontal'],
    ['icon-chat-brig', 'sun'], ['icon-chat-pos', 'panel-right'], ['icon-chat-size', 'fold-horizontal'],
    ['icon-chat-font', 'type'], ['icon-chat-delay', 'timer'], ['icon-status', 'activity'],
    ['icon-proxy', 'shield'], ['icon-levels', 'sliders'], ['icon-globe', 'globe'],
    ['icon-remote-control', 'tv'], ['icon-control', 'tv'], ['icon-external', 'external-link'],
    ['icon-closed-captioning', 'subtitles'], ['icon-multi', 'layout-grid'], ['icon-filmstrip', 'film'],
    ['icon-keyboard', 'keyboard'], ['icon-feed', 'list-video'], ['icon-preview', 'eye'],
    ['icon-side-by-side', 'columns-2'], ['icon-user-plus', 'user-plus'], ['icon-users', 'users'],
    ['icon-settings', 'settings'], ['icon-offset', 'timer'],
    ['icon-key-left', 'chevron-left'], ['icon-key-right', 'chevron-right'], ['icon-key-up', 'chevron-up'], ['icon-key-down', 'chevron-down'],
    ['icon-pg-up', 'chevrons-up'], ['icon-pg-down', 'chevrons-down']
];
const uri = (name) => {
    let svg = fs.readFileSync(path.join(SRC, name + '.svg'), 'utf8').replace(/<!--[\s\S]*?-->/g, '').replace(/\s*class="[^"]*"/, '')
        .replace(/stroke="currentColor"/, 'stroke="#000"').replace(/stroke-width="[^"]*"/, 'stroke-width="' + STROKE + '"');
    if (STYLE === 'sharp') {
        svg = svg.replace(/stroke-linecap="round"/, 'stroke-linecap="square"').replace(/stroke-linejoin="round"/, 'stroke-linejoin="miter"')
            .replace(/(<rect\b[^>]*?)\s+r[xy]="[^"]*"/g, '$1').replace(/(<rect\b[^>]*?)\s+r[xy]="[^"]*"/g, '$1');
        if (!/stroke-linecap="square"/.test(svg) || !/stroke-linejoin="miter"/.test(svg)) throw new Error(name + ': no round caps / joins to replace');
    }
    svg = svg.replace(/\s+/g, ' ').trim();
    return 'data:image/svg+xml;base64,' + Buffer.from(svg).toString('base64');
};
// icon-* (upstream font classes) are replaced across all UI containers so zero legacy icons.woff2 glyphs leak into any screen;
// ng-ico-* are our own helper classes and work anywhere under html.ng-ui
const SCOPES = [
    '.ng-icons', '.stream_cell_period', '#scene2', '#scenefeed', '#user_feed', '#dialog_controls',
    '#settings_holder', '#screens_holder', '#topbar', '#controls_div', '#side_panel_new_holder',
    '#dialog_vod_start', '#dialog_end_stream', '#chat_container0', '#chat_container1', '#chat_send',
    '#dialog_settings', '#dialog_codecs', '#chat_options', '#dialog_thumb_opt', '#dialog_hist_setting',
    '.controls_holder', '#controls_holder', '.pause_button', '.next_button', '.back_button', '.playerinfo'
];
let css = '/* ng-icons.css - GENERATED by tools/make-ng-icons.mjs (--style ' + STYLE + ' --stroke ' + STROKE + ') from brand/twitchng/src/icons/lucide\n' +
    ' * (Lucide, ISC). Do not edit. */\n';
for (const [cls, name] of MAP) {
    const sel = cls.startsWith('icon-')
        ? SCOPES.map((c) => 'html.ng-ui ' + c + ' .' + cls + '::before').concat(['html.ng-ui .' + cls + '.pause_button3d::before', 'html.ng-ui .pause_button3d.' + cls + '::before']).join(', ')
        : 'html.ng-ui .' + cls + '::before';
    css += sel + ' { content: "" !important; font-family: inherit !important; display: inline-block; width: 1em; height: 1em; vertical-align: -.14em;\n' +
        '    transform: none !important; background-color: currentColor; -webkit-mask: url("' + uri(name) + '") center / contain no-repeat; mask: url("' + uri(name) + '") center / contain no-repeat; }\n';
}
// Context overrides and optical centering for flex buttons / rail / pills / dialogs
css += 'html.ng-ui #dialog_vod_1 .icon-play::before { -webkit-mask: url("' + uri('play') + '") center / contain no-repeat; mask: url("' + uri('play') + '") center / contain no-repeat; }\n';
css += 'html.ng-ui .ng-osd-btn::before, html.ng-ui .ng-osd-drawer-row-ico::before, html.ng-ui .ng-osd-badge-ico::before,\n' +
    'html.ng-ui .ng-app-ico::before, html.ng-ui .ng-nav-ico::before, html.ng-ui .ng-pill-ico::before,\n' +
    'html.ng-ui .ng-btn-ico::before, html.ng-ui .ng-set-cat-ico::before, html.ng-ui .ng-drawer-row-ico::before,\n' +
    'html.ng-ui .ng-verified-dot::before, html.ng-ui .ng-osd-verified::before, html.ng-ui .ng-empty-ico::before,\n' +
    'html.ng-ui .ng-osd-drawer-row-right .ng-ico-check::before, html.ng-ui .ng-drawer-row .ng-ico-check::before,\n' +
    'html.ng-ui .ng-modal-card [class*="ng-ico-"]::before,\n' +
    'html.ng-ui .pause_button::before, html.ng-ui .controls_button i::before, html.ng-ui .stream_cell_period i::before,\n' +
    'html.ng-ui .side_panel_movel_new_text i::before, html.ng-ui .dialog_vod_text i::before, html.ng-ui .dialog_end_stream_text i::before,\n' +
    'html.ng-ui .button_chat i::before { vertical-align: 0 !important; }\n';
fs.writeFileSync(OUT, css);
console.log('ng-icons.css: ' + MAP.length + ' icons, ' + css.length + ' bytes, style ' + STYLE + ', stroke ' + STROKE);
