/*
 * ng-player.js - Twitch NG self-owned cinema player OSD & slide-over drawers.
 * Strict ES5 (old webOS Chromium compatibility). Zero external dependencies.
 * Drives window.TwitchNGCore (injected by build/build-app.mjs) and window.STTVSpeed.
 * Keeps #scene2 transparent for LG webOS hardware video punch-through.
 */
(function (w) {
    'use strict';

    var doc = w.document;
    var root = doc && doc.documentElement;
    if (!doc || !root || w.NgPlayer) return;

    var SPEEDS = [0.25, 0.5, 0.75, 1, 1.25, 1.5, 2];
    var AUTO_HIDE_MS = 4500;
    var osdEl = null;
    var els = {};
    var isOpen = false;
    var activeZone = 'dock'; // 'timeline' | 'dock' | 'drawer'
    var dockIndex = 1;       // default focus on Hero Play/Pause
    var dockItems = [];
    var activeDrawer = '';   // '' | 'speed' | 'quality' | 'more'
    var drawerIndex = 0;
    var drawerItems = [];
    var hideTimer = null;
    var tickTimer = null;
    var mockState = null;

    function isLangRu() {
        var l = '';
        try { l = String(w.localStorage.getItem('app_lang_string') || w.navigator.language || ''); } catch (e) {}
        return l.toLowerCase().indexOf('ru') === 0;
    }

    function t(en, ru) {
        return isLangRu() ? ru : en;
    }

    function core() {
        return w.TwitchNGCore || null;
    }

    function hasClass(el, c) {
        return !!el && (' ' + (el.className || '') + ' ').indexOf(' ' + c + ' ') >= 0;
    }

    function setClass(el, c, on) {
        if (!el || hasClass(el, c) === !!on) return;
        el.className = on
            ? (el.className ? el.className + ' ' : '') + c
            : (' ' + el.className + ' ').replace(' ' + c + ' ', ' ').replace(/^\s+|\s+$/g, '');
    }

    function make(tag, cls, text) {
        var el = doc.createElement(tag);
        if (cls) el.className = cls;
        if (typeof text === 'string') el.textContent = text;
        return el;
    }

    function formatTime(sec) {
        var s = Math.max(0, Math.floor(Number(sec) || 0));
        var h = Math.floor(s / 3600);
        var m = Math.floor((s % 3600) / 60);
        var ss = s % 60;
        function pad(n) { return n < 10 ? '0' + n : String(n); }
        return h > 0 ? h + ':' + pad(m) + ':' + pad(ss) : pad(m) + ':' + pad(ss);
    }

    function formatDelta(sec) {
        var d = Math.round(Number(sec) || 0);
        if (!d) return '';
        return (d > 0 ? '+' : '−') + formatTime(Math.abs(d));
    }

    function textOf(id) {
        var el = doc.getElementById(id);
        return el ? String(el.textContent || '').replace(/\s+/g, ' ').trim() : '';
    }

    function isScene2Visible() {
        if (mockState && typeof mockState.scene2 === 'boolean') return mockState.scene2;
        var c = core();
        if (c && c.isScene2Visible) return !!c.isScene2Visible();
        var s2 = doc.getElementById('scene2');
        return !!s2 && parseFloat(w.getComputedStyle(s2).opacity || '0') > 0.1;
    }

    function hasBlockingOverlay() {
        if (mockState) return !!mockState.blocked;
        var c = core();
        if (c) {
            if (c.isEndDialog && c.isEndDialog()) return true;
            if (c.isVodStartDialog && c.isVodStartDialog()) return true;
            if (c.isUserFeed && c.isUserFeed()) return true;
            if (c.isMultiDialog && c.isMultiDialog()) return true;
        }
        var ids = ['dialog_vod_start', 'dialog_end_stream', 'chat_send', 'main_dialog_exit', 'dialog_about', 'dialog_controls'];
        var i, el;
        for (i = 0; i < ids.length; i++) {
            el = doc.getElementById(ids[i]);
            if (el && el.style && el.style.display !== 'none' && !hasClass(el, 'hide') && parseFloat(w.getComputedStyle(el).opacity || '1') > 0.1) {
                if (w.getComputedStyle(el).visibility !== 'hidden') return true;
            }
        }
        return false;
    }

    function ctrlValueLabel(c, k) {
        if (!c || !k) return '';
        try {
            var ctrl = c.getControl ? c.getControl(k) : null;
            if (!ctrl || !ctrl.values || typeof ctrl.defaultValue !== 'number') return '';
            var v = ctrl.values[ctrl.defaultValue];
            return v !== undefined && v !== null ? String(v) : '';
        } catch (e) { return ''; }
    }

    function parseStats() {
        var out = {}, qTxt = textOf('stream_quality'), sTxt = textOf('stream_status'), parts, i, colon, k, v;
        var combined = (qTxt ? qTxt + '\n' : '') + (sTxt || '');
        if (!combined.replace(/\s+/g, '')) return null;
        parts = combined.split(/\s*(?:\n|\||•)\s*/);
        for (i = 0; i < parts.length; i++) {
            if (!parts[i]) continue;
            colon = parts[i].indexOf(':');
            if (colon > 0) {
                k = parts[i].slice(0, colon).trim();
                v = parts[i].slice(colon + 1).trim();
                if (k && v) out[k] = v;
            }
        }
        return Object.keys(out).length ? out : null;
    }

    function getSnapshot() {
        if (mockState) return mockState;
        var c = core();
        var k = c && c.getKeys ? c.getKeys() : null;
        var mode = c && c.getMode ? c.getMode() : 'live';
        var time = c && c.getTime ? c.getTime() : { cur: 0, dur: 0, buf: 0, jumpTo: 0, jumpDelta: 0, isJumping: false };
        var speedIdx = c && c.getSpeedIndex ? c.getSpeedIndex() : 3;
        var speedVal = SPEEDS[speedIdx] || 1;
        if (w.STTVSpeed && typeof w.STTVSpeed.status === 'function') {
            try {
                var st = w.STTVSpeed.status();
                if (st && typeof st.rate === 'number' && st.rate > 0) speedVal = st.rate;
            } catch (e) {}
        }
        var qs = c && c.getQualities ? c.getQualities() : { items: [], active: 0 };
        var qLabel = 'Auto';
        if (qs.items && qs.items[qs.active]) {
            var q = qs.items[qs.active];
            qLabel = q.id || 'Auto';
        }
        var iconEl = doc.getElementById('stream_info_icon');
        var iconImg = iconEl && iconEl.tagName === 'IMG' ? iconEl : (iconEl && iconEl.querySelector ? iconEl.querySelector('img') : null);
        var avatar = iconImg && iconImg.src && (iconImg.src.indexOf('http') === 0 || iconImg.src.indexOf('data:image/') === 0) ? iconImg.src : '';

        // Real upstream #stream_info_name may contain .partnericon_text badge and .partnericon_img verified check
        var nameEl = doc.getElementById('stream_info_name');
        var channel = '', badgeTxt = '', verified = false;
        if (nameEl) {
            var badgeEl = nameEl.querySelector ? nameEl.querySelector('.partnericon_text') : null;
            if (badgeEl) badgeTxt = String(badgeEl.textContent || '').replace(/\s+/g, ' ').trim();
            var verEl = nameEl.querySelector ? nameEl.querySelector('.partnericon_img') : null;
            if (verEl && !hasClass(verEl, 'opacity_zero')) verified = true;
            channel = String(nameEl.textContent || '').replace(/\s+/g, ' ').trim();
            if (badgeTxt && channel.indexOf(badgeTxt) >= 0) {
                channel = channel.replace(badgeTxt, '').replace(/\s+/g, ' ').trim();
            }
        }
        var game = textOf('stream_info_game').replace(/^(?:Playing|Стрим по)\s+/i, '').trim();
        var viewers = textOf('stream_live_viewers');
        var liveTime = textOf('stream_live_time');
        var watchTime = textOf('stream_watching_time');
        var metaParts = [];
        if (viewers) metaParts.push(viewers);
        if (liveTime) metaParts.push(liveTime);
        else if (watchTime) metaParts.push(watchTime);

        var followed = false;
        if (c && k && k.follow !== undefined && c.getControl) {
            var fc = c.getControl(k.follow);
            if (fc && typeof fc.defaultValue === 'number') followed = fc.defaultValue === 1;
        }
        var statsShown = c && c.isStatsShown ? !!c.isStatsShown() : false;
        return {
            mode: mode,
            playing: c && c.isPlaying ? !!c.isPlaying() : true,
            channel: channel || 'Channel',
            title: textOf('stream_info_title') || '',
            game: game,
            badge: badgeTxt || mode.toUpperCase(),
            meta: metaParts.join('  •  '),
            clock: textOf('stream_clock') || textOf('label_clock') || '',
            avatar: avatar,
            verified: verified,
            lang: '',
            cur: time.cur || 0,
            dur: time.dur || 0,
            buf: time.buf || 0,
            isJumping: !!time.isJumping,
            jumpTo: time.jumpTo || 0,
            jumpDelta: time.jumpDelta || 0,
            speed: speedVal,
            speedIndex: speedIdx,
            qualityLabel: qLabel,
            qualities: qs.items || [],
            qualityIndex: qs.active || 0,
            chatShown: c && c.isChatShown ? !!c.isChatShown() : false,
            statsShown: statsShown,
            hasNext: c && c.hasNext ? !!c.hasNext() : false,
            hasPrev: c && c.hasPrev ? !!c.hasPrev() : false,
            followed: followed,
            stats: statsShown ? parseStats() : null
        };
    }

    function buildDom() {
        var scene2 = doc.getElementById('scene2');
        if (!scene2) return null;
        if (osdEl && osdEl.parentNode) return osdEl;

        osdEl = make('div', '');
        osdEl.id = 'ng_player_osd';

        osdEl.appendChild(make('div', 'ng-osd-top-scrim'));
        osdEl.appendChild(make('div', 'ng-osd-bottom-scrim'));

        // Top Bar
        var topbar = make('div', 'ng-osd-topbar');
        var idWrap = make('div', 'ng-osd-identity');
        els.avatar = make('img', 'ng-osd-avatar ng-osd-avatar-empty');
        els.avatar.alt = '';
        var textWrap = make('div', 'ng-osd-text');
        var line1 = make('div', 'ng-osd-line1');
        els.channel = make('span', 'ng-osd-channel', '');
        els.verified = make('span', 'ng-osd-verified ng-ico-check');
        els.verified.style.display = 'none';
        els.pill = make('span', 'ng-osd-pill ng-osd-pill-live', 'LIVE');
        els.lang = make('span', 'ng-osd-chip', '');
        els.lang.style.display = 'none';
        els.speedChip = make('span', 'ng-osd-chip ng-osd-chip-speed', '');
        els.speedChip.style.display = 'none';
        line1.appendChild(els.channel);
        line1.appendChild(els.verified);
        line1.appendChild(els.pill);
        line1.appendChild(els.lang);
        line1.appendChild(els.speedChip);
        els.title = make('div', 'ng-osd-title', '');
        els.meta = make('div', 'ng-osd-meta', '');
        textWrap.appendChild(line1);
        textWrap.appendChild(els.title);
        textWrap.appendChild(els.meta);
        idWrap.appendChild(els.avatar);
        idWrap.appendChild(textWrap);

        var rightWrap = make('div', 'ng-osd-right');
        els.clock = make('div', 'ng-osd-clock', '');
        els.stats = make('div', 'ng-osd-stats');
        rightWrap.appendChild(els.clock);
        rightWrap.appendChild(els.stats);

        topbar.appendChild(idWrap);
        topbar.appendChild(rightWrap);
        osdEl.appendChild(topbar);

        // Bottom cluster
        var bottom = make('div', 'ng-osd-bottom');
        var tooltipRow = make('div', 'ng-osd-tooltip-row');
        els.tooltip = make('div', 'ng-osd-tooltip', '');
        tooltipRow.appendChild(els.tooltip);

        var tWrap = make('div', 'ng-osd-timeline-wrap');
        els.timeCur = make('span', 'ng-osd-time', '00:00');
        els.trackHit = make('div', 'ng-osd-track-hit');
        els.track = make('div', 'ng-osd-track');
        els.buf = make('div', 'ng-osd-buf');
        els.fill = make('div', 'ng-osd-fill');
        els.thumb = make('div', 'ng-osd-thumb');
        els.seekPill = make('div', 'ng-osd-seek-pill', '');
        els.track.appendChild(els.buf);
        els.track.appendChild(els.fill);
        els.track.appendChild(els.thumb);
        els.trackHit.appendChild(els.track);
        els.trackHit.appendChild(els.seekPill);
        els.timeDur = make('span', 'ng-osd-time', '00:00');
        tWrap.appendChild(els.timeCur);
        tWrap.appendChild(els.trackHit);
        tWrap.appendChild(els.timeDur);
        els.timeline = tWrap;

        var dock = make('div', 'ng-osd-dock');
        els.dockLeft = make('div', 'ng-osd-dock-left');
        els.dockRight = make('div', 'ng-osd-dock-right');
        dock.appendChild(els.dockLeft);
        dock.appendChild(els.dockRight);

        bottom.appendChild(tooltipRow);
        bottom.appendChild(tWrap);
        bottom.appendChild(dock);
        osdEl.appendChild(bottom);

        // Drawer Backdrop + Slide-Over Drawer
        els.drawerBackdrop = make('div', 'ng-osd-drawer-backdrop');
        els.drawer = make('div', 'ng-osd-drawer');
        var dHead = make('div', 'ng-osd-drawer-head');
        var dTitleWrap = make('div', '');
        els.drawerTitle = make('div', 'ng-osd-drawer-title', '');
        els.drawerSub = make('div', 'ng-osd-drawer-sub', '');
        dTitleWrap.appendChild(els.drawerTitle);
        dTitleWrap.appendChild(els.drawerSub);
        dHead.appendChild(dTitleWrap);
        els.drawerList = make('div', 'ng-osd-drawer-list');
        els.drawerFoot = make('div', 'ng-osd-drawer-foot');
        els.drawerFoot.appendChild(make('span', '', t('OK — Select', 'OK — Выбрать')));
        els.drawerFoot.appendChild(make('span', '', t('Back — Close', 'Назад — Закрыть')));
        els.drawer.appendChild(dHead);
        els.drawer.appendChild(els.drawerList);
        els.drawer.appendChild(els.drawerFoot);

        osdEl.appendChild(els.drawerBackdrop);
        osdEl.appendChild(els.drawer);

        scene2.appendChild(osdEl);
        return osdEl;
    }

    function buildDock(snap) {
        els.dockLeft.innerHTML = '';
        els.dockRight.innerHTML = '';
        dockItems = [];

        function addBtn(container, item) {
            var cls = 'ng-osd-btn ' + (item.ico || '');
            if (item.hero) cls += ' ng-osd-btn-hero';
            else if (!item.text) cls += ' ng-osd-btn-icon-only';
            if (item.active) cls += ' ng-osd-btn-active';
            if (item.disabled) cls += ' ng-osd-btn-disabled';
            var btn = make('button', cls);
            btn.type = 'button';
            btn.setAttribute('data-ng-id', item.id);
            if (item.text) {
                btn.appendChild(make('span', 'ng-osd-btn-label', item.text));
            }
            item.el = btn;
            btn.onclick = function (ev) {
                if (ev && ev.stopPropagation) ev.stopPropagation();
                if (!item.disabled && item.action) item.action();
            };
            container.appendChild(btn);
            dockItems.push(item);
        }

        // Left transport cluster
        addBtn(els.dockLeft, {
            id: 'prev',
            ico: 'ng-ico-back',
            tip: t('Previous', 'Предыдущее'),
            disabled: !snap.hasPrev && snap.mode === 'live',
            action: function () { var c = core(); if (c && c.playPrev) c.playPrev(); }
        });
        addBtn(els.dockLeft, {
            id: 'play',
            ico: snap.playing ? 'ng-ico-pause' : 'ng-ico-play',
            hero: true,
            tip: snap.playing ? t('Pause', 'Пауза') : t('Play', 'Воспроизвести'),
            action: function () {
                if (mockState) { mockState.playing = !mockState.playing; refresh(); return; }
                var c = core();
                if (c && c.togglePlay) c.togglePlay();
                setTimeout(refresh, 80);
            }
        });
        addBtn(els.dockLeft, {
            id: 'next',
            ico: 'ng-ico-next',
            tip: t('Next', 'Следующее'),
            disabled: !snap.hasNext && snap.mode === 'live',
            action: function () { var c = core(); if (c && c.playNext) c.playNext(); }
        });

        // Right utility cluster (clean, spacious — secondary options live in More drawer)
        if (snap.mode === 'vod' || snap.mode === 'clip') {
            var spTxt = (Math.round(snap.speed * 100) / 100) + '×';
            addBtn(els.dockRight, {
                id: 'speed',
                ico: 'ng-ico-speed',
                text: spTxt,
                active: Math.abs(snap.speed - 1) > 0.01,
                tip: t('Playback speed', 'Скорость воспроизведения'),
                action: function () { openDrawer('speed'); }
            });
        }
        addBtn(els.dockRight, {
            id: 'quality',
            ico: 'ng-ico-quality',
            text: snap.qualityLabel || 'Auto',
            tip: t('Video quality', 'Качество видео'),
            action: function () { openDrawer('quality'); }
        });
        addBtn(els.dockRight, {
            id: 'chat',
            ico: snap.chatShown ? 'ng-ico-chat' : 'ng-ico-chat-off',
            active: !!snap.chatShown,
            tip: snap.chatShown ? t('Hide chat', 'Скрыть чат') : t('Show chat', 'Показать чат'),
            action: function () {
                if (mockState) { mockState.chatShown = !mockState.chatShown; refresh(); return; }
                var c = core();
                if (c && c.getKeys) c.callControl(c.getKeys().chat, 'enter');
                setTimeout(refresh, 80);
            }
        });
        addBtn(els.dockRight, {
            id: 'follow',
            ico: 'ng-ico-heart',
            active: !!snap.followed,
            tip: snap.followed ? t('Unfollow', 'Отписаться') : t('Follow', 'Подписаться'),
            action: function () {
                if (mockState) { mockState.followed = !mockState.followed; refresh(); return; }
                var c = core();
                if (c && c.getKeys) c.callControl(c.getKeys().follow, 'enter');
                setTimeout(refresh, 100);
            }
        });
        addBtn(els.dockRight, {
            id: 'feed',
            ico: 'ng-ico-feed',
            tip: t('Live feed', 'Сейчас в эфире'),
            action: function () {
                close();
                var c = core();
                if (c && c.openFeed) c.openFeed();
            }
        });
        addBtn(els.dockRight, {
            id: 'more',
            ico: 'ng-ico-more',
            tip: t('More options', 'Ещё параметры'),
            action: function () { openDrawer('more'); }
        });

        if (dockIndex >= dockItems.length) dockIndex = dockItems.length - 1;
        if (dockIndex < 0) dockIndex = 0;
    }

    function updateFocus() {
        var i;
        setClass(els.timeline, 'ng-osd-timeline-focused', activeZone === 'timeline' && !activeDrawer);
        for (i = 0; i < dockItems.length; i++) {
            setClass(dockItems[i].el, 'ng-osd-focused', activeZone === 'dock' && !activeDrawer && i === dockIndex);
        }
        if (activeZone === 'dock' && !activeDrawer && dockItems[dockIndex]) {
            els.tooltip.textContent = dockItems[dockIndex].tip || '';
            setClass(els.tooltip, 'ng-osd-tooltip-show', !!dockItems[dockIndex].tip);
        } else {
            setClass(els.tooltip, 'ng-osd-tooltip-show', false);
        }
        for (i = 0; i < drawerItems.length; i++) {
            setClass(drawerItems[i].el, 'ng-osd-focused', !!activeDrawer && i === drawerIndex);
        }
        if (activeDrawer && drawerItems[drawerIndex] && drawerItems[drawerIndex].el && drawerItems[drawerIndex].el.scrollIntoView) {
            try { drawerItems[drawerIndex].el.scrollIntoView({ block: 'nearest' }); } catch (e) {}
        }
    }

    function refresh() {
        if (!buildDom()) return;
        var snap = getSnapshot();

        if (snap.avatar) {
            if (els.avatar.getAttribute('src') !== snap.avatar) els.avatar.src = snap.avatar;
            setClass(els.avatar, 'ng-osd-avatar-empty', false);
        } else {
            setClass(els.avatar, 'ng-osd-avatar-empty', true);
        }
        els.channel.textContent = snap.channel || '';
        els.verified.style.display = snap.verified ? 'inline-flex' : 'none';

        var badgeTxt = String(snap.badge || snap.mode || 'LIVE').toUpperCase();
        els.pill.textContent = badgeTxt;
        els.pill.className = 'ng-osd-pill ' + (
            snap.mode === 'vod' ? 'ng-osd-pill-vod' :
            snap.mode === 'clip' ? 'ng-osd-pill-clip' :
            badgeTxt.indexOf('RERUN') >= 0 || badgeTxt.indexOf('ПОВТОР') >= 0 ? 'ng-osd-pill-rerun' :
            badgeTxt.indexOf('OFFLINE') >= 0 || badgeTxt.indexOf('ОФЛАЙН') >= 0 ? 'ng-osd-pill-offline' :
            'ng-osd-pill-live'
        );

        if (snap.lang) {
            els.lang.textContent = snap.lang;
            els.lang.style.display = 'inline-flex';
        } else {
            els.lang.style.display = 'none';
        }

        if ((snap.mode === 'vod' || snap.mode === 'clip') && Math.abs(snap.speed - 1) > 0.01) {
            els.speedChip.textContent = (Math.round(snap.speed * 100) / 100) + '×';
            els.speedChip.style.display = 'inline-flex';
        } else {
            els.speedChip.style.display = 'none';
        }

        els.title.textContent = snap.title || '';
        var metaParts = [];
        if (snap.game) metaParts.push(snap.game);
        if (snap.meta) metaParts.push(snap.meta);
        els.meta.textContent = metaParts.join('  •  ');
        els.clock.textContent = snap.clock || '';

        // Stats overlay
        if (snap.statsShown && snap.stats) {
            els.stats.innerHTML = '';
            var keys = Object.keys(snap.stats), si, row;
            for (si = 0; si < keys.length; si++) {
                row = make('div', 'ng-osd-stats-row');
                row.appendChild(make('span', 'ng-osd-stats-k', keys[si]));
                row.appendChild(make('span', 'ng-osd-stats-v', String(snap.stats[keys[si]])));
                els.stats.appendChild(row);
            }
            setClass(els.stats, 'ng-osd-stats-on', true);
        } else {
            setClass(els.stats, 'ng-osd-stats-on', false);
        }

        // Timeline (VOD / Clip only)
        var showTl = (snap.mode === 'vod' || snap.mode === 'clip') && snap.dur > 0;
        setClass(els.timeline, 'ng-osd-hidden', !showTl);
        if (showTl) {
            var pos = snap.isJumping ? snap.jumpTo : snap.cur;
            var pct = Math.max(0, Math.min(100, (pos / snap.dur) * 100));
            var bufPct = Math.max(0, Math.min(100, ((snap.buf || 0) / snap.dur) * 100));
            els.fill.style.width = pct.toFixed(3) + '%';
            els.buf.style.width = bufPct.toFixed(3) + '%';
            els.thumb.style.left = pct.toFixed(3) + '%';
            els.timeCur.textContent = formatTime(pos);
            els.timeDur.textContent = formatTime(snap.dur);
            if (snap.isJumping || activeZone === 'timeline') {
                var dText = snap.isJumping ? formatDelta(snap.jumpDelta) : '';
                els.seekPill.textContent = formatTime(pos) + (dText ? '  (' + dText + ')' : '');
                els.seekPill.style.left = Math.max(7, Math.min(93, pct)).toFixed(2) + '%';
                setClass(els.seekPill, 'ng-osd-seek-show', true);
            } else {
                setClass(els.seekPill, 'ng-osd-seek-show', false);
            }
        }

        buildDock(snap);
        updateFocus();
    }

    function addDrawerSection(title) {
        els.drawerList.appendChild(make('div', 'ng-osd-drawer-section', title));
    }

    function addDrawerRow(opts) {
        var row = make('div', 'ng-osd-drawer-row' + (opts.active ? ' ng-osd-active' : ''));
        var left = make('div', 'ng-osd-drawer-row-left');
        if (opts.ico) left.appendChild(make('span', 'ng-osd-drawer-row-ico ' + opts.ico));
        left.appendChild(make('span', 'ng-osd-drawer-row-label', opts.label));
        var right = make('div', 'ng-osd-drawer-row-right');
        if (opts.pill) right.appendChild(make('span', 'ng-osd-drawer-pill', opts.pill));
        if (opts.active) right.appendChild(make('span', 'ng-ico-check'));
        row.appendChild(left);
        row.appendChild(right);
        opts.el = row;
        row.onclick = function (ev) {
            if (ev && ev.stopPropagation) ev.stopPropagation();
            if (opts.onEnter) opts.onEnter();
        };
        els.drawerList.appendChild(row);
        drawerItems.push(opts);
    }

    function openDrawer(name) {
        if (!buildDom()) return;
        var snap = getSnapshot();
        var c = core();
        var k = c && c.getKeys ? c.getKeys() : null;
        activeDrawer = name;
        activeZone = 'drawer';
        drawerItems = [];
        els.drawerList.innerHTML = '';
        drawerIndex = 0;

        if (name === 'speed') {
            els.drawerTitle.textContent = t('Playback speed', 'Скорость воспроизведения');
            els.drawerSub.textContent = t('Pitch-preserving audio (sttv-speed)', 'С сохранением высоты звука (sttv-speed)');
            var si;
            for (si = 0; si < SPEEDS.length; si++) {
                (function (idx, val) {
                    var active = Math.abs(snap.speed - val) < 0.01;
                    if (active) drawerIndex = idx;
                    addDrawerRow({
                        ico: 'ng-ico-speed',
                        label: val + '×' + (val === 1 ? '  (' + t('Normal', 'Обычная') + ')' : ''),
                        active: active,
                        onEnter: function () {
                            if (mockState) { mockState.speed = val; mockState.speedIndex = idx; }
                            else if (c && k) c.callControl(k.speed, 'set', idx);
                            closeDrawer();
                            refresh();
                        }
                    });
                })(si, SPEEDS[si]);
            }
        } else if (name === 'quality') {
            els.drawerTitle.textContent = t('Video quality', 'Качество видео');
            els.drawerSub.textContent = t('Select stream resolution & bitrate', 'Выбор разрешения и битрейта');
            var qs = snap.qualities && snap.qualities.length ? snap.qualities : [{ index: 0, id: 'Auto', band: '', codec: '' }];
            var qi;
            for (qi = 0; qi < qs.length; qi++) {
                (function (q, idx) {
                    var active = idx === snap.qualityIndex;
                    if (active) drawerIndex = idx;
                    var meta = (q.band || '') + (q.codec ? ' ' + q.codec : '');
                    addDrawerRow({
                        ico: 'ng-ico-quality',
                        label: q.id || 'Auto',
                        pill: meta.trim() || '',
                        active: active,
                        onEnter: function () {
                            if (mockState) { mockState.qualityIndex = idx; mockState.qualityLabel = q.id || 'Auto'; }
                            else if (c && k) c.callControl(k.quality, 'set', q.index);
                            closeDrawer();
                            refresh();
                        }
                    });
                })(qs[qi], qi);
            }
        } else if (name === 'more') {
            els.drawerTitle.textContent = t('More options', 'Ещё параметры');
            els.drawerSub.textContent = t('Chat, video, audio & navigation', 'Чат, видео, звук и навигация');
            addDrawerSection(t('Chat', 'Чат'));
            addDrawerRow({ ico: 'ng-ico-chat', label: t('Show / Hide chat', 'Показать / скрыть чат'), pill: snap.chatShown ? t('On', 'Вкл') : t('Off', 'Выкл'), onEnter: function () { if (c && k) c.callControl(k.chat, 'enter'); closeDrawer(); refresh(); } });
            addDrawerRow({ ico: 'ng-ico-side-by-side', label: t('Chat position', 'Положение чата'), pill: ctrlValueLabel(c, k && k.chatPos) || '◀ ▶', onLeft: function () { if (c && k) c.callControl(k.chatPos, 'down'); }, onRight: function () { if (c && k) c.callControl(k.chatPos, 'up'); }, onEnter: function () { if (c && k) c.callControl(k.chatPos, 'up'); } });
            addDrawerRow({ ico: 'ng-ico-quality', label: t('Chat size', 'Размер чата'), pill: ctrlValueLabel(c, k && k.chatSize) || '◀ ▶', onLeft: function () { if (c && k) c.callControl(k.chatSize, 'down'); }, onRight: function () { if (c && k) c.callControl(k.chatSize, 'up'); }, onEnter: function () { if (c && k) c.callControl(k.chatSize, 'up'); } });
            addDrawerRow({ ico: 'ng-ico-stats', label: t('Chat font & opacity', 'Шрифт и прозрачность чата'), pill: ctrlValueLabel(c, k && k.chatFont) || '◀ ▶', onLeft: function () { if (c && k) c.callControl(k.chatFont, 'down'); }, onRight: function () { if (c && k) c.callControl(k.chatFont, 'up'); }, onEnter: function () { if (c && k) c.callControl(k.chatBright, 'up'); } });
            addDrawerRow({ ico: 'ng-ico-clock', label: t('Chat delay', 'Задержка чата'), pill: ctrlValueLabel(c, k && k.chatDelay) || '◀ ▶', onLeft: function () { if (c && k) c.callControl(k.chatDelay, 'down'); }, onRight: function () { if (c && k) c.callControl(k.chatDelay, 'up'); }, onEnter: function () { if (c && k) c.callControl(k.chatDelay, 'up'); } });
            addDrawerRow({ ico: 'ng-ico-send', label: t('Send message', 'Написать в чат'), onEnter: function () { closeDrawer(); close(); if (c && k) c.callControl(k.chatSend, 'enter'); } });
            addDrawerSection(t('Video & Audio', 'Видео и звук'));
            addDrawerRow({ ico: 'ng-ico-stats', label: t('Playback stats', 'Статистика потока'), pill: snap.statsShown ? t('On', 'Вкл') : t('Off', 'Выкл'), onEnter: function () { if (mockState) { mockState.statsShown = !mockState.statsShown; } else if (c && k) c.callControl(k.status, 'enter'); refresh(); } });
            addDrawerRow({ ico: 'ng-ico-audio', label: t('Audio track / volume', 'Звук и громкость'), pill: ctrlValueLabel(c, k && k.audio) || '◀ ▶', onLeft: function () { if (c && k) c.callControl(k.audio, 'down'); }, onRight: function () { if (c && k) c.callControl(k.audio, 'up'); }, onEnter: function () { if (c && k) c.callControl(k.audio, 'enter'); } });
            addDrawerRow({ ico: 'ng-ico-radio', label: t('Low latency', 'Низкая задержка'), pill: ctrlValueLabel(c, k && k.lowLatency) || '◀ ▶', onLeft: function () { if (c && k) c.callControl(k.lowLatency, 'down'); }, onRight: function () { if (c && k) c.callControl(k.lowLatency, 'up'); }, onEnter: function () { if (c && k) c.callControl(k.lowLatency, 'enter'); } });
            addDrawerRow({ ico: 'ng-ico-screen-off', label: t('Screen off (audio only)', 'Выключить экран'), onEnter: function () { closeDrawer(); close(); if (c && k) c.callControl(k.screenOff, 'enter'); } });
            addDrawerSection(t('Channel & Navigation', 'Канал и навигация'));
            addDrawerRow({ ico: 'ng-ico-multi', label: t('Multi-stream', 'Мультистрим'), onEnter: function () { closeDrawer(); close(); if (c && k) c.callControl(k.multi, 'enter'); } });
            addDrawerRow({ ico: 'ng-ico-external', label: t('Open in external player', 'Открыть во внешнем плеере'), onEnter: function () { closeDrawer(); close(); if (c && k) c.callControl(k.external, 'enter'); } });
            addDrawerRow({ ico: 'ng-ico-close', label: t('Exit player', 'Выйти из плеера'), onEnter: function () { closeDrawer(); close(); if (c && c.exitPlayer) c.exitPlayer(); } });
        }

        setClass(osdEl, 'ng-osd-drawer-active', true);
        setClass(els.drawerBackdrop, 'ng-osd-drawer-open', true);
        setClass(els.drawer, 'ng-osd-drawer-open', true);
        clearAutoHide();
        updateFocus();
    }

    function closeDrawer() {
        activeDrawer = '';
        activeZone = 'dock';
        if (osdEl) setClass(osdEl, 'ng-osd-drawer-active', false);
        if (els.drawerBackdrop) setClass(els.drawerBackdrop, 'ng-osd-drawer-open', false);
        if (els.drawer) setClass(els.drawer, 'ng-osd-drawer-open', false);
        updateFocus();
        scheduleAutoHide();
    }

    function clearAutoHide() {
        if (hideTimer) { clearTimeout(hideTimer); hideTimer = null; }
    }

    function scheduleAutoHide() {
        clearAutoHide();
        if (mockState && mockState.stayOpen) return;
        if (activeDrawer) return;
        hideTimer = setTimeout(function () {
            if (!activeDrawer && isOpen && (!mockState || !mockState.stayOpen)) close();
        }, AUTO_HIDE_MS);
    }

    function open() {
        if (!buildDom()) return;
        var c = core();
        if (c && c.hideLegacyPanel) c.hideLegacyPanel();
        isOpen = true;
        activeZone = 'dock';
        setClass(osdEl, 'ng-osd-open', true);
        refresh();
        if (!tickTimer) {
            tickTimer = setInterval(function () {
                if (isOpen) refresh();
            }, 500);
        }
        scheduleAutoHide();
    }

    function close() {
        clearAutoHide();
        if (tickTimer) { clearInterval(tickTimer); tickTimer = null; }
        activeDrawer = '';
        isOpen = false;
        if (osdEl) {
            setClass(osdEl, 'ng-osd-open', false);
            setClass(osdEl, 'ng-osd-drawer-active', false);
        }
        if (els.drawerBackdrop) setClass(els.drawerBackdrop, 'ng-osd-drawer-open', false);
        if (els.drawer) setClass(els.drawer, 'ng-osd-drawer-open', false);
    }

    function onKeyDown(ev) {
        if (!hasClass(root, 'ng-ui')) return;
        var tag = ev.target && ev.target.tagName ? ev.target.tagName.toUpperCase() : '';
        if (tag === 'INPUT' || tag === 'TEXTAREA') return;
        if (!isScene2Visible() || hasBlockingOverlay()) return;

        var code = ev.keyCode || ev.which;
        var LEFT = 37, UP = 38, RIGHT = 39, DOWN = 40, OK = 13, BACK = 461, ESC = 27, BS = 8;
        var isBack = code === BACK || code === ESC || code === BS || code === 10009;

        if (!isOpen) {
            if (code === OK || code === UP || code === DOWN || code === LEFT || code === RIGHT) {
                ev.preventDefault();
                ev.stopPropagation();
                open();
            }
            return;
        }

        ev.preventDefault();
        ev.stopPropagation();
        scheduleAutoHide();

        if (activeDrawer) {
            if (isBack) { closeDrawer(); return; }
            if (code === UP) { drawerIndex = (drawerIndex - 1 + drawerItems.length) % drawerItems.length; updateFocus(); return; }
            if (code === DOWN) { drawerIndex = (drawerIndex + 1) % drawerItems.length; updateFocus(); return; }
            if (code === LEFT && drawerItems[drawerIndex] && drawerItems[drawerIndex].onLeft) { drawerItems[drawerIndex].onLeft(); refresh(); return; }
            if (code === RIGHT && drawerItems[drawerIndex] && drawerItems[drawerIndex].onRight) { drawerItems[drawerIndex].onRight(); refresh(); return; }
            if (code === OK && drawerItems[drawerIndex] && drawerItems[drawerIndex].onEnter) { drawerItems[drawerIndex].onEnter(); return; }
            return;
        }

        if (isBack) { close(); return; }

        if (activeZone === 'timeline') {
            var c = core();
            if (code === DOWN) { activeZone = 'dock'; updateFocus(); return; }
            if (code === LEFT) { if (mockState) { mockState.cur = Math.max(0, mockState.cur - 15); } else if (c && c.seekBy) c.seekBy(-15); refresh(); return; }
            if (code === RIGHT) { if (mockState) { mockState.cur = Math.min(mockState.dur, mockState.cur + 15); } else if (c && c.seekBy) c.seekBy(15); refresh(); return; }
            if (code === OK) { if (c && c.togglePlay) c.togglePlay(); refresh(); return; }
            return;
        }

        if (code === UP) {
            var snap = getSnapshot();
            if ((snap.mode === 'vod' || snap.mode === 'clip') && snap.dur > 0) {
                activeZone = 'timeline';
                updateFocus();
            }
            return;
        }
        if (code === LEFT) {
            dockIndex = (dockIndex - 1 + dockItems.length) % dockItems.length;
            updateFocus();
            return;
        }
        if (code === RIGHT) {
            dockIndex = (dockIndex + 1) % dockItems.length;
            updateFocus();
            return;
        }
        if (code === OK && dockItems[dockIndex]) {
            if (!dockItems[dockIndex].disabled && dockItems[dockIndex].action) dockItems[dockIndex].action();
        }
    }

    if (doc.addEventListener) {
        doc.addEventListener('keydown', onKeyDown, true);
    }

    w.NgPlayer = {
        open: open,
        close: close,
        openDrawer: openDrawer,
        closeDrawer: closeDrawer,
        refresh: refresh,
        formatTime: formatTime,
        setMockState: function (st) { mockState = st || null; if (st) { open(); } else { close(); } },
        state: function () {
            return {
                open: isOpen,
                zone: activeZone,
                dockIndex: dockIndex,
                drawer: activeDrawer,
                drawerIndex: drawerIndex
            };
        }
    };
})(window);
