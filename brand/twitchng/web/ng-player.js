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
    var prevDockSig = '';
    var dockBtnMap = {};
    var hoverActive = false;
    var hoverRatio = 0;
    var zapEl = null;
    var zapEls = {};
    var zapList = [];
    var zapIdx = -1;
    var zapHideTimer = null;
    var zapSwitchTimer = null;
    var miniSpeedEl = null;
    var toastEl = null;
    var toastTimer = null;
    var lastWheelAt = 0;
    var lastAutoSpeedKey = '';
    var autoSpeedTimer = null;
    var lastStatsSig = '';
    var statsEnabled = false;
    var statsTimer = null;

    function lsGet(k) { try { return w.localStorage ? w.localStorage.getItem(k) : null; } catch (e) { return null; } }
    function lsSet(k, v) { try { if (w.localStorage) { if (v === null) w.localStorage.removeItem(k); else w.localStorage.setItem(k, String(v)); } } catch (e) {} }
    function getSeekStep(mode) {
        var pref = String(lsGet('ng_seek_step') || 'auto');
        var n = parseInt(pref, 10);
        if (n > 0 && isFinite(n)) return n;
        return mode === 'clip' ? 5 : 15;
    }
    function showPlayerToast(text) {
        if (!buildDom() || !toastEl) return;
        toastEl.textContent = String(text || '');
        setClass(toastEl, 'ng-show', true);
        if (toastTimer) clearTimeout(toastTimer);
        toastTimer = setTimeout(function () {
            if (toastEl) setClass(toastEl, 'ng-show', false);
        }, 2200);
    }
    function updateMiniSpeed(snap) {
        if (!miniSpeedEl) return;
        var s = snap || getSnapshot();
        var prefOn = lsGet('ng_mini_speed_badge') !== '0';
        var show = prefOn && !isOpen && !activeDrawer && isScene2Visible() &&
            (s.mode === 'vod' || s.mode === 'clip') && Math.abs((s.speed || 1) - 1) > 0.01;
        if (show) {
            miniSpeedEl.textContent = (Math.round((s.speed || 1) * 100) / 100) + '×';
        }
        setClass(miniSpeedEl, 'ng-show', show);
    }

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
                if (st && typeof st.speed === 'number' && st.speed > 0) speedVal = st.speed;
                else if (st && typeof st.rate === 'number' && st.rate > 0) speedVal = st.rate;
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
            isLiveVod: !!time.isLiveVod,
            hasLiveRewind: !!(c && c.hasLiveRewind && c.hasLiveRewind()),
            canOpenLive: !!(c && c.canOpenLive && c.canOpenLive()),
            canOpenClipVod: !!(c && c.canOpenClipVod && c.canOpenClipVod()),
            stats: statsShown ? parseStats() : null
        };
    }

    function triggerLiveRewind() {
        var c = core();
        if (mockState) {
            showPlayerToast(t('Opening live VOD (rewind & speed)...', 'Открываем VOD эфира (перемотка и скорость)...'));
            return;
        }
        if (!c || !c.openLiveRewind) {
            showPlayerToast(t('Live VOD unavailable', 'VOD эфира недоступен'));
            return;
        }
        showPlayerToast(t('Opening live VOD...', 'Открываем VOD эфира...'));
        c.openLiveRewind(function (ok, res) {
            if (!ok) {
                showPlayerToast(res === 'no_vod'
                    ? t('This stream has no active VOD archive', 'У этого эфира нет записи (архив отключён)')
                    : t('Could not open live VOD', 'Не удалось открыть VOD эфира'));
            } else {
                closeDrawer();
                refresh();
            }
        });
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
        rightWrap.appendChild(els.clock);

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
        els.trackHit.appendChild(els.track);
        els.trackHit.appendChild(els.thumb);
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
        els.drawerBackdrop.onclick = function (ev) {
            if (ev && ev.stopPropagation) ev.stopPropagation();
            if (activeDrawer) closeDrawer();
        };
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

        // Stop Magic Remote pointer/click events inside OSD from leaking to #scene2 (z4.onclick)
        if (osdEl.addEventListener) {
            var stopPointer = function (ev) { if (ev && ev.stopPropagation) ev.stopPropagation(); };
            osdEl.addEventListener('click', stopPointer, false);
            osdEl.addEventListener('mousedown', stopPointer, false);
        }

        // Magic Remote click-to-seek & hover preview on timeline track
        if (els.trackHit && els.trackHit.addEventListener) {
            var ratioFromEv = function (ev) {
                var rect = els.trackHit.getBoundingClientRect ? els.trackHit.getBoundingClientRect() : null;
                if (!rect || !rect.width) return null;
                var x = (ev.clientX !== undefined ? ev.clientX : 0) - rect.left;
                return Math.max(0, Math.min(1, x / rect.width));
            };
            els.trackHit.addEventListener('mousemove', function (ev) {
                var snap = getSnapshot();
                if (!((snap.mode === 'vod' || snap.mode === 'clip') && snap.dur > 0)) return;
                var r = ratioFromEv(ev);
                if (r === null) return;
                hoverActive = true;
                hoverRatio = r;
                els.seekPill.textContent = formatTime(r * snap.dur);
                els.seekPill.style.left = Math.max(4, Math.min(96, r * 100)).toFixed(2) + '%';
                setClass(els.seekPill, 'ng-osd-seek-show', true);
                scheduleAutoHide();
            }, false);
            els.trackHit.addEventListener('mouseleave', function () {
                hoverActive = false;
                if (activeZone !== 'timeline') setClass(els.seekPill, 'ng-osd-seek-show', false);
            }, false);
            els.trackHit.addEventListener('click', function (ev) {
                if (ev && ev.stopPropagation) ev.stopPropagation();
                var snap = getSnapshot();
                if (!((snap.mode === 'vod' || snap.mode === 'clip') && snap.dur > 0)) return;
                var r = ratioFromEv(ev);
                if (r === null) return;
                var target = Math.max(0, Math.min(snap.dur, r * snap.dur));
                if (mockState) mockState.cur = target;
                else {
                    var c = core();
                    if (c && c.seekTo) c.seekTo(target);
                }
                activeZone = 'timeline';
                refresh();
                scheduleAutoHide();
            }, false);
        }

        // Magic Remote throttled wheel scroll inside OSD drawers
        if (els.drawerList && els.drawerList.addEventListener) {
            els.drawerList.addEventListener('wheel', function (ev) {
                if (!activeDrawer || !drawerItems.length) return;
                var nowT = Date.now();
                if (nowT - lastWheelAt < 90) { if (ev.preventDefault) ev.preventDefault(); return; }
                var dy = ev.deltaY || 0;
                if (!dy) return;
                if (ev.preventDefault) ev.preventDefault();
                if (ev.stopPropagation) ev.stopPropagation();
                lastWheelAt = nowT;
                drawerIndex = (drawerIndex + (dy > 0 ? 1 : -1) + drawerItems.length) % drawerItems.length;
                updateFocus();
                scheduleAutoHide();
            }, { passive: false });
        }

        scene2.appendChild(osdEl);

        // Persistent sibling overlays inside #scene2 (visible even when main OSD is hidden)
        if (!els.stats || !els.stats.parentNode) {
            els.stats = make('div', 'ng-osd-stats');
            els.stats.id = 'ng_player_stats';
            scene2.appendChild(els.stats);
        }
        if (!miniSpeedEl || !miniSpeedEl.parentNode) {
            miniSpeedEl = make('div', '');
            miniSpeedEl.id = 'ng_mini_speed';
            scene2.appendChild(miniSpeedEl);
        }
        if (!toastEl || !toastEl.parentNode) {
            toastEl = make('div', '');
            toastEl.id = 'ng_player_toast';
            scene2.appendChild(toastEl);
        }
        if (!zapEl || !zapEl.parentNode) {
            zapEl = make('div', '');
            zapEl.id = 'ng_zap_hud';
            zapEls.avatar = make('div', 'ng-zap-avatar', '');
            var zInfo = make('div', 'ng-zap-info');
            var zTop = make('div', 'ng-zap-top');
            zTop.appendChild(make('span', 'ng-zap-dot'));
            zapEls.name = make('div', 'ng-zap-name', '');
            zTop.appendChild(zapEls.name);
            zapEls.meta = make('div', 'ng-zap-meta', '');
            zInfo.appendChild(zTop);
            zInfo.appendChild(zapEls.meta);
            var zRight = make('div', 'ng-zap-right');
            zapEls.pos = make('div', 'ng-zap-pos', '');
            zRight.appendChild(zapEls.pos);
            zRight.appendChild(make('div', 'ng-zap-hint', 'CH▲ / CH▼'));
            zapEl.appendChild(zapEls.avatar);
            zapEl.appendChild(zInfo);
            zapEl.appendChild(zRight);
            scene2.appendChild(zapEl);
        }

        return osdEl;
    }

    function isWebOS() {
        return !!(w.PalmSystem || /Web0S|webOS/i.test((w.navigator && w.navigator.userAgent) || ''));
    }
    function shortLatencyLabel(raw) {
        var s = String(raw || '').replace(/\s+/g, ' ').trim();
        if (!s) return '';
        var cut = s.split(',')[0].split('(')[0].trim();
        if (/normal|обычн/i.test(cut)) return t('Normal', 'Обычная');
        if (/ultra|очень/i.test(cut)) return t('Ultra-low', 'Сверхнизкая');
        if (/low|низк/i.test(cut)) return t('Low', 'Низкая');
        return cut.length > 18 ? cut.slice(0, 17).trim() + '…' : cut;
    }
    function syncSeekPill(snap) {
        if (!els.seekPill) return;
        var s = snap || getSnapshot();
        var showTl = (s.mode === 'vod' || s.mode === 'clip') && s.dur > 0;
        if (!showTl || activeDrawer) {
            setClass(els.seekPill, 'ng-osd-seek-show', false);
            return;
        }
        var pos = s.isJumping ? s.jumpTo : s.cur;
        var pct = Math.max(0, Math.min(100, (pos / s.dur) * 100));
        if (hoverActive) {
            els.seekPill.textContent = formatTime(hoverRatio * s.dur);
            els.seekPill.style.left = Math.max(4, Math.min(96, hoverRatio * 100)).toFixed(2) + '%';
            setClass(els.seekPill, 'ng-osd-seek-show', true);
        } else if (s.isJumping || activeZone === 'timeline') {
            var dText = s.isJumping ? formatDelta(s.jumpDelta) : '';
            els.seekPill.textContent = formatTime(pos) + (dText ? '  (' + dText + ')' : '');
            els.seekPill.style.left = Math.max(4, Math.min(96, pct)).toFixed(2) + '%';
            setClass(els.seekPill, 'ng-osd-seek-show', true);
        } else {
            setClass(els.seekPill, 'ng-osd-seek-show', false);
        }
    }
    function buildDockDefs(snap) {
        var left = [], right = [];
        var showPrevNext = snap.mode !== 'live' || snap.hasPrev || snap.hasNext;
        if (showPrevNext) {
            left.push({
                id: 'prev',
                ico: 'ng-ico-back',
                tip: t('Previous', 'Предыдущее'),
                disabled: !snap.hasPrev && snap.mode === 'live',
                action: function () { var c = core(); if (c && c.playPrev) c.playPrev(); }
            });
        }
        left.push({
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
        if (showPrevNext) {
            left.push({
                id: 'next',
                ico: 'ng-ico-next',
                tip: t('Next', 'Следующее'),
                disabled: !snap.hasNext && snap.mode === 'live',
                action: function () { var c = core(); if (c && c.playNext) c.playNext(); }
            });
        }
        if (snap.mode === 'live') {
            right.push({
                id: 'rewind',
                ico: 'ng-ico-rewind',
                text: 'VOD',
                tip: t('Watch live VOD (rewind & speed)', 'Открыть VOD эфира (перемотка и скорость)'),
                action: triggerLiveRewind
            });
        }
        if (snap.mode === 'vod' || snap.mode === 'clip') {
            var spTxt = (Math.round(snap.speed * 100) / 100) + '×';
            right.push({
                id: 'speed',
                ico: 'ng-ico-speed',
                text: spTxt,
                active: Math.abs(snap.speed - 1) > 0.01,
                tip: t('Playback speed', 'Скорость воспроизведения'),
                action: function () { openDrawer('speed'); }
            });
        }
        right.push({
            id: 'quality',
            ico: 'ng-ico-quality',
            text: snap.qualityLabel || 'Auto',
            tip: t('Video quality', 'Качество видео'),
            action: function () { openDrawer('quality'); }
        });
        right.push({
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
        right.push({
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
        right.push({
            id: 'feed',
            ico: 'ng-ico-feed',
            tip: t('Live feed', 'Сейчас в эфире'),
            action: function () {
                close();
                var c = core();
                if (c && c.openFeed) c.openFeed();
            }
        });
        right.push({
            id: 'more',
            ico: 'ng-ico-more',
            tip: t('More options', 'Ещё параметры'),
            action: function () { openDrawer('more'); }
        });
        return { left: left, right: right };
    }

    function buildDock(snap) {
        var defs = buildDockDefs(snap);
        var all = defs.left.concat(defs.right);
        var sigParts = [snap.mode], i;
        for (i = 0; i < all.length; i++) sigParts.push(all[i].id);
        var sig = sigParts.join('|');

        // In-place update when button structure is unchanged (prevents 500ms DOM thrash & hover flicker)
        if (sig === prevDockSig && dockItems.length === all.length) {
            for (i = 0; i < all.length; i++) {
                var d = all[i], cur = dockItems[i], btn = cur.el;
                if (!btn) continue;
                cur.tip = d.tip;
                cur.disabled = d.disabled;
                cur.active = d.active;
                cur.action = d.action;
                var cls = 'ng-osd-btn ' + (d.ico || '');
                if (d.hero) cls += ' ng-osd-btn-hero';
                else if (!d.text) cls += ' ng-osd-btn-icon-only';
                if (d.active) cls += ' ng-osd-btn-active';
                if (d.disabled) cls += ' ng-osd-btn-disabled';
                if (activeZone === 'dock' && !activeDrawer && i === dockIndex) cls += ' ng-osd-focused';
                if (btn.className !== cls) btn.className = cls;
                var lbl = d.text ? (btn.querySelector ? btn.querySelector('.ng-osd-btn-label') : btn.firstChild) : null;
                if (lbl && lbl.textContent !== d.text) lbl.textContent = d.text;
            }
            return;
        }

        prevDockSig = sig;
        dockBtnMap = {};
        els.dockLeft.innerHTML = '';
        els.dockRight.innerHTML = '';
        dockItems = [];

        function addBtn(container, item) {
            var idx = dockItems.length;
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
            btn.onmouseenter = function () {
                if (!activeDrawer) { activeZone = 'dock'; dockIndex = idx; updateFocus(); }
            };
            btn.onclick = function (ev) {
                if (ev && ev.stopPropagation) ev.stopPropagation();
                if (btn.blur) { try { btn.blur(); } catch (e) {} }
                if (!item.disabled && item.action) item.action();
            };
            container.appendChild(btn);
            dockItems.push(item);
            dockBtnMap[item.id] = btn;
        }

        for (i = 0; i < defs.left.length; i++) addBtn(els.dockLeft, defs.left[i]);
        for (i = 0; i < defs.right.length; i++) addBtn(els.dockRight, defs.right[i]);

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
        if (activeDrawer && drawerIndex >= 0 && drawerItems[drawerIndex] && drawerItems[drawerIndex].el && drawerItems[drawerIndex].el.scrollIntoView) {
            var scrollTarget = drawerItems[drawerIndex].el;
            var doScroll = function () {
                try { scrollTarget.scrollIntoView({ block: 'nearest' }); } catch (e) {}
            };
            if (w.requestAnimationFrame) w.requestAnimationFrame(doScroll);
            else doScroll();
        }
        syncSeekPill();
    }

    function buildStatsData(snap) {
        var out = {};
        var s = snap || getSnapshot();
        var v = doc.getElementById ? doc.getElementById('sttv_main') : null;
        if (s.stats && typeof s.stats === 'object') {
            var sk = Object.keys(s.stats), i;
            for (i = 0; i < sk.length; i++) out[sk[i]] = s.stats[sk[i]];
        }
        var resLabel = '';
        if (v && v.videoWidth && v.videoHeight) resLabel = v.videoWidth + '×' + v.videoHeight;
        if (s.qualityLabel) resLabel = resLabel ? resLabel + ' (' + s.qualityLabel + ')' : s.qualityLabel;
        if (resLabel && !out[t('Resolution', 'Разрешение')] && !out.Resolution) {
            out[t('Quality', 'Качество')] = resLabel;
        }
        var modeLbl = (s.mode === 'vod' && s.isLiveVod) ? 'LIVE VOD' : (s.mode === 'vod' ? 'VOD' : (s.mode === 'clip' ? t('Clip', 'Клип') : 'LIVE'));
        var st = null;
        try { st = w.STTVSpeed && w.STTVSpeed.status ? w.STTVSpeed.status() : null; } catch (e) {}
        var pipe = (st && st.v2b && st.v2b.state === 'active') ? ('v2b' + (st.v2b.mode === 'clip' ? '-clip' : '')) : 'native';
        var spVal = Math.round((s.speed || 1) * 100) / 100;
        out[t('Mode', 'Режим')] = modeLbl + ' · ' + spVal + '× · ' + pipe;
        if (v && v.buffered && v.buffered.length) {
            var ct = v.currentTime || 0, ahead = 0, bi;
            for (bi = 0; bi < v.buffered.length; bi++) {
                if (ct >= v.buffered.start(bi) - 0.5 && ct <= v.buffered.end(bi) + 0.5) {
                    ahead = Math.max(0, v.buffered.end(bi) - ct);
                    break;
                }
            }
            out[t('Buffer', 'Буфер')] = ahead.toFixed(1) + ' s';
        }
        if (v && typeof v.getVideoPlaybackQuality === 'function') {
            try {
                var pq = v.getVideoPlaybackQuality();
                if (pq && pq.totalVideoFrames > 0) {
                    out[t('Frames', 'Кадры')] = pq.droppedVideoFrames + ' / ' + pq.totalVideoFrames + ' drop';
                }
            } catch (eq) {}
        }
        if (st && st.engine && st.engine.audioOut) {
            var ao = st.engine.audioOut;
            var driftMs = ao.drift && typeof ao.drift.last === 'number' ? Math.round(ao.drift.last * 1000) : null;
            out[t('Audio', 'Аудио')] = (ao.cls || ao.state || 'ok') + (driftMs !== null ? ' (' + driftMs + ' ms)' : '');
        }
        return out;
    }

    function renderStatsOverlay(snap) {
        if (!els.stats) return;
        var s = snap || getSnapshot();
        var show = (statsEnabled || !!(mockState && mockState.statsShown)) && isScene2Visible();
        if (!show) {
            lastStatsSig = '';
            setClass(els.stats, 'ng-osd-stats-on', false);
            return;
        }
        var data = buildStatsData(s);
        var keys = Object.keys(data), si, row, sigParts = [];
        for (si = 0; si < keys.length; si++) sigParts.push(keys[si] + '=' + data[keys[si]]);
        var nextSig = sigParts.join('|');
        if (nextSig !== lastStatsSig) {
            lastStatsSig = nextSig;
            var sFrag = doc.createDocumentFragment ? doc.createDocumentFragment() : els.stats;
            els.stats.innerHTML = '';
            for (si = 0; si < keys.length; si++) {
                row = make('div', 'ng-osd-stats-row');
                row.appendChild(make('span', 'ng-osd-stats-k', keys[si]));
                row.appendChild(make('span', 'ng-osd-stats-v', String(data[keys[si]])));
                sFrag.appendChild(row);
            }
            if (sFrag !== els.stats) els.stats.appendChild(sFrag);
        }
        setClass(els.stats, 'ng-osd-stats-on', true);
    }

    function toggleStats() {
        if (!buildDom()) return;
        statsEnabled = !statsEnabled;
        if (mockState) mockState.statsShown = statsEnabled;
        var c = core();
        if (statsEnabled && c && c.showStats) {
            var snap = getSnapshot();
            var m = snap.mode === 'vod' ? 2 : (snap.mode === 'clip' ? 3 : 1);
            try { c.showStats(m); } catch (e) {}
        }
        if (statsTimer) { clearInterval(statsTimer); statsTimer = null; }
        if (statsEnabled) {
            statsTimer = setInterval(function () {
                if (!isScene2Visible() || !statsEnabled) {
                    clearInterval(statsTimer);
                    statsTimer = null;
                    renderStatsOverlay();
                    return;
                }
                renderStatsOverlay();
            }, 1000);
        }
        renderStatsOverlay();
        if (activeDrawer === 'more') refreshDrawerPills();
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

        var badgeTxt = (snap.mode === 'vod' && snap.isLiveVod) ? 'LIVE VOD' : String(snap.badge || snap.mode || 'LIVE').toUpperCase();
        els.pill.textContent = badgeTxt;
        els.pill.className = 'ng-osd-pill ' + (
            (snap.mode === 'vod' && snap.isLiveVod) ? 'ng-osd-pill-live' :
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
        var hideClk = false;
        var cPref = core();
        if (cPref && cPref.getSetting) {
            var hc = cPref.getSetting('hide_player_clock');
            if (hc && hc.index === 1) hideClk = true;
            var an = cPref.getSetting('app_animations');
            if (an && typeof an.index === 'number') setClass(root, 'ng-no-anim', an.index === 0);
        }
        els.clock.textContent = hideClk ? '' : (snap.clock || '');
        els.clock.style.display = hideClk ? 'none' : '';

        // Persistent stats overlay (stays visible even when OSD is hidden)
        renderStatsOverlay(snap);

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
            syncSeekPill(snap);
        } else {
            setClass(els.seekPill, 'ng-osd-seek-show', false);
        }

        buildDock(snap);
        updateFocus();
        updateMiniSpeed(snap);
    }

    var drawerFrag = null;
    function addDrawerSection(title) {
        (drawerFrag || els.drawerList).appendChild(make('div', 'ng-osd-drawer-section', title));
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
        var rowIdx = drawerItems.length;
        row.onmouseenter = function () {
            drawerIndex = rowIdx;
            updateFocus();
        };
        row.onclick = function (ev) {
            if (ev && ev.stopPropagation) ev.stopPropagation();
            if (opts.onEnter) opts.onEnter();
        };
        (drawerFrag || els.drawerList).appendChild(row);
        drawerItems.push(opts);
    }

    function refreshDrawerPills() {
        if (activeDrawer !== 'more') return;
        var c = core();
        var k = c && c.getKeys ? c.getKeys() : null;
        var snap = getSnapshot();
        var i, it, pillEl;
        for (i = 0; i < drawerItems.length; i++) {
            it = drawerItems[i];
            if (!it.pillFn || !it.el) continue;
            pillEl = it.el.querySelector ? it.el.querySelector('.ng-osd-drawer-pill') : null;
            if (pillEl) pillEl.textContent = it.pillFn(c, k, snap);
        }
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
        drawerFrag = doc.createDocumentFragment ? doc.createDocumentFragment() : null;
        drawerIndex = 0;

        if (name === 'speed') {
            var engV = (w.STTVSpeed && w.STTVSpeed.version) || '1.4.1';
            els.drawerTitle.textContent = t('Playback speed', 'Скорость воспроизведения');
            els.drawerSub.textContent = snap.mode === 'clip'
                ? t('Pitch-preserving clip remux (sttv-speed ' + engV + ')', 'С сохранением высоты звука для клипов (sttv-speed ' + engV + ')')
                : t('Pitch-preserving audio (sttv-speed ' + engV + ')', 'С сохранением высоты звука (sttv-speed ' + engV + ')');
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
                            clearAutoSpeedTimer();
                            lsSet('ng_last_speed', String(val));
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
            if (snap.mode === 'live') {
                addDrawerSection(t('Time-shift / Rewind', 'Перемотка эфира'));
                addDrawerRow({
                    ico: 'ng-ico-rewind',
                    label: t('Watch live VOD (rewind & speed)', 'Открыть VOD эфира (перемотка и скорость)'),
                    pill: snap.hasLiveRewind ? 'VOD' : '',
                    onEnter: function () { closeDrawer(); triggerLiveRewind(); }
                });
            }
            addDrawerSection(t('Chat', 'Чат'));
            addDrawerRow({ ico: 'ng-ico-chat', label: t('Show / Hide chat', 'Показать / скрыть чат'), pill: snap.chatShown ? t('On', 'Вкл') : t('Off', 'Выкл'), pillFn: function (cc, kk, sn) { return sn.chatShown ? t('On', 'Вкл') : t('Off', 'Выкл'); }, onEnter: function () { if (c && k) c.callControl(k.chat, 'enter'); closeDrawer(); refresh(); } });
            addDrawerRow({ ico: 'ng-ico-side-by-side', label: t('Chat position', 'Положение чата'), pill: ctrlValueLabel(c, k && k.chatPos) || '‹ ›', pillFn: function (cc, kk) { return ctrlValueLabel(cc, kk && kk.chatPos) || '‹ ›'; }, onLeft: function () { if (c && k) c.callControl(k.chatPos, 'down'); }, onRight: function () { if (c && k) c.callControl(k.chatPos, 'up'); }, onEnter: function () { if (c && k) c.callControl(k.chatPos, 'up'); } });
            addDrawerRow({ ico: 'ng-ico-sliders', label: t('Chat size', 'Размер чата'), pill: ctrlValueLabel(c, k && k.chatSize) || '‹ ›', pillFn: function (cc, kk) { return ctrlValueLabel(cc, kk && kk.chatSize) || '‹ ›'; }, onLeft: function () { if (c && k) c.callControl(k.chatSize, 'down'); }, onRight: function () { if (c && k) c.callControl(k.chatSize, 'up'); }, onEnter: function () { if (c && k) c.callControl(k.chatSize, 'up'); } });
            addDrawerRow({ ico: 'ng-ico-palette', label: t('Chat font & opacity', 'Шрифт и прозрачность чата'), pill: ctrlValueLabel(c, k && k.chatFont) || '‹ ›', pillFn: function (cc, kk) { return ctrlValueLabel(cc, kk && kk.chatFont) || '‹ ›'; }, onLeft: function () { if (c && k) c.callControl(k.chatFont, 'down'); }, onRight: function () { if (c && k) c.callControl(k.chatFont, 'up'); }, onEnter: function () { if (c && k) c.callControl(k.chatBright, 'up'); } });
            addDrawerRow({ ico: 'ng-ico-clock', label: t('Chat delay', 'Задержка чата'), pill: ctrlValueLabel(c, k && k.chatDelay) || '‹ ›', pillFn: function (cc, kk) { return ctrlValueLabel(cc, kk && kk.chatDelay) || '‹ ›'; }, onLeft: function () { if (c && k) c.callControl(k.chatDelay, 'down'); }, onRight: function () { if (c && k) c.callControl(k.chatDelay, 'up'); }, onEnter: function () { if (c && k) c.callControl(k.chatDelay, 'up'); } });
            if (snap.mode === 'live') {
                addDrawerRow({ ico: 'ng-ico-send', label: t('Send message', 'Написать в чат'), onEnter: function () { closeDrawer(); close(); if (c && k) c.callControl(k.chatSend, 'enter'); } });
            }
            addDrawerSection(t('Video & Audio', 'Видео и звук'));
            addDrawerRow({ ico: 'ng-ico-stats', label: t('Playback stats', 'Статистика потока'), pill: (statsEnabled || snap.statsShown) ? t('On', 'Вкл') : t('Off', 'Выкл'), pillFn: function (cc, kk, sn) { return (statsEnabled || sn.statsShown) ? t('On', 'Вкл') : t('Off', 'Выкл'); }, onEnter: function () { toggleStats(); refresh(); } });
            addDrawerRow({ ico: 'ng-ico-audio', label: t('Audio track / volume', 'Звук и громкость'), pill: ctrlValueLabel(c, k && k.audio) || '›', pillFn: function (cc, kk) { return ctrlValueLabel(cc, kk && kk.audio) || '›'; }, onLeft: function () { if (c && k) c.callControl(k.audio, 'down'); }, onRight: function () { if (c && k) c.callControl(k.audio, 'up'); }, onEnter: function () { if (c && k) c.callControl(k.audio, 'enter'); } });
            if (snap.mode === 'live') {
                addDrawerRow({ ico: 'ng-ico-radio', label: t('Low latency', 'Низкая задержка'), pill: shortLatencyLabel(ctrlValueLabel(c, k && k.lowLatency)) || '‹ ›', pillFn: function (cc, kk) { return shortLatencyLabel(ctrlValueLabel(cc, kk && kk.lowLatency)) || '‹ ›'; }, onLeft: function () { if (c && k) c.callControl(k.lowLatency, 'down'); }, onRight: function () { if (c && k) c.callControl(k.lowLatency, 'up'); }, onEnter: function () { if (c && k) c.callControl(k.lowLatency, 'enter'); } });
            }
            addDrawerSection(t('Channel & Navigation', 'Канал и навигация'));
            if ((snap.mode === 'vod' || snap.mode === 'clip') && snap.canOpenLive) {
                addDrawerRow({ ico: 'ng-ico-radio', label: t('Switch to Live stream', 'Переключиться на эфир'), onEnter: function () { closeDrawer(); if (c && k) c.callControl(k.openLive, 'enter'); } });
            }
            if (snap.mode === 'clip' && snap.canOpenClipVod) {
                addDrawerRow({ ico: 'ng-ico-video', label: t('Open full VOD', 'Открыть полный VOD'), onEnter: function () { closeDrawer(); if (c && k) c.callControl(k.openVod, 'enter'); } });
            }
            if (!isWebOS()) {
                addDrawerRow({ ico: 'ng-ico-multi', label: t('Multi-stream', 'Мультистрим'), onEnter: function () { closeDrawer(); close(); if (c && k) c.callControl(k.multi, 'enter'); } });
                addDrawerRow({ ico: 'ng-ico-external', label: t('Open in external player', 'Открыть во внешнем плеере'), onEnter: function () { closeDrawer(); close(); if (c && k) c.callControl(k.external, 'enter'); } });
            }
            addDrawerRow({ ico: 'ng-ico-screen-off', label: t('Screen off (audio only)', 'Выключить экран'), onEnter: function () { closeDrawer(); close(); if (c && k) c.callControl(k.screenOff, 'enter'); } });
            addDrawerRow({ ico: 'ng-ico-close', label: t('Exit player', 'Выйти из плеера'), onEnter: function () { closeDrawer(); close(); if (c && c.exitPlayer) c.exitPlayer(); } });
        }

        if (drawerFrag) { els.drawerList.appendChild(drawerFrag); drawerFrag = null; }
        setClass(osdEl, 'ng-osd-drawer-active', true);
        setClass(root, 'ng-player-drawer-open', true);
        setClass(els.drawerBackdrop, 'ng-osd-drawer-open', true);
        setClass(els.drawer, 'ng-osd-drawer-open', true);
        clearAutoHide();
        updateFocus();
    }

    function closeDrawer() {
        activeDrawer = '';
        activeZone = 'dock';
        setClass(root, 'ng-player-drawer-open', false);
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
        setClass(root, 'ng-player-osd-open', true);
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
        clearAutoSpeedTimer();
        if (tickTimer) { clearInterval(tickTimer); tickTimer = null; }
        activeDrawer = '';
        isOpen = false;
        hoverActive = false;
        setClass(root, 'ng-player-osd-open', false);
        setClass(root, 'ng-player-drawer-open', false);
        if (osdEl) {
            setClass(osdEl, 'ng-osd-open', false);
            setClass(osdEl, 'ng-osd-drawer-active', false);
        }
        if (els.drawerBackdrop) setClass(els.drawerBackdrop, 'ng-osd-drawer-open', false);
        if (els.drawer) setClass(els.drawer, 'ng-osd-drawer-open', false);
        if (!isScene2Visible()) {
            statsEnabled = false;
            if (statsTimer) { clearInterval(statsTimer); statsTimer = null; }
            if (els.stats) setClass(els.stats, 'ng-osd-stats-on', false);
        }
        updateMiniSpeed();
    }

    function showZapHud(item, idx, total) {
        if (!buildDom() || !zapEl || !item) return;
        var initials = String(item.channel || item.login || '?').slice(0, 2).toUpperCase();
        zapEls.avatar.textContent = '';
        if (item.avatar && item.avatar.indexOf('http') === 0) {
            var img = doc.createElement('img');
            img.className = 'ng-zap-avatar';
            img.src = item.avatar;
            img.alt = '';
            img.onerror = function () { zapEls.avatar.textContent = initials; };
            zapEls.avatar.appendChild(img);
        } else {
            zapEls.avatar.textContent = initials;
        }
        zapEls.name.textContent = item.channel || item.login || '';
        var mp = [];
        if (item.game) mp.push(item.game);
        if (item.viewers) mp.push(String(item.viewers));
        zapEls.meta.textContent = mp.join('  •  ');
        zapEls.pos.textContent = (idx + 1) + ' / ' + total;
        setClass(zapEl, 'ng-show', true);
        if (zapHideTimer) clearTimeout(zapHideTimer);
        zapHideTimer = setTimeout(function () {
            if (zapEl) setClass(zapEl, 'ng-show', false);
        }, 2500);
    }

    function zapChannel(dir) {
        var c = core();
        var list = (mockState && mockState.zapList) ? mockState.zapList : (c && c.getZapList ? c.getZapList() : []);
        if (!list || !list.length) {
            showPlayerToast(t('No live channels to zap', 'Нет каналов для переключения'));
            return;
        }
        if (zapList.length !== list.length || zapIdx < 0 || zapIdx >= list.length) {
            zapList = list;
            var curId = (mockState && mockState.channel) || (c && c.getCurrentLiveId ? c.getCurrentLiveId() : '');
            zapIdx = 0;
            for (var i = 0; i < list.length; i++) {
                if (list[i].login === curId || list[i].id === curId || list[i].channel === curId) {
                    zapIdx = i;
                    break;
                }
            }
        }
        zapIdx = (zapIdx + dir + list.length) % list.length;
        var target = list[zapIdx];
        if (isOpen) close();
        showZapHud(target, zapIdx, list.length);
        if (zapSwitchTimer) clearTimeout(zapSwitchTimer);
        zapSwitchTimer = setTimeout(function () {
            zapSwitchTimer = null;
            if (mockState) {
                mockState.channel = target.channel || target.login;
                mockState.game = target.game || '';
                if (isOpen) refresh();
                return;
            }
            if (c && c.zapLive && target.raw) c.zapLive(target.raw);
        }, 400);
    }

    function clearAutoSpeedTimer() {
        if (autoSpeedTimer) { clearTimeout(autoSpeedTimer); autoSpeedTimer = null; }
    }

    function onStreamStart(mode, name) {
        clearAutoSpeedTimer();
        var kStr = String(mode || '') + '|' + String(name || '');
        if (mode !== 'vod' && mode !== 'clip') {
            updateMiniSpeed();
            return;
        }
        if (lsGet('ng_remember_speed') !== '1' || lastAutoSpeedKey === kStr) {
            updateMiniSpeed();
            return;
        }
        var saved = parseFloat(lsGet('ng_last_speed') || '1');
        var idx = SPEEDS.indexOf(saved);
        if (idx < 0 || Math.abs(saved - 1) <= 0.01) {
            updateMiniSpeed();
            return;
        }
        lastAutoSpeedKey = kStr;
        var tries = 0;
        function pollApply() {
            autoSpeedTimer = null;
            tries++;
            if (!isScene2Visible() || lastAutoSpeedKey !== kStr) return;
            var v = doc.getElementById ? doc.getElementById('sttv_main') : null;
            var st = null;
            try { st = w.STTVSpeed && w.STTVSpeed.status ? w.STTVSpeed.status() : null; } catch (e) {}
            var stType = st && st.stream ? st.stream.t : 0;
            var ready = (!v || (v.readyState >= 2)) && (!st || stType === 2 || stType === 3);
            if (!ready && tries < 24) {
                autoSpeedTimer = setTimeout(pollApply, 350);
                return;
            }
            var c = core();
            var k = c && c.getKeys ? c.getKeys() : null;
            if (c && k && c.callControl) c.callControl(k.speed, 'set', idx);
            showPlayerToast(t('Speed ' + saved + '× restored', 'Скорость ' + saved + '× применена'));
            updateMiniSpeed();
        }
        autoSpeedTimer = setTimeout(pollApply, 350);
    }

    function consumeEv(ev) {
        if (w.NgInput && w.NgInput.consume) { w.NgInput.consume(ev); return; }
        if (ev && ev.preventDefault) ev.preventDefault();
        if (ev && ev.stopImmediatePropagation) ev.stopImmediatePropagation();
        else if (ev && ev.stopPropagation) ev.stopPropagation();
    }

    function handleInput(ev, info, isUp) {
        var action = info && info.action ? info.action : '';
        var isRepeat = !!(info && info.isRepeat);
        var c = core();

        // Media keys work even when OSD is closed
        if (action === 'PLAY' || action === 'PAUSE' || action === 'PLAY_PAUSE') {
            consumeEv(ev);
            if (!isUp && !isRepeat) {
                if (mockState) mockState.playing = !mockState.playing;
                else if (c && c.togglePlay) c.togglePlay();
                if (isOpen) refresh();
            }
            return;
        }
        if (action === 'STOP') {
            consumeEv(ev);
            if (!isUp && !isRepeat) {
                close();
                if (c && c.exitPlayer) c.exitPlayer();
            }
            return;
        }
        if (action === 'REWIND' || action === 'FAST_FORWARD') {
            var snapM = getSnapshot();
            if (snapM.mode === 'vod' || snapM.mode === 'clip') {
                consumeEv(ev);
                if (!isUp) {
                    var step = getSeekStep(snapM.mode);
                    var delta = action === 'REWIND' ? -step : step;
                    if (mockState) mockState.cur = Math.max(0, Math.min(mockState.dur, mockState.cur + delta));
                    else if (c && c.seekBy) c.seekBy(delta);
                    if (!isOpen) open();
                    else refresh();
                }
            } else if (action === 'REWIND' && snapM.mode === 'live') {
                consumeEv(ev);
                if (!isUp && !isRepeat) triggerLiveRewind();
            }
            return;
        }

        // Live Channel Zapping (Ch+ / Ch-, 427 / 428)
        if ((action === 'CH_UP' || action === 'CH_DOWN') && !activeDrawer) {
            var snapZ = getSnapshot();
            if (snapZ.mode === 'live') {
                consumeEv(ev);
                if (!isUp && !isRepeat) zapChannel(action === 'CH_UP' ? 1 : -1);
                return;
            }
        }

        // LG Remote Color Hotkeys (403 Red, 404 Green, 405 Yellow, 406 Blue)
        if (action === 'RED' || action === 'GREEN' || action === 'YELLOW' || action === 'BLUE') {
            consumeEv(ev);
            if (!isUp && !isRepeat) {
                var snapC = getSnapshot();
                var kc = c && c.getKeys ? c.getKeys() : null;
                if (action === 'RED') {
                    if (mockState) { mockState.chatShown = !mockState.chatShown; }
                    else if (c && kc) c.callControl(kc.chat, 'enter');
                    showPlayerToast(snapC.chatShown ? t('Chat hidden', 'Чат скрыт') : t('Chat shown', 'Чат показан'));
                    if (isOpen) refresh();
                } else if (action === 'GREEN') {
                    if (snapC.mode === 'vod' || snapC.mode === 'clip') {
                        if (!isOpen) open();
                        openDrawer('speed');
                    } else {
                        triggerLiveRewind();
                    }
                } else if (action === 'YELLOW') {
                    if (!isOpen) open();
                    openDrawer('quality');
                } else if (action === 'BLUE') {
                    toggleStats();
                    if (isOpen) refresh();
                }
            }
            return;
        }

        if (!isOpen && !activeDrawer) {
            if (action === 'BACK') {
                consumeEv(ev);
                if (!isUp && !isRepeat) {
                    close();
                    if (c && c.exitPlayer) c.exitPlayer();
                }
                return;
            }
            if (action === 'OK' || action === 'UP' || action === 'DOWN' || action === 'LEFT' || action === 'RIGHT') {
                consumeEv(ev);
                if (!isUp) open();
            }
            return;
        }

        if (!action) return;
        consumeEv(ev);
        if (isUp) return;
        scheduleAutoHide();

        if (activeDrawer) {
            if (action === 'BACK') {
                if (!isRepeat) closeDrawer();
                return;
            }
            if (action === 'UP') {
                if (drawerItems.length) drawerIndex = (drawerIndex - 1 + drawerItems.length) % drawerItems.length;
                updateFocus();
                return;
            }
            if (action === 'DOWN') {
                if (drawerItems.length) drawerIndex = (drawerIndex + 1) % drawerItems.length;
                updateFocus();
                return;
            }
            if (action === 'LEFT' && drawerItems[drawerIndex] && drawerItems[drawerIndex].onLeft) {
                drawerItems[drawerIndex].onLeft();
                refreshDrawerPills();
                refresh();
                return;
            }
            if (action === 'RIGHT' && drawerItems[drawerIndex] && drawerItems[drawerIndex].onRight) {
                drawerItems[drawerIndex].onRight();
                refreshDrawerPills();
                refresh();
                return;
            }
            if (action === 'OK' && !isRepeat && drawerItems[drawerIndex] && drawerItems[drawerIndex].onEnter) {
                drawerItems[drawerIndex].onEnter();
                refreshDrawerPills();
                return;
            }
            return;
        }

        if (action === 'BACK') {
            if (!isRepeat) close();
            return;
        }

        if (activeZone === 'timeline') {
            if (action === 'DOWN') { activeZone = 'dock'; updateFocus(); return; }
            if (action === 'LEFT') {
                var sL = getSeekStep(getSnapshot().mode);
                if (mockState) mockState.cur = Math.max(0, mockState.cur - sL);
                else if (c && c.seekBy) c.seekBy(-sL);
                refresh();
                return;
            }
            if (action === 'RIGHT') {
                var sR = getSeekStep(getSnapshot().mode);
                if (mockState) mockState.cur = Math.min(mockState.dur, mockState.cur + sR);
                else if (c && c.seekBy) c.seekBy(sR);
                refresh();
                return;
            }
            if (action === 'OK' && !isRepeat) {
                if (mockState) mockState.playing = !mockState.playing;
                else if (c && c.togglePlay) c.togglePlay();
                refresh();
                return;
            }
            return;
        }

        if (action === 'UP') {
            var snap = getSnapshot();
            if ((snap.mode === 'vod' || snap.mode === 'clip') && snap.dur > 0) {
                activeZone = 'timeline';
                updateFocus();
            }
            return;
        }
        if (action === 'LEFT') {
            if (dockItems.length) dockIndex = (dockIndex - 1 + dockItems.length) % dockItems.length;
            updateFocus();
            return;
        }
        if (action === 'RIGHT') {
            if (dockItems.length) dockIndex = (dockIndex + 1) % dockItems.length;
            updateFocus();
            return;
        }
        if (action === 'OK' && !isRepeat && dockItems[dockIndex]) {
            if (!dockItems[dockIndex].disabled && dockItems[dockIndex].action) dockItems[dockIndex].action();
        }
    }

    function onKeyDownFallback(ev) {
        if (!hasClass(root, 'ng-ui')) return;
        var tag = ev.target && ev.target.tagName ? ev.target.tagName.toUpperCase() : '';
        if (tag === 'INPUT' || tag === 'TEXTAREA') return;
        if (!isScene2Visible() || (!activeDrawer && hasBlockingOverlay())) return;
        var code = ev.keyCode || ev.which;
        var action = code === 461 || code === 113 || code === 27 || code === 8 || code === 10009 ? 'BACK'
            : code === 13 ? 'OK' : code === 37 ? 'LEFT' : code === 38 ? 'UP' : code === 39 ? 'RIGHT' : code === 40 ? 'DOWN' : '';
        if (action) handleInput(ev, { action: action, code: code, isRepeat: !!ev.repeat }, false);
    }

    if (!w.NgInput && doc.addEventListener) {
        doc.addEventListener('keydown', onKeyDownFallback, true);
    }

    w.NgPlayer = {
        open: open,
        close: close,
        openDrawer: openDrawer,
        closeDrawer: closeDrawer,
        onStreamStart: onStreamStart,
        showZapHud: showZapHud,
        hideZapHud: function () { if (zapEl) setClass(zapEl, 'ng-show', false); },
        showPlayerToast: showPlayerToast,
        updateMiniSpeed: updateMiniSpeed,
        hasActiveDrawer: function () { return !!activeDrawer; },
        isMockActive: function () { return !!(mockState && mockState.scene2); },
        handleInput: handleInput,
        refresh: refresh,
        formatTime: formatTime,
        setMockState: function (st) { mockState = st || null; if (st) { open(); } else { close(); } },
        state: function () {
            return {
                open: isOpen,
                zone: activeZone,
                dockIndex: dockIndex,
                drawer: activeDrawer,
                drawerIndex: drawerIndex,
                zapVisible: !!(zapEl && hasClass(zapEl, 'ng-show')),
                zapIdx: zapIdx,
                miniSpeedVisible: !!(miniSpeedEl && hasClass(miniSpeedEl, 'ng-show')),
                statsEnabled: statsEnabled,
                statsVisible: !!(els.stats && hasClass(els.stats, 'ng-osd-stats-on')),
                toastText: toastEl && hasClass(toastEl, 'ng-show') ? toastEl.textContent : ''
            };
        }
    };
})(window);
