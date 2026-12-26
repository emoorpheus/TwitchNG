/*
 * ng-browse.js - Twitch NG data normalization, formatting & browse view helpers.
 * Strict ES5 (old webOS Chromium compatibility). Zero external dependencies.
 * Zero innerHTML with untrusted remote data: all dynamic elements built via textContent.
 */
(function (w) {
    'use strict';
    if (w.NgBrowse) return;

    var RU_MON = ['янв', 'фев', 'мар', 'апр', 'мая', 'июн', 'июл', 'авг', 'сен', 'окт', 'ноя', 'дек'];
    var EN_MON = ['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec'];

    function isRu() {
        var l = '';
        try { l = String(w.localStorage.getItem('app_lang_string') || (w.TwitchNG && w.TwitchNG.lang ? w.TwitchNG.lang() : '') || w.navigator.language || ''); } catch (e) {}
        return l.toLowerCase().indexOf('ru') === 0;
    }

    function tr(en, ru) { return isRu() ? ru : en; }

    function stripTags(s) {
        return String(s || '').replace(/<[^>]*>/g, '').replace(/\s+/g, ' ').trim();
    }

    function cleanLang(s) {
        return String(s || '').replace(/[\[\]\s]/g, '').toUpperCase().slice(0, 4);
    }

    function cleanGame(s) {
        return stripTags(s).replace(/^(?:Started\s+)?(?:Playing|Стрим по|Начата игра в|Играет в)\s+/i, '').trim();
    }

    function compactNum(n) {
        var v = Number(n);
        if (!isFinite(v) || v < 0) return '';
        if (isRu()) {
            if (v >= 1e6) return (Math.round(v / 1e5) / 10).toString().replace('.', ',') + ' млн';
            if (v >= 1e4) return Math.round(v / 1e3) + ' тыс.';
            if (v >= 1e3) return (Math.round(v / 100) / 10).toString().replace('.', ',') + ' тыс.';
            return String(Math.round(v));
        }
        if (v >= 1e6) return (Math.round(v / 1e5) / 10) + 'M';
        if (v >= 1e3) return (Math.round(v / 100) / 10) + 'K';
        return String(Math.round(v));
    }

    function formatUptime(startedAt) {
        if (!startedAt) return '';
        var ms = Date.parse(String(startedAt));
        if (!isFinite(ms)) return stripTags(startedAt);
        var min = Math.max(0, Math.floor((Date.now() - ms) / 60000));
        var h = Math.floor(min / 60), m = min % 60;
        if (isRu()) return h > 0 ? h + ' ч ' + m + ' мин' : m + ' мин';
        return h > 0 ? h + 'h ' + m + 'm' : m + 'm';
    }

    function formatDur(sec) {
        var s = Math.max(0, Math.floor(Number(sec) || 0));
        if (!s) return '';
        var h = Math.floor(s / 3600), m = Math.floor((s % 3600) / 60), ss = s % 60;
        function pad(n) { return n < 10 ? '0' + n : String(n); }
        return h > 0 ? h + ':' + pad(m) + ':' + pad(ss) : pad(m) + ':' + pad(ss);
    }

    function formatShortDate(iso) {
        if (!iso) return '';
        var ms = Date.parse(String(iso));
        if (!isFinite(ms)) return stripTags(iso);
        var d = new Date(ms);
        return isRu() ? d.getDate() + ' ' + RU_MON[d.getMonth()] : EN_MON[d.getMonth()] + ' ' + d.getDate();
    }

    function formatAgo(msTs) {
        if (!msTs) return '';
        var sec = Math.max(0, Math.floor((Date.now() - msTs) / 1000));
        if (sec < 45) return tr('updated just now', 'обновлено только что');
        var min = Math.floor(sec / 60);
        if (min < 60) return isRu() ? 'обновлено ' + min + ' мин назад' : 'updated ' + min + 'm ago';
        var h = Math.floor(min / 60);
        return isRu() ? 'обновлено ' + h + ' ч назад' : 'updated ' + h + 'h ago';
    }

    function thumbUrl(raw, size) {
        var u = String(raw || '');
        if (!u) return '';
        return u.replace('{width}x{height}', size || '640x360').replace('%{width}x%{height}', size || '640x360');
    }

    function avatarUrl(raw, size) {
        var u = String(raw || '');
        if (!u) return '';
        var sz = size || '70x70';
        return u.replace(/-profile_image-\d+x\d+\./i, '-profile_image-' + sz + '.');
    }

    function initials(name) {
        var s = String(name || '?').trim();
        return s.slice(0, 2).toUpperCase();
    }

    function normalizeLive(raw, id) {
        var d = raw || [];
        return {
            kind: 'live',
            id: String(id || d[7] || d[6] || ''),
            raw: d,
            thumb: thumbUrl(d[0], '640x360'),
            channel: stripTags(d[1] || d[6] || ''),
            login: String(d[6] || ''),
            channelId: String(d[14] || ''),
            logo: d[9] ? String(d[9]) : '',
            partner: !!d[10],
            title: stripTags(d[2] || ''),
            game: cleanGame(d[3] || ''),
            gameId: String(d[18] || ''),
            viewers: d[13] !== undefined ? compactNum(d[13]) : stripTags(d[4] || ''),
            viewersNum: Number(d[13]) || 0,
            lang: cleanLang(d[5] || d[15] || ''),
            uptime: d[12] ? formatUptime(d[12]) : stripTags(d[11] || ''),
            isRerun: !!d[8]
        };
    }

    function normalizeVod(raw, id) {
        var d = raw || [];
        var durSec = parseInt(d[11], 10) || parseInt(d[15], 10) || 0;
        var posSec = 0;
        return {
            kind: 'vod',
            id: String(id || d[7] || ''),
            raw: d,
            thumb: thumbUrl(d[0], '640x360'),
            channel: stripTags(d[1] || d[6] || ''),
            login: String(d[6] || ''),
            channelId: String(d[14] || ''),
            logo: d[15] && String(d[15]).indexOf('http') === 0 ? String(d[15]) : '',
            partner: false,
            title: stripTags(d[10] || ''),
            game: cleanGame(d[3] || ''),
            gameId: String(d[16] || ''),
            views: d[13] !== undefined ? compactNum(d[13]) : stripTags(d[4] || ''),
            lang: cleanLang(d[5] || d[9] || ''),
            dur: durSec ? formatDur(durSec) : '',
            durSec: durSec,
            date: d[12] ? formatShortDate(d[12]) : stripTags(d[2] || ''),
            progress: durSec > 0 && posSec > 0 ? Math.min(100, Math.round(posSec / durSec * 100)) : 0
        };
    }

    function normalizeClip(raw, id) {
        var d = raw || [];
        var durSec = parseInt(d[1], 10) || 0;
        return {
            kind: 'clip',
            id: String(id || d[0] || d[7] || ''),
            raw: d,
            thumb: thumbUrl(d[15] || '', '480x272'),
            channel: stripTags(d[4] || d[6] || ''),
            login: String(d[6] || ''),
            channelId: String(d[2] || ''),
            logo: d[5] ? String(d[5]) : '',
            partner: false,
            title: stripTags(d[10] || ''),
            game: cleanGame(d[3] || ''),
            gameId: String(d[18] || ''),
            views: d[13] !== undefined ? compactNum(d[13]) : stripTags(d[14] || ''),
            lang: cleanLang(d[11] || d[17] || ''),
            dur: durSec ? formatDur(durSec) : '',
            durSec: durSec,
            date: d[12] ? formatShortDate(d[12]) : stripTags(d[16] || '')
        };
    }

    function normalizeGame(raw, id) {
        var d = raw || [];
        var meta = stripTags(d[2] || '');
        var nums = meta.match(/[\d,]+/g) || [];
        var chLabel = '';
        var vwLabel = '';
        if (nums.length >= 1) {
            var chNum = parseInt(nums[0].replace(/[^\d]/g, ''), 10) || 0;
            chLabel = (chNum >= 10000
                ? compactNum(chNum)
                : (isRu() ? String(chNum).replace(/\B(?=(\d{3})+(?!\d))/g, ' ') : nums[0])
            ) + ' ' + tr('ch.', 'кан.');
        }
        if (nums.length >= 2) {
            var vwNum = parseInt(nums[1].replace(/[^\d]/g, ''), 10) || 0;
            vwLabel = vwNum > 0 ? compactNum(vwNum) : nums[1];
        }
        return {
            kind: 'game',
            id: String(d[3] || id || ''),
            raw: d,
            thumb: thumbUrl(d[0], '285x380'),
            name: stripTags(d[1] || ''),
            channels: chLabel || meta,
            viewers: vwLabel
        };
    }

    function normalizeChannel(raw, id) {
        var d = raw || [];
        var stream = d[5] || null;
        var isLive = !!(stream && (stream.viewersCount !== undefined || stream.id));
        return {
            kind: 'channel',
            id: String(id || d[1] || d[0] || ''),
            raw: d,
            login: String(d[0] || ''),
            channelId: String(d[1] || ''),
            logo: d[2] ? String(d[2]) : '',
            displayName: stripTags(d[3] || d[0] || ''),
            partner: !!d[4],
            isLive: isLive,
            game: isLive && stream.game && stream.game.displayName ? stream.game.displayName : (stream && stream.game_name ? stream.game_name : ''),
            viewers: isLive && stream.viewersCount !== undefined ? compactNum(stream.viewersCount) : ''
        };
    }

    function normalizeHistory(type, entry) {
        var e = entry || {};
        var d = e.data || [];
        if (type === 'live') {
            var lv = normalizeLive(d, e.id);
            lv.kind = 'history-live';
            lv.watchedAt = e.date ? formatShortDate(new Date(e.date).toISOString()) : '';
            lv.histId = String(e.id || '');
            lv.histType = 'live';
            return lv;
        }
        if (type === 'vod') {
            var vd = normalizeVod(d, e.id);
            vd.kind = 'history-vod';
            vd.watchedAt = e.date ? formatShortDate(new Date(e.date).toISOString()) : '';
            if (e.watched && vd.durSec > 0) vd.progress = Math.min(100, Math.round(e.watched / vd.durSec * 100));
            vd.histId = String(e.id || '');
            vd.histType = 'vod';
            return vd;
        }
        var cl = normalizeClip(d, e.id);
        cl.kind = 'history-clip';
        cl.watchedAt = e.date ? formatShortDate(new Date(e.date).toISOString()) : '';
        cl.histId = String(e.id || '');
        cl.histType = 'clip';
        return cl;
    }

    function normalizeItems(screenType, rawItems) {
        var out = [], i, it;
        if (!rawItems || !rawItems.length) return out;
        for (i = 0; i < rawItems.length; i++) {
            it = rawItems[i];
            if (!it || !it.data || Object.prototype.toString.call(it.data) !== '[object Array]') continue;
            if (screenType === 0) out.push(normalizeLive(it.data, it.id));
            else if (screenType === 1) out.push(normalizeVod(it.data, it.id));
            else if (screenType === 2) out.push(normalizeClip(it.data, it.id));
            else if (screenType === 3) out.push(normalizeGame(it.data, it.id));
            else if (screenType === 4) out.push(normalizeChannel(it.data, it.id));
        }
        return out;
    }

    function sortChannelsLiveFirst(list) {
        return (list || []).slice().sort(function (a, b) {
            if (a.isLive !== b.isLive) return a.isLive ? -1 : 1;
            return String(a.displayName || '').toLowerCase().localeCompare(String(b.displayName || '').toLowerCase());
        });
    }

    function makeEl(doc, tag, cls, text) {
        var el = doc.createElement(tag);
        if (cls) el.className = cls;
        if (typeof text === 'string') el.textContent = text;
        return el;
    }

    function renderAvatar(doc, logo, name, cls) {
        if (logo && (logo.indexOf('http') === 0 || logo.indexOf('data:image/') === 0)) {
            var img = doc.createElement('img');
            img.className = cls;
            img.src = logo;
            img.alt = '';
            return img;
        }
        return makeEl(doc, 'div', cls, initials(name));
    }

    function renderStreamCard(doc, item, eager) {
        var card = makeEl(doc, 'div', 'ng-card');
        var media = makeEl(doc, 'div', 'ng-card-media');
        if (item.thumb) {
            var img = doc.createElement('img');
            img.className = 'ng-card-img';
            img.alt = '';
            img.decoding = 'async';
            if (eager === false) {
                img.setAttribute('data-ng-src', item.thumb);
            } else {
                img.src = item.thumb;
                try { img.fetchPriority = 'high'; } catch (e) {}
            }
            media.appendChild(img);
        }
        if (item.kind === 'live' || item.kind === 'history-live') {
            if (item.viewers) {
                var b = makeEl(doc, 'div', 'ng-badge-bl');
                b.appendChild(makeEl(doc, 'span', 'ng-live-dot'));
                b.appendChild(doc.createTextNode(item.viewers));
                media.appendChild(b);
            }
        } else {
            if (item.dur) media.appendChild(makeEl(doc, 'div', 'ng-badge-br', item.dur));
            if (item.views) media.appendChild(makeEl(doc, 'div', 'ng-badge-bl', item.views));
        }
        if (item.progress > 0) {
            var bar = makeEl(doc, 'div', 'ng-watch-bar');
            var fill = makeEl(doc, 'div', 'ng-watch-fill');
            fill.style.width = item.progress + '%';
            bar.appendChild(fill);
            media.appendChild(bar);
        }
        card.appendChild(media);

        var foot = makeEl(doc, 'div', 'ng-card-foot');
        foot.appendChild(renderAvatar(doc, avatarUrl(item.logo, '70x70'), item.channel, 'ng-card-avatar'));
        var txt = makeEl(doc, 'div', 'ng-card-text');
        var r1 = makeEl(doc, 'div', 'ng-card-row1');
        r1.appendChild(makeEl(doc, 'div', 'ng-card-name', item.channel));
        if (item.partner) r1.appendChild(makeEl(doc, 'span', 'ng-verified-dot ng-ico-check'));
        if (item.lang) r1.appendChild(makeEl(doc, 'span', 'ng-lang-chip', item.lang));
        txt.appendChild(r1);
        if (item.title) txt.appendChild(makeEl(doc, 'div', 'ng-card-title', item.title));
        var parts = [];
        if (item.game) parts.push(item.game);
        if (item.uptime) parts.push(item.uptime);
        else if (item.date) parts.push(item.date);
        if (item.watchedAt) parts.push(tr('watched ', 'смотрели ') + item.watchedAt);
        if (parts.length) txt.appendChild(makeEl(doc, 'div', 'ng-card-meta', parts.join(' · ')));
        foot.appendChild(txt);
        card.appendChild(foot);
        return card;
    }

    function renderGameCard(doc, item, eager) {
        var card = makeEl(doc, 'div', 'ng-card');
        var media = makeEl(doc, 'div', 'ng-card-media ng-game-media');
        if (item.thumb) {
            var img = doc.createElement('img');
            img.className = 'ng-card-img';
            img.alt = '';
            img.decoding = 'async';
            if (eager === false) {
                img.setAttribute('data-ng-src', item.thumb);
            } else {
                img.src = item.thumb;
                try { img.fetchPriority = 'high'; } catch (e) {}
            }
            media.appendChild(img);
        }
        if (item.viewers) {
            var b = makeEl(doc, 'div', 'ng-badge-bl');
            b.appendChild(makeEl(doc, 'span', 'ng-live-dot'));
            b.appendChild(doc.createTextNode(item.viewers));
            media.appendChild(b);
        }
        card.appendChild(media);
        card.appendChild(makeEl(doc, 'div', 'ng-game-title', item.name));
        if (item.channels) card.appendChild(makeEl(doc, 'div', 'ng-game-sub', item.channels));
        return card;
    }

    function renderChannelCard(doc, item) {
        var card = makeEl(doc, 'div', 'ng-ch-card');
        var wrap = makeEl(doc, 'div', 'ng-ch-avatar-wrap' + (item.isLive ? ' ng-is-live' : ''));
        wrap.appendChild(renderAvatar(doc, item.logo, item.displayName, 'ng-ch-avatar'));
        card.appendChild(wrap);
        var nr = makeEl(doc, 'div', 'ng-ch-name-row');
        nr.appendChild(makeEl(doc, 'div', 'ng-ch-name', item.displayName));
        if (item.partner) nr.appendChild(makeEl(doc, 'span', 'ng-verified-dot ng-ico-check'));
        card.appendChild(nr);
        if (item.isLive) {
            card.appendChild(makeEl(doc, 'div', 'ng-ch-status ng-ch-status-live', 'LIVE' + (item.viewers ? ' · ' + item.viewers : '')));
            if (item.game) card.appendChild(makeEl(doc, 'div', 'ng-ch-game', item.game));
        } else {
            card.appendChild(makeEl(doc, 'div', 'ng-ch-status ng-ch-status-off', tr('Offline', 'Офлайн')));
        }
        return card;
    }

    function renderSkeletonGrid(doc, cols, count) {
        var grid = makeEl(doc, 'div', 'ng-grid-track ng-grid-' + cols);
        var i, c, foot, txt;
        for (i = 0; i < count; i++) {
            c = makeEl(doc, 'div', 'ng-card');
            c.appendChild(makeEl(doc, 'div', cols === 5 ? 'ng-card-media ng-game-media ng-skel-media' : 'ng-skel-media'));
            foot = makeEl(doc, 'div', 'ng-card-text');
            foot.appendChild(makeEl(doc, 'div', 'ng-skel-line'));
            foot.appendChild(makeEl(doc, 'div', 'ng-skel-line ng-short'));
            c.appendChild(foot);
            grid.appendChild(c);
        }
        return grid;
    }

    function buildContextActions(item, handlers) {
        var rows = [];
        if (!item) return rows;
        var kind = String(item.kind || '');
        if (kind === 'live' || kind === 'vod' || kind === 'clip' || kind.indexOf('history-') === 0) {
            rows.push({ ico: 'ng-ico-play', label: tr('Watch now', 'Смотреть'), action: handlers.play });
        }
        if (kind === 'live' && handlers && handlers.playRewindVod) {
            rows.push({ ico: 'ng-ico-rewind', label: tr('Watch as VOD (rewind & speed)', 'Смотреть как VOD (перемотка)'), action: handlers.playRewindVod });
        }
        if (item.login || item.channelId) {
            rows.push({ ico: 'ng-ico-user', label: tr('Open channel', 'Открыть канал'), action: handlers.openChannel });
        }
        if (item.gameId && item.game) {
            rows.push({ ico: 'ng-ico-gamepad', label: tr('Open category', 'Открыть категорию'), action: handlers.openGame });
        }
        if (item.histId && item.histType) {
            rows.push({ ico: 'ng-ico-trash', label: tr('Remove from history', 'Удалить из истории'), action: handlers.removeHistory });
        }
        return rows;
    }

    w.NgBrowse = {
        isRu: isRu,
        tr: tr,
        compactNum: compactNum,
        formatUptime: formatUptime,
        formatDur: formatDur,
        formatShortDate: formatShortDate,
        formatAgo: formatAgo,
        thumbUrl: thumbUrl,
        avatarUrl: avatarUrl,
        cleanLang: cleanLang,
        cleanGame: cleanGame,
        normalizeLive: normalizeLive,
        normalizeVod: normalizeVod,
        normalizeClip: normalizeClip,
        normalizeGame: normalizeGame,
        normalizeChannel: normalizeChannel,
        normalizeHistory: normalizeHistory,
        normalizeItems: normalizeItems,
        sortChannelsLiveFirst: sortChannelsLiveFirst,
        renderStreamCard: renderStreamCard,
        renderGameCard: renderGameCard,
        renderChannelCard: renderChannelCard,
        renderSkeletonGrid: renderSkeletonGrid,
        renderAvatar: renderAvatar,
        buildContextActions: buildContextActions
    };
})(window);
