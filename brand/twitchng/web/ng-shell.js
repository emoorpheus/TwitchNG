/*
 * ng-shell.js - Twitch NG self-owned 10-foot non-player application shell & spatial focus engine.
 * Strict ES5 (old webOS Chromium compatibility). Zero external dependencies.
 *
 * Architecture mirrors NgPlayer:
 *   - Drives window.TwitchNGCore (injected by build/build-app.mjs) directly
 *   - Owns #ng_app inside #scene1 (zero MutationObserver hacks on legacy grids)
 *   - Respects html.ng-ui / TwitchNG.ui(false) / TwitchNG.oled(false) cleanly
 *   - Keeps #scene2 / NgPlayer completely intact and yields keydown when player/welcome/modal open
 */
(function (w) {
    'use strict';
    var doc = w.document;
    var root = doc && doc.documentElement;
    if (!doc || !root || w.NgShell) return;

    var B = w.NgBrowse;
    var S = w.NgSettings;
    var core = function () { return w.TwitchNGCore || null; };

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
    function tr(en, ru) { return B ? B.tr(en, ru) : en; }
    function isRu() { return B ? B.isRu() : false; }

    var toastEl = null;
    var toastTimer = null;
    function showToast(msg) {
        if (!doc.body) return;
        if (!toastEl || !toastEl.parentNode) {
            toastEl = make('div', '');
            toastEl.id = 'ng_shell_toast';
            doc.body.appendChild(toastEl);
        }
        toastEl.textContent = String(msg || '');
        setClass(toastEl, 'ng-show', true);
        if (toastTimer) clearTimeout(toastTimer);
        toastTimer = setTimeout(function () {
            if (toastEl) setClass(toastEl, 'ng-show', false);
        }, 2400);
    }

    var appEl = null;
    var ui = {};
    var route = 'home';          // 'home'|'followed'|'channels'|'channel'|'games'|'category'|'videos'|'clips'|'history'|'search'|'settings'|'user'
    var subTab = 'live';         // route-specific segmented tab
    var periodPos = 2;           // 1=day, 2=week, 3=month, 4=all
    var homeFeatured = false;
    var vodHighlights = false;
    var gamesFollowed = false;
    var searchQuery = '';
    var searchTab = 'channels';  // 'channels'|'live'|'games'|'videos'
    var recentSearches = [];
    var channelCtx = null;
    var gameCtx = null;
    var lastOpenedGameId = '';
    var routeStack = [];         // back history for hubs
    var focusZone = 'grid';      // 'nav'|'header'|'hub'|'tabs'|'grid'|'set-cats'|'set-rows'|'drawer'|'modal'
    var navOpen = false;
    var navIndex = 2;
    var headerIndex = 0;
    var hubIndex = 0;
    var recentIndex = 0;
    var tabIndex = 0;
    var gridIndex = 0;
    var gridCols = 3;
    var setCatIndex = 0;
    var setRowIndex = 0;
    var drawerOpen = false;
    var drawerIndex = 0;
    var drawerItems = [];
    var modalKind = '';          // ''|'exit'|'about'|'news'|'controls'
    var modalIndex = 0;
    var modalBtns = [];
    var activeFocusNodes = { nav: [], header: [], recent: [], hub: [], tabs: [], grid: [], setCats: [], setRows: [], drawer: [], modal: [] };
    var currentItems = [];
    var navEntries = [];
    var mockData = null;
    var okDownTimer = null;
    var okLongFired = false;
    var okPendingIdx = -1;
    var lastContentZone = 'grid';
    var lastFocusedEl = null;
    var cachedRowStep = 0;
    var cachedGridRow = -1;
    var scrollRafId = 0;
    var hydrateTimer = null;
    var clockTimer = null;
    var authState = null;

    try {
        var rs = w.localStorage.getItem('ng_recent_searches');
        if (rs) recentSearches = JSON.parse(rs) || [];
    } catch (e) {}

    function saveRecent(q) {
        if (!q) return;
        var next = [q], i;
        for (i = 0; i < recentSearches.length && next.length < 5; i++) {
            if (recentSearches[i] !== q) next.push(recentSearches[i]);
        }
        recentSearches = next;
        try { w.localStorage.setItem('ng_recent_searches', JSON.stringify(recentSearches)); } catch (e) {}
    }

    function isUiActive() {
        return hasClass(root, 'ng-ui');
    }

    var isClassic = hasClass(root, 'ng-classic');
    function applyPrefs() {
        var c = core();
        var hideClk = false;
        if (c && c.getSetting) {
            var hc = c.getSetting('hide_main_clock');
            if (hc && hc.index === 1) hideClk = true;
            var an = c.getSetting('app_animations');
            if (an && typeof an.index === 'number') setClass(root, 'ng-no-anim', an.index === 0);
        }
        if (ui.clock) ui.clock.style.display = hideClk ? 'none' : '';
    }
    function syncActiveClass() {
        var on = isUiActive();
        setClass(root, 'ng-shell-ready', on);
        if (appEl) appEl.style.display = on ? '' : 'none';
        if (on) applyPrefs();
    }

    function cancelOkTimer() {
        if (okDownTimer) { clearTimeout(okDownTimer); okDownTimer = null; }
        okLongFired = false;
        okPendingIdx = -1;
    }

    function restoreContentFocus() {
        var target = lastContentZone || 'grid';
        if (route === 'settings') {
            focusZone = (target === 'set-rows' && activeFocusNodes.setRows.length) ? 'set-rows' : 'set-cats';
        } else if (route === 'search') {
            if (target === 'recent' && activeFocusNodes.recent.length) focusZone = 'recent';
            else if (target === 'tabs' && activeFocusNodes.tabs.length) focusZone = 'tabs';
            else if (target === 'grid' && activeFocusNodes.grid.length) focusZone = 'grid';
            else focusZone = 'header';
        } else if (activeFocusNodes.grid.length && target === 'grid') {
            focusZone = 'grid';
        } else if (activeFocusNodes.tabs.length) {
            focusZone = 'tabs';
        } else if (activeFocusNodes.hub.length) {
            focusZone = 'hub';
        } else if (activeFocusNodes.header.length) {
            focusZone = 'header';
        } else {
            focusZone = 'grid';
        }
        applyFocus();
    }

    function isBlockedByOtherLayer() {
        if (mockData && mockData.forceActive) return false;
        var c = core();
        if (c) {
            if (c.isScene2Visible && c.isScene2Visible()) return true;
            if (c.isWelcomeVisible && c.isWelcomeVisible()) return true;
            if (c.isNativeBlockingModal && c.isNativeBlockingModal()) return true;
        }
        return false;
    }

    function buildShellDom() {
        var scene1 = doc.getElementById('scene1');
        if (!scene1) return null;
        if (appEl && appEl.parentNode) return appEl;

        appEl = make('div', '');
        appEl.id = 'ng_app';

        // Left navigation rail + scrim
        ui.navScrim = make('div', 'ng-nav-scrim');
        ui.navScrim.onclick = function () { setNavOpen(false); restoreContentFocus(); };
        ui.nav = make('div', 'ng-nav');
        var brand = make('div', 'ng-nav-brand');
        var markEl = make('div', 'ng-nav-logo-mark');
        if (w.TwitchNG && w.TwitchNG.markHtml) markEl.innerHTML = w.TwitchNG.markHtml();
        else markEl.textContent = 'TV';
        brand.appendChild(markEl);
        var bTxt = make('div', 'ng-nav-brand-txt', 'Twitch ');
        bTxt.appendChild(make('span', '', 'NG'));
        brand.appendChild(bTxt);
        ui.nav.appendChild(brand);
        ui.navList = make('div', 'ng-nav-list');
        ui.navFoot = make('div', 'ng-nav-foot');
        ui.nav.appendChild(ui.navList);
        ui.nav.appendChild(ui.navFoot);

        // Main stage
        ui.stage = make('div', 'ng-stage');
        ui.header = make('div', 'ng-header');
        var hLeft = make('div', 'ng-header-left');
        ui.title = make('div', 'ng-title', '');
        ui.subtitle = make('div', 'ng-subtitle', '');
        hLeft.appendChild(ui.title);
        hLeft.appendChild(ui.subtitle);
        var hRight = make('div', 'ng-header-right');
        ui.headerPills = make('div', 'ng-header-pills');
        ui.updated = make('div', 'ng-updated', '');
        ui.clock = make('div', 'ng-clock', '');
        hRight.appendChild(ui.headerPills);
        hRight.appendChild(ui.updated);
        hRight.appendChild(ui.clock);
        ui.header.appendChild(hLeft);
        ui.header.appendChild(hRight);

        ui.hubSlot = make('div', '');
        ui.searchSlot = make('div', '');
        ui.tabsRow = make('div', 'ng-tabs-row');
        ui.tabs = make('div', 'ng-tabs');
        ui.tabsRight = make('div', 'ng-tabs');
        ui.tabsRow.appendChild(ui.tabs);
        ui.tabsRow.appendChild(ui.tabsRight);
        ui.body = make('div', 'ng-body');

        ui.stage.appendChild(ui.header);
        ui.stage.appendChild(ui.hubSlot);
        ui.stage.appendChild(ui.searchSlot);
        ui.stage.appendChild(ui.tabsRow);
        ui.stage.appendChild(ui.body);

        // Slide-over drawer (context actions & setting pickers)
        ui.drawerBackdrop = make('div', 'ng-drawer-backdrop');
        ui.drawerBackdrop.onclick = closeDrawer;
        ui.drawer = make('div', 'ng-drawer');
        var dh = make('div', 'ng-drawer-head');
        ui.drawerTitle = make('div', 'ng-drawer-title', '');
        ui.drawerSub = make('div', 'ng-drawer-sub', '');
        dh.appendChild(ui.drawerTitle);
        dh.appendChild(ui.drawerSub);
        ui.drawerList = make('div', 'ng-drawer-list');
        ui.drawerFoot = make('div', 'ng-drawer-foot');
        ui.drawerFoot.appendChild(make('span', '', tr('OK — Select', 'OK — Выбрать')));
        ui.drawerFoot.appendChild(make('span', '', tr('Back — Close', 'Назад — Закрыть')));
        ui.drawer.appendChild(dh);
        ui.drawer.appendChild(ui.drawerList);
        ui.drawer.appendChild(ui.drawerFoot);

        // Unified true-black #000 system modal (Exit, About, What's New, Controls)
        ui.modalWrap = make('div', 'ng-modal-wrap');
        ui.modalWrap.onclick = function (ev) {
            if (ev && ev.target === ui.modalWrap && modalKind) closeModal();
        };
        ui.modalCard = make('div', 'ng-modal-card');
        ui.modalWrap.appendChild(ui.modalCard);

        appEl.appendChild(ui.navScrim);
        appEl.appendChild(ui.nav);
        appEl.appendChild(ui.stage);
        appEl.appendChild(ui.drawerBackdrop);
        appEl.appendChild(ui.drawer);
        appEl.appendChild(ui.modalWrap);

        // Stop Magic Remote pointer/click events inside #ng_app from leaking into legacy M4.onclick
        if (appEl.addEventListener) {
            var stopAppPtr = function (ev) { if (ev && ev.stopPropagation) ev.stopPropagation(); };
            appEl.addEventListener('click', stopAppPtr, false);
            appEl.addEventListener('mousedown', stopAppPtr, false);
            appEl.addEventListener('mousemove', stopAppPtr, false);
            appEl.addEventListener('click', function (ev) {
                var tgt = ev && ev.target;
                if (tgt && tgt.tagName && String(tgt.tagName).toUpperCase() === 'BUTTON' && typeof tgt.blur === 'function') {
                    try { tgt.blur(); } catch (e) {}
                }
            }, false);

            // Throttled Magic Remote wheel scrolling across grids, side menu, drawers & settings
            var lastWheelAt = 0;
            appEl.addEventListener('wheel', function (ev) {
                if (!isUiActive() || modalKind) return;
                var dy = ev.deltaY || 0;
                if (!dy) return;
                var nowT = Date.now();
                if (nowT - lastWheelAt < 90) { if (ev.preventDefault) ev.preventDefault(); return; }
                lastWheelAt = nowT;
                if (ev.preventDefault) ev.preventDefault();
                if (ev.stopPropagation) ev.stopPropagation();
                var dir = dy > 0 ? 1 : -1;
                if (drawerOpen) {
                    if (drawerItems.length) {
                        drawerIndex = (drawerIndex + dir + drawerItems.length) % drawerItems.length;
                        applyFocus();
                    }
                    return;
                }
                if (navOpen) {
                    navIndex = Math.max(0, Math.min(navEntries.length - 1, navIndex + dir));
                    focusZone = 'nav';
                    applyFocus();
                    return;
                }
                if (route === 'settings') {
                    var tgt = ev.target;
                    var inCats = false;
                    while (tgt && tgt !== appEl) {
                        if (hasClass(tgt, 'ng-set-cats')) { inCats = true; break; }
                        tgt = tgt.parentNode;
                    }
                    if (inCats) {
                        var cats = S.getCategories();
                        setCatIndex = Math.max(0, Math.min(cats.length - 1, setCatIndex + dir));
                        setRowIndex = 0;
                        focusZone = 'set-cats';
                        render();
                    } else {
                        var rItems = S.getCategories()[setCatIndex].items;
                        setRowIndex = Math.max(0, Math.min(rItems.length - 1, setRowIndex + dir));
                        focusZone = 'set-rows';
                        applyFocus();
                    }
                    return;
                }
                if (activeFocusNodes.grid.length) {
                    var nextIdx = Math.max(0, Math.min(activeFocusNodes.grid.length - 1, gridIndex + dir * gridCols));
                    if (nextIdx !== gridIndex) {
                        gridIndex = nextIdx;
                        focusZone = 'grid';
                        applyFocus();
                        var c = core();
                        if (c && !mockData && dir > 0 && gridIndex >= activeFocusNodes.grid.length - gridCols * 2) {
                            c.loadMore(getScreenKeyForRoute());
                        }
                    }
                }
            }, { passive: false });
        }

        scene1.appendChild(appEl);
        updateClock();
        if (!clockTimer) clockTimer = setInterval(updateClock, 15000);
        syncActiveClass();
        return appEl;
    }

    function updateClock() {
        if (!ui.clock) return;
        applyPrefs();
        if (ui.clock.style.display === 'none') return;
        var now = new Date();
        var hh = now.getHours() < 10 ? '0' + now.getHours() : String(now.getHours());
        var mm = now.getMinutes() < 10 ? '0' + now.getMinutes() : String(now.getMinutes());
        var days = isRu() ? ['Вс', 'Пн', 'Вт', 'Ср', 'Чт', 'Пт', 'Сб'] : ['Sun', 'Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat'];
        var mons = isRu() ? ['янв', 'фев', 'мар', 'апр', 'мая', 'июн', 'июл', 'авг', 'сен', 'окт', 'ноя', 'дек'] : ['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec'];
        ui.clock.innerHTML = '';
        var dTxt = isRu() ? days[now.getDay()] + ', ' + now.getDate() + ' ' + mons[now.getMonth()] : days[now.getDay()] + ', ' + mons[now.getMonth()] + ' ' + now.getDate();
        ui.clock.appendChild(doc.createTextNode(dTxt));
        ui.clock.appendChild(make('strong', '', hh + ':' + mm));
    }

    function buildNav() {
        if (!ui.navList || !ui.navFoot) return;
        ui.navList.innerHTML = '';
        ui.navFoot.innerHTML = '';
        activeFocusNodes.nav = [];
        navEntries = [];

        var c = core();
        var users = mockData && mockData.users ? mockData.users : (c && c.getUsers ? c.getUsers() : []);
        var activeUser = users && users.length ? users[0] : null;

        function addNav(parent, opts) {
            var item = make('div', 'ng-nav-item');
            if (opts.id && opts.id === route) setClass(item, 'ng-active', true);
            if (opts.avatar && B) {
                item.appendChild(B.renderAvatar(doc, opts.avatar, opts.label, 'ng-nav-avatar'));
            } else {
                item.appendChild(make('span', 'ng-nav-ico ' + opts.ico));
            }
            item.appendChild(make('span', 'ng-nav-label', opts.label));
            item.onmouseenter = function () {
                if (modalKind || drawerOpen || !navOpen) return;
                var idx = navEntries.indexOf(opts);
                if (idx >= 0) { navIndex = idx; focusZone = 'nav'; applyFocus(); }
            };
            item.onclick = function () {
                navIndex = navEntries.indexOf(opts);
                if (navIndex < 0) navIndex = 0;
                setNavOpen(false);
                if (opts.action) opts.action();
            };
            parent.appendChild(item);
            activeFocusNodes.nav.push(item);
            navEntries.push(opts);
        }

        // Account
        addNav(ui.navList, { id: 'user', ico: 'ng-ico-user', avatar: activeUser && activeUser.logo, label: activeUser ? activeUser.displayName : tr('Sign in', 'Войти'), action: function () { go('user'); } });
        ui.navList.appendChild(make('div', 'ng-nav-sep'));

        // Browse
        addNav(ui.navList, { id: 'search', ico: 'ng-ico-search', label: tr('Search', 'Поиск'), action: function () { go('search'); } });
        addNav(ui.navList, { id: 'home', ico: 'ng-ico-radio', label: tr('Live', 'В эфире'), action: function () { go('home'); } });
        addNav(ui.navList, { id: 'followed', ico: 'ng-ico-heart', label: tr('Followed', 'Подписки'), action: function () { go('followed'); } });
        addNav(ui.navList, { id: 'channels', ico: 'ng-ico-users', label: tr('Channels', 'Каналы'), action: function () { go('channels'); } });
        addNav(ui.navList, { id: 'games', ico: 'ng-ico-gamepad', label: tr('Categories', 'Категории'), action: function () { go('games'); } });
        addNav(ui.navList, { id: 'videos', ico: 'ng-ico-video', label: tr('Videos', 'Видео'), action: function () { go('videos'); } });
        addNav(ui.navList, { id: 'clips', ico: 'ng-ico-clapperboard', label: tr('Clips', 'Клипы'), action: function () { go('clips'); } });
        addNav(ui.navList, { id: 'history', ico: 'ng-ico-history', label: tr('History', 'История'), action: function () { go('history'); } });

        // System
        addNav(ui.navFoot, { id: 'settings', ico: 'ng-ico-settings', label: tr('Settings', 'Настройки'), action: function () { go('settings'); } });
        addNav(ui.navFoot, { ico: 'ng-ico-news', label: tr("What's new", 'Что нового'), action: function () { openModal('news'); } });
        addNav(ui.navFoot, { ico: 'ng-ico-about', label: tr('About', 'О приложении'), action: function () { openModal('about'); } });
        addNav(ui.navFoot, { ico: 'ng-ico-controls', label: tr('Controls', 'Управление'), action: function () { openModal('controls'); } });
        addNav(ui.navFoot, { ico: 'ng-ico-exit', label: tr('Exit', 'Выход'), action: function () { openModal('exit'); } });
    }

    function setNavOpen(open) {
        if (open && !navOpen && focusZone !== 'nav' && focusZone !== 'drawer' && focusZone !== 'modal') {
            lastContentZone = focusZone;
        }
        navOpen = !!open;
        if (ui.nav) setClass(ui.nav, 'ng-open', navOpen);
        if (ui.navScrim) setClass(ui.navScrim, 'ng-open', navOpen);
    }

    function getScreenKeyForRoute() {
        var c = core();
        if (!c || !c.SCREENS) return 1;
        var SC = c.SCREENS;
        if (route === 'home') return homeFeatured ? SC.featured : SC.live;
        if (route === 'followed') return SC.userLive;
        if (route === 'channels') return SC.userChannels;
        if (route === 'channel') return subTab === 'vod' ? SC.channelVod : (subTab === 'clip' ? SC.channelClip : SC.channelContent);
        if (route === 'games') return gamesFollowed ? SC.userGames : SC.games;
        if (route === 'category') return subTab === 'vod' ? SC.aGameVod : (subTab === 'clip' ? SC.aGameClip : SC.aGame);
        if (route === 'videos') return SC.vod;
        if (route === 'clips') return SC.clip;
        if (route === 'search') {
            if (searchTab === 'channels') return SC.searchChannels;
            if (searchTab === 'live') return SC.searchLive;
            if (searchTab === 'games') return SC.searchGames;
            return SC.searchVod;
        }
        return SC.live;
    }

    function makePill(text, opts) {
        var p = make('button', 'ng-pill' + (opts && opts.active ? ' ng-active' : ''));
        p.type = 'button';
        if (opts && opts.ico) p.appendChild(make('span', 'ng-pill-ico ' + opts.ico));
        p.appendChild(doc.createTextNode(text));
        p.onclick = function () { if (opts && opts.onClick) opts.onClick(); };
        return p;
    }

    function renderEmpty(ico, title, sub, btnLabel, onBtn) {
        var e = make('div', 'ng-empty');
        e.appendChild(make('div', 'ng-empty-ico ' + ico));
        e.appendChild(make('div', 'ng-empty-title', title));
        if (sub) e.appendChild(make('div', 'ng-empty-sub', sub));
        if (btnLabel && onBtn) {
            var b = make('button', 'ng-btn ng-btn-primary', btnLabel);
            b.type = 'button';
            b.onclick = onBtn;
            e.appendChild(b);
            activeFocusNodes.grid = [b];
            currentItems = [{ _action: onBtn }];
        }
        return e;
    }

    function playOrOpenItem(item) {
        if (!item) return;
        if (item._action) { item._action(); return; }
        var c = core();
        if (item.kind === 'live' || item.kind === 'history-live') {
            if (c && c.playLive) c.playLive(item.raw, route);
            return;
        }
        if (item.kind === 'vod' || item.kind === 'history-vod') {
            if (c && c.playVod) c.playVod(item.raw, route);
            return;
        }
        if (item.kind === 'clip' || item.kind === 'history-clip') {
            if (c && c.playClip) c.playClip(item.raw, route);
            return;
        }
        if (item.kind === 'channel') {
            pushHistory();
            channelCtx = {
                id: item.channelId, login: item.login, displayName: item.displayName,
                logo: item.logo, partner: item.partner, isLive: item.isLive, isFollowing: true
            };
            route = 'channel';
            subTab = 'vod';
            gridIndex = 0;
            focusZone = 'tabs';
            if (c && c.openChannel) c.openChannel(channelCtx);
            render();
            return;
        }
        if (item.kind === 'game') {
            pushHistory();
            gameCtx = { id: item.id, name: item.name, thumb: item.thumb, viewers: item.viewers, channels: item.channels };
            lastOpenedGameId = String(item.id || '');
            route = 'category';
            subTab = 'live';
            gridIndex = 0;
            focusZone = 'tabs';
            if (c && c.openGame) c.openGame(item.id, item.name);
            render();
        }
    }

    function pushHistory() {
        routeStack.push({
            route: route, subTab: subTab, gridIndex: gridIndex, focusZone: focusZone,
            channelCtx: channelCtx, gameCtx: gameCtx
        });
    }

    function popHistory() {
        var prev = routeStack.pop();
        if (!prev) return false;
        route = prev.route;
        subTab = prev.subTab;
        gridIndex = prev.gridIndex;
        focusZone = prev.focusZone === 'nav' ? 'grid' : prev.focusZone;
        channelCtx = prev.channelCtx;
        gameCtx = prev.gameCtx;
        var c = core();
        if (c && !mockData) {
            if (route === 'channel' && channelCtx && c.openChannel) {
                var ci = c.getChannelInfo ? c.getChannelInfo() : null;
                if (!ci || String(ci.id) !== String(channelCtx.id)) c.openChannel(channelCtx);
            } else if (route === 'category' && gameCtx && c.openGame && String(gameCtx.id || '') !== lastOpenedGameId) {
                lastOpenedGameId = String(gameCtx.id || '');
                c.openGame(gameCtx.id, gameCtx.name);
            }
        }
        render();
        return true;
    }

    function go(nextRoute, opts) {
        var c = core();
        route = nextRoute;
        if (nextRoute === 'channel' && opts && opts.channel) {
            channelCtx = {
                id: opts.channel.channelId || opts.channel.id || '',
                login: opts.channel.login || '',
                displayName: opts.channel.displayName || opts.channel.channel || opts.channel.login || '',
                logo: opts.channel.logo || '',
                partner: !!opts.channel.partner,
                isLive: !!opts.channel.isLive
            };
            subTab = (opts && opts.tab) || 'vod';
            gridIndex = 0;
            tabIndex = 0;
            headerIndex = 0;
            hubIndex = 0;
            focusZone = 'tabs';
            if (c && !mockData && c.openChannel) c.openChannel(channelCtx);
            render();
            return;
        }
        if (nextRoute === 'category' && opts && opts.game) {
            gameCtx = {
                id: opts.game.id || opts.game.gameId || '',
                name: opts.game.name || opts.game.game || '',
                thumb: opts.game.thumb || '',
                viewers: opts.game.viewers || '',
                channels: opts.game.channels || ''
            };
            lastOpenedGameId = String(gameCtx.id || '');
            subTab = (opts && opts.tab) || 'live';
            gridIndex = 0;
            tabIndex = 0;
            headerIndex = 0;
            hubIndex = 0;
            focusZone = 'tabs';
            if (c && !mockData && c.openGame) c.openGame(gameCtx.id, gameCtx.name);
            render();
            return;
        }
        subTab = (opts && opts.tab) || (nextRoute === 'history' ? 'live' : 'vod');
        gridIndex = 0;
        tabIndex = 0;
        headerIndex = 0;
        hubIndex = 0;
        focusZone = nextRoute === 'settings' ? 'set-cats' : (nextRoute === 'search' ? 'header' : 'grid');
        if (c && !mockData && ['home', 'followed', 'channels', 'games', 'videos', 'clips'].indexOf(nextRoute) >= 0) {
            c.loadScreen(getScreenKeyForRoute(), false);
        }
        render();
    }

    function openDrawer(title, sub, items) {
        if (!items || !items.length) return;
        if (focusZone !== 'drawer' && focusZone !== 'modal' && focusZone !== 'nav') lastContentZone = focusZone;
        drawerTitle(title, sub);
        drawerItems = items;
        drawerIndex = 0;
        activeFocusNodes.drawer = [];
        ui.drawerList.innerHTML = '';
        var i, it, row, left, right;
        for (i = 0; i < drawerItems.length; i++) {
            it = drawerItems[i];
            if (it.active) drawerIndex = i;
            row = make('div', 'ng-drawer-row' + (it.active ? ' ng-active' : ''));
            left = make('div', 'ng-drawer-row-left');
            if (it.ico) left.appendChild(make('span', 'ng-drawer-row-ico ' + it.ico));
            left.appendChild(make('span', '', it.label));
            row.appendChild(left);
            right = make('div', '');
            if (it.active) right.appendChild(make('span', 'ng-ico-check'));
            row.appendChild(right);
            (function (idx) {
                row.onmouseenter = function () {
                    if (!drawerOpen || modalKind) return;
                    drawerIndex = idx;
                    focusZone = 'drawer';
                    applyFocus();
                };
                row.onclick = function () {
                    drawerIndex = idx;
                    var item = drawerItems[idx];
                    if (item && item.action) item.action();
                };
            })(i);
            ui.drawerList.appendChild(row);
            activeFocusNodes.drawer.push(row);
        }
        drawerOpen = true;
        setClass(ui.drawerBackdrop, 'ng-open', true);
        setClass(ui.drawer, 'ng-open', true);
        focusZone = 'drawer';
        applyFocus();
    }

    function drawerTitle(t, s) {
        ui.drawerTitle.textContent = t || '';
        ui.drawerSub.textContent = s || '';
    }

    function closeDrawer() {
        drawerOpen = false;
        setClass(ui.drawerBackdrop, 'ng-open', false);
        setClass(ui.drawer, 'ng-open', false);
        restoreContentFocus();
    }

    function openCardContext(item) {
        if (!item || !B) return;
        var c = core();
        var acts = B.buildContextActions(item, {
            play: function () { closeDrawer(); playOrOpenItem(item); },
            playRewindVod: (item.kind === 'live' && item.raw) ? function () {
                closeDrawer();
                if (c && c.openLiveVodForStream) {
                    showToast(tr('Opening live VOD...', 'Открываем VOD эфира...'));
                    c.openLiveVodForStream(item.raw, function (ok, res) {
                        if (!ok) showToast(res === 'no_vod' ? tr('This stream has no active VOD archive', 'У этого эфира нет записи (архив отключён)') : tr('Could not open live VOD', 'Не удалось открыть VOD эфира'));
                    });
                }
            } : null,
            openChannel: function () {
                closeDrawer();
                pushHistory();
                channelCtx = { id: item.channelId, login: item.login, displayName: item.channel || item.displayName, logo: item.logo, partner: item.partner };
                route = 'channel'; subTab = 'vod'; gridIndex = 0; focusZone = 'tabs';
                if (c && c.openChannel) c.openChannel(channelCtx);
                render();
            },
            openGame: function () {
                closeDrawer();
                pushHistory();
                gameCtx = { id: item.gameId, name: item.game };
                lastOpenedGameId = String(item.gameId || '');
                route = 'category'; subTab = 'live'; gridIndex = 0; focusZone = 'tabs';
                if (c && c.openGame) c.openGame(item.gameId, item.game);
                render();
            },
            removeHistory: function () {
                closeDrawer();
                if (c && c.removeHistoryItem) c.removeHistoryItem(item.histType, item.histId);
                render();
            }
        });
        openDrawer(item.channel || item.displayName || item.name || '', item.title || item.game || '', acts);
    }

    function openModal(kind, opts) {
        modalKind = kind;
        modalIndex = 0;
        modalBtns = [];
        activeFocusNodes.modal = [];
        ui.modalCard.innerHTML = '';
        setClass(ui.modalCard, 'ng-modal-left', kind === 'news' || kind === 'controls');

        if (kind === 'confirm' && opts) {
            ui.modalCard.appendChild(make('div', 'ng-modal-title', opts.title || ''));
            if (opts.sub) ui.modalCard.appendChild(make('div', 'ng-panel-sub', opts.sub));
            var cBtns = make('div', 'ng-modal-btns');
            var cDefs = [
                { label: tr('Cancel', 'Отмена'), fn: closeModal },
                { label: opts.confirmLabel || tr('Confirm', 'Подтвердить'), fn: function () { closeModal(); if (opts.onConfirm) opts.onConfirm(); } }
            ];
            for (var cj = 0; cj < cDefs.length; cj++) {
                (function (d) {
                    var b = make('button', 'ng-modal-btn', d.label);
                    b.type = 'button';
                    b.onclick = d.fn;
                    cBtns.appendChild(b);
                    activeFocusNodes.modal.push(b);
                    modalBtns.push(d);
                })(cDefs[cj]);
            }
            ui.modalCard.appendChild(cBtns);
        } else if (kind === 'exit') {
            ui.modalCard.appendChild(make('div', 'ng-modal-title', tr('Are you sure you want to exit Twitch NG?', 'Вы хотите выйти из Twitch NG?')));
            var btns = make('div', 'ng-modal-btns');
            var defs = [
                { label: tr('Cancel', 'Отмена'), fn: closeModal },
                { label: tr('Minimize', 'Свернуть'), fn: function () { closeModal(); var c = core(); if (c && c.exitApp) c.exitApp(true); } },
                { label: tr('Exit', 'Закрыть'), fn: function () { closeModal(); var c = core(); if (c && c.exitApp) c.exitApp(false); } }
            ];
            var i;
            for (i = 0; i < defs.length; i++) {
                (function (d) {
                    var b = make('button', 'ng-modal-btn', d.label);
                    b.type = 'button';
                    b.onclick = d.fn;
                    btns.appendChild(b);
                    activeFocusNodes.modal.push(b);
                    modalBtns.push(d);
                })(defs[i]);
            }
            ui.modalCard.appendChild(btns);
        } else if (kind === 'about') {
            var ah = make('div', '');
            var ver = (w.TwitchNG && w.TwitchNG.version) || '2.0.2';
            if (w.TwitchNG && w.TwitchNG.aboutHtml) ah.innerHTML = w.TwitchNG.aboutHtml();
            else ah.textContent = 'Twitch NG ' + ver;
            var rtEl = ah.querySelector ? ah.querySelector('#about_runningtime') : null;
            if (rtEl) {
                rtEl.removeAttribute('id');
                var ms = (core() && core().getRunTimeMs) ? core().getRunTimeMs() : 0;
                var sec = Math.max(0, Math.floor(ms / 1000));
                var hh = Math.floor(sec / 3600), mm = Math.floor((sec % 3600) / 60), ss = sec % 60;
                var fmt;
                if (isRu()) {
                    fmt = (hh > 0 ? hh + ' ч ' : '') + (mm > 0 || hh > 0 ? mm + ' мин ' : '') + ss + ' сек';
                } else {
                    fmt = (hh > 0 ? hh + 'h ' : '') + (mm > 0 || hh > 0 ? mm + 'm ' : '') + ss + 's';
                }
                rtEl.textContent = tr('Running time: ', 'Время работы: ') + fmt;
            }
            ui.modalCard.appendChild(ah);
        } else if (kind === 'news') {
            var nh = make('div', '');
            var verN = (w.TwitchNG && w.TwitchNG.version) || '2.0.2';
            if (w.TwitchNG && w.TwitchNG.newsHtml) nh.innerHTML = w.TwitchNG.newsHtml();
            else nh.textContent = tr("What's new — Twitch NG " + verN, 'Что нового — Twitch NG ' + verN);
            ui.modalCard.appendChild(nh);
            ui.modalCard.appendChild(make('div', 'ng-modal-close-hint', tr('Press Back or OK to close', 'Нажмите «Назад» или OK, чтобы закрыть')));
        } else if (kind === 'controls') {
            ui.modalCard.appendChild(make('div', 'ng-modal-title', tr('Remote controls', 'Управление с пульта')));
            var cg = make('div', 'ng-controls-grid');
            var rows = [
                { key: 'OK', txt: tr('Open stream / select item', 'Открыть / выбрать') },
                { key: tr('Hold OK', 'Удерж. OK'), txt: tr('Card options drawer', 'Меню действий карточки') },
                { key: tr('Back', 'Назад'), txt: tr('Previous screen / nav menu / exit', 'Назад / меню / выход') },
                { key: '◀ ▶ ▲ ▼', txt: tr('Navigate grids, tabs & drawers', 'Навигация по сеткам и шторкам') },
                { key: 'CH+ / CH−', txt: tr('Next / previous live channel', 'Следующий / предыдущий канал в эфире') },
                { key: tr('▲ (VOD / Clip)', '▲ (VOD / Клип)'), txt: tr('Focus timeline scrubber', 'Перейти на полосу перемотки') },
                { key: tr('Red', 'Красная'), dot: 'ng-ctrl-dot-red', txt: tr('Toggle chat (Player) / options', 'Показать / скрыть чат в плеере') },
                { key: tr('Green', 'Зелёная'), dot: 'ng-ctrl-dot-green', txt: tr('Live VOD rewind / Speed (VOD & Clip)', 'VOD эфира / Скорость (VOD и клип)') },
                { key: tr('Yellow', 'Жёлтая'), dot: 'ng-ctrl-dot-yellow', txt: tr('Video quality drawer', 'Меню качества видео') },
                { key: tr('Blue', 'Синяя'), dot: 'ng-ctrl-dot-blue', txt: tr('Toggle playback stats', 'Статистика потока') }
            ];
            var ci;
            for (ci = 0; ci < rows.length; ci++) {
                var rr = make('div', 'ng-ctrl-row');
                var rk = make('div', 'ng-ctrl-key', '');
                if (rows[ci].dot) rk.appendChild(make('span', 'ng-ctrl-dot ' + rows[ci].dot));
                rk.appendChild(doc.createTextNode(rows[ci].key));
                rr.appendChild(rk);
                rr.appendChild(make('div', '', rows[ci].txt));
                cg.appendChild(rr);
            }
            ui.modalCard.appendChild(cg);
            ui.modalCard.appendChild(make('div', 'ng-modal-close-hint', tr('Press Back or OK to close', 'Нажмите «Назад» или OK, чтобы закрыть')));
        }

        setClass(ui.modalWrap, 'ng-open', true);
        focusZone = 'modal';
        applyFocus();
    }

    function closeModal() {
        modalKind = '';
        setClass(ui.modalWrap, 'ng-open', false);
        if (navOpen) { focusZone = 'nav'; applyFocus(); }
        else restoreContentFocus();
    }

    function renderSettingsView() {
        var cats = S.getCategories();
        if (setCatIndex >= cats.length) setCatIndex = 0;
        var activeCat = cats[setCatIndex];
        var wrap = make('div', 'ng-settings');
        var catCol = make('div', 'ng-set-cats');
        activeFocusNodes.setCats = [];
        var i, cItem, catEl;
        for (i = 0; i < cats.length; i++) {
            cItem = cats[i];
            catEl = make('div', 'ng-set-cat' + (i === setCatIndex ? ' ng-active' : ''));
            catEl.appendChild(make('span', 'ng-set-cat-ico ' + cItem.ico));
            catEl.appendChild(doc.createTextNode(isRu() ? cItem.ru : cItem.en));
            (function (idx) {
                catEl.onmouseenter = function () {
                    if (modalKind || drawerOpen || navOpen) return;
                    setCatIndex = idx; focusZone = 'set-cats'; applyFocus();
                };
                catEl.onclick = function () { setCatIndex = idx; setRowIndex = 0; focusZone = 'set-rows'; render(); };
            })(i);
            catCol.appendChild(catEl);
            activeFocusNodes.setCats.push(catEl);
        }

        var rowCol = make('div', 'ng-set-rows');
        ui.setRowCol = rowCol;
        renderSettingsRowsOnly();

        wrap.appendChild(catCol);
        wrap.appendChild(rowCol);
        ui.body.appendChild(wrap);
    }

    function renderSettingsRowsOnly() {
        var cats = S.getCategories();
        if (setCatIndex >= cats.length) setCatIndex = 0;
        var activeCat = cats[setCatIndex];
        var i;
        for (i = 0; i < activeFocusNodes.setCats.length; i++) {
            setClass(activeFocusNodes.setCats[i], 'ng-active', i === setCatIndex);
        }
        var rowCol = ui.setRowCol;
        if (!rowCol) return;
        rowCol.innerHTML = '';
        activeFocusNodes.setRows = [];
        var frag = doc.createDocumentFragment ? doc.createDocumentFragment() : rowCol;
        var rItem, rowEl, txt, st;
        for (i = 0; i < activeCat.items.length; i++) {
            rItem = activeCat.items[i];
            st = S.readItemState(rItem);
            rowEl = make('div', 'ng-set-row');
            txt = make('div', 'ng-set-row-text');
            txt.appendChild(make('div', 'ng-set-row-title', isRu() ? rItem.ru : rItem.en));
            txt.appendChild(make('div', 'ng-set-row-desc', isRu() ? rItem.descRu : rItem.descEn));
            rowEl.appendChild(txt);
            if (st.isToggle) {
                var sw = make('div', 'ng-switch' + (st.boolVal ? ' ng-on' : ''));
                sw.appendChild(make('div', 'ng-switch-knob'));
                rowEl.appendChild(sw);
            } else {
                rowEl.appendChild(make('div', 'ng-set-val-pill', st.label));
            }
            (function (item, idx) {
                rowEl.onmouseenter = function () {
                    if (modalKind || drawerOpen || navOpen) return;
                    setRowIndex = idx; focusZone = 'set-rows'; applyFocus();
                };
                rowEl.onclick = function () {
                    setRowIndex = idx;
                    focusZone = 'set-rows';
                    S.activateItem(item, openSettingsPicker, renderSettingsRowsOnly, function (cfg) { openModal('confirm', cfg); });
                };
            })(rItem, i);
            frag.appendChild(rowEl);
            activeFocusNodes.setRows.push(rowEl);
        }
        if (frag !== rowCol) rowCol.appendChild(frag);
        if (setRowIndex >= activeCat.items.length) setRowIndex = 0;
    }

    function openSettingsPicker(cfg) {
        var rows = [], i;
        for (i = 0; i < cfg.values.length; i++) {
            (function (idx, val) {
                rows.push({
                    label: String(val),
                    active: idx === cfg.activeIndex,
                    action: function () {
                        closeDrawer();
                        cfg.onSelect(idx);
                    }
                });
            })(i, cfg.values[i]);
        }
        openDrawer(cfg.title, cfg.sub, rows);
    }

    function renderUserView() {
        var c = core();
        var users = mockData && mockData.users ? mockData.users : (c && c.getUsers ? c.getUsers() : []);
        var wrap = make('div', 'ng-auth-grid');
        gridCols = 1;
        activeFocusNodes.grid = [];
        currentItems = [];

        // Left: Saved accounts
        var leftCard = make('div', 'ng-panel-card');
        leftCard.appendChild(make('div', 'ng-panel-title', tr('Accounts', 'Аккаунты')));
        if (!users.length) {
            leftCard.appendChild(make('div', 'ng-panel-sub', tr('No saved accounts yet. Sign in with Twitch to unlock Followed Channels, Watch History, and Chat.', 'Сохранённых аккаунтов пока нет. Войдите в Twitch, чтобы открыть Подписки, Историю и Чат.')));
        } else {
            var i, u, row, l;
            for (i = 0; i < users.length; i++) {
                u = users[i];
                row = make('div', 'ng-user-row');
                l = make('div', 'ng-drawer-row-left');
                l.appendChild(B.renderAvatar(doc, u.logo, u.displayName, 'ng-card-avatar'));
                l.appendChild(make('div', '', u.displayName + (i === 0 ? '  ·  ' + tr('Active', 'Активный') : '')));
                row.appendChild(l);
                (function (idx) {
                    var fn = function () { if (c && c.switchUser) c.switchUser(idx); render(); };
                    row.onclick = fn;
                    activeFocusNodes.grid.push(row);
                    currentItems.push({ _action: fn });
                })(i);
                leftCard.appendChild(row);
            }
        }

        // Right: Device code sign-in
        var rightCard = make('div', 'ng-panel-card');
        rightCard.appendChild(make('div', 'ng-panel-title', tr('Sign in with Twitch', 'Вход через Twitch')));
        var st = (mockData && mockData.auth) || authState || (c && c.getAuthState ? c.getAuthState() : null);
        if (st && st.code) {
            rightCard.appendChild(make('div', 'ng-panel-sub', tr('Open twitch.tv/activate on your phone or PC and enter this code:', 'Откройте twitch.tv/activate на телефоне или ПК и введите код:')));
            rightCard.appendChild(make('div', 'ng-device-code', st.code));
        } else {
            rightCard.appendChild(make('div', 'ng-panel-sub', tr('Press the button below to generate a one-time activation code.', 'Нажмите кнопку ниже, чтобы получить одноразовый код входа.')));
        }
        var btnFn = function () {
            if (c && c.startDeviceAuth) c.startDeviceAuth();
        };
        var btn = make('button', 'ng-btn ng-btn-primary', st && st.code ? tr('Generate new code', 'Новый код') : tr('Get activation code', 'Получить код входа'));
        btn.type = 'button';
        btn.onclick = btnFn;
        rightCard.appendChild(btn);
        activeFocusNodes.grid.push(btn);
        currentItems.push({ _action: btnFn });

        wrap.appendChild(leftCard);
        wrap.appendChild(rightCard);
        ui.body.appendChild(wrap);
    }

    function render() {
        if (!buildShellDom()) return;
        buildNav();

        ui.headerPills.innerHTML = '';
        ui.hubSlot.innerHTML = '';
        ui.searchSlot.innerHTML = '';
        ui.tabs.innerHTML = '';
        ui.tabsRight.innerHTML = '';
        if (hydrateTimer) { clearTimeout(hydrateTimer); hydrateTimer = null; }
        if (ui.body && ui.body.querySelectorAll) {
            var oldImgs = ui.body.querySelectorAll('img');
            var oi;
            for (oi = 0; oi < oldImgs.length; oi++) {
                try {
                    if (!oldImgs[oi].complete && oldImgs[oi].src) oldImgs[oi].src = '';
                } catch (eImg) {}
            }
        }
        ui.body.innerHTML = '';
        cachedRowStep = 0;
        cachedGridRow = -1;
        lastFocusedEl = null;
        ui.subtitle.textContent = '';
        ui.updated.textContent = '';
        setClass(ui.body, 'ng-body-grid', false);
        activeFocusNodes.header = [];
        activeFocusNodes.recent = [];
        activeFocusNodes.hub = [];
        activeFocusNodes.tabs = [];
        activeFocusNodes.grid = [];
        currentItems = [];

        var c = core();
        var showTabsRow = false;

        if (route === 'home') {
            ui.title.textContent = homeFeatured ? tr('Featured', 'Рекомендуемые') : tr('Live', 'В эфире');
            var pLive = makePill(tr('Live', 'В эфире'), { active: !homeFeatured, onClick: function () { homeFeatured = false; go('home'); } });
            var pFeat = makePill(tr('Featured', 'Рекомендуемые'), { active: homeFeatured, onClick: function () { homeFeatured = true; go('home'); } });
            var pRef = makePill(tr('Refresh', 'Обновить'), { ico: 'ng-ico-refresh', onClick: function () { if (c && c.loadScreen) c.loadScreen(getScreenKeyForRoute(), true); } });
            ui.headerPills.appendChild(pLive);
            ui.headerPills.appendChild(pFeat);
            ui.headerPills.appendChild(pRef);
            activeFocusNodes.header = [pLive, pFeat, pRef];
        } else if (route === 'followed') {
            ui.title.textContent = tr('Followed Live', 'Подписки в эфире');
        } else if (route === 'channels') {
            ui.title.textContent = tr('Followed Channels', 'Отслеживаемые каналы');
        } else if (route === 'games') {
            ui.title.textContent = gamesFollowed ? tr('Followed Categories', 'Отслеживаемые категории') : tr('Categories', 'Категории');
            var pgAll = makePill(tr('All', 'Все'), { active: !gamesFollowed, onClick: function () { gamesFollowed = false; go('games'); } });
            var pgFol = makePill(tr('Followed', 'Подписки'), { active: gamesFollowed, onClick: function () { gamesFollowed = true; go('games'); } });
            ui.headerPills.appendChild(pgAll);
            ui.headerPills.appendChild(pgFol);
            activeFocusNodes.header = [pgAll, pgFol];
        } else if (route === 'videos') {
            ui.title.textContent = tr('Videos', 'Видео');
            showTabsRow = true;
            var pvArch = makePill(tr('Past Broadcasts', 'Прошедшие трансляции'), { active: !vodHighlights, onClick: function () { vodHighlights = false; if (c && c.setHighlight) c.setHighlight(getScreenKeyForRoute(), false); render(); } });
            var pvHigh = makePill(tr('Highlights', 'Лучшие моменты'), { active: vodHighlights, onClick: function () { vodHighlights = true; if (c && c.setHighlight) c.setHighlight(getScreenKeyForRoute(), true); render(); } });
            ui.tabs.appendChild(pvArch); ui.tabs.appendChild(pvHigh);
            activeFocusNodes.tabs = [pvArch, pvHigh];
        } else if (route === 'clips') {
            ui.title.textContent = tr('Clips', 'Клипы');
            showTabsRow = true;
            var pNames = isRu() ? ['24 часа', '7 дней', '30 дней', 'Всё время'] : ['24h', '7d', '30d', 'All time'];
            var pi;
            for (pi = 0; pi < pNames.length; pi++) {
                (function (pos, label) {
                    var pp = makePill(label, { active: periodPos === pos, onClick: function () { periodPos = pos; if (c && c.setPeriod) c.setPeriod(getScreenKeyForRoute(), pos); render(); } });
                    ui.tabs.appendChild(pp);
                    activeFocusNodes.tabs.push(pp);
                })(pi + 1, pNames[pi]);
            }
        } else if (route === 'history') {
            ui.title.textContent = tr('Watch History', 'История просмотров');
            showTabsRow = true;
            var hTabs = [['live', tr('Live', 'Эфиры')], ['vod', tr('Videos', 'Видео')], ['clip', tr('Clips', 'Клипы')]];
            var hi;
            for (hi = 0; hi < hTabs.length; hi++) {
                (function (k, lbl) {
                    var ht = makePill(lbl, { active: subTab === k, onClick: function () { subTab = k; gridIndex = 0; render(); } });
                    ui.tabs.appendChild(ht);
                    activeFocusNodes.tabs.push(ht);
                })(hTabs[hi][0], hTabs[hi][1]);
            }
            var clrBtn = makePill(tr('Clear', 'Очистить'), { ico: 'ng-ico-trash', onClick: function () { if (c && c.clearHistory) c.clearHistory(subTab); render(); } });
            ui.tabsRight.appendChild(clrBtn);
            activeFocusNodes.tabs.push(clrBtn);
        } else if (route === 'channel') {
            var ch = (mockData && mockData.channelInfo) || (c && c.getChannelInfo ? c.getChannelInfo() : null) || channelCtx || {};
            ui.title.textContent = tr('Channel', 'Канал');
            var hero = make('div', 'ng-hub-hero');
            if (ch.banner && ch.banner.indexOf('http') === 0) {
                var bi = doc.createElement('img'); bi.className = 'ng-hub-banner'; bi.src = ch.banner; bi.alt = '';
                hero.appendChild(bi);
            }
            var hl = make('div', 'ng-hub-left');
            hl.appendChild(B.renderAvatar(doc, ch.logo || '', ch.displayName || ch.login || 'CH', 'ng-hub-avatar'));
            var hm = make('div', 'ng-hub-meta');
            var hnr = make('div', 'ng-hub-name-row');
            hnr.appendChild(make('div', 'ng-hub-name', ch.displayName || ch.login || 'Channel'));
            if (ch.partner) hnr.appendChild(make('span', 'ng-verified-dot ng-ico-check'));
            if (ch.live) hnr.appendChild(make('span', 'ng-ch-status ng-ch-status-live', 'LIVE'));
            hm.appendChild(hnr);
            var hSub = [];
            if (ch.followers) hSub.push(B.compactNum(ch.followers) + ' ' + tr('followers', 'подписчиков'));
            if (ch.live && ch.live.game_name) hSub.push(ch.live.game_name);
            if (hSub.length) hm.appendChild(make('div', 'ng-hub-sub', hSub.join(' · ')));
            if (ch.bio) hm.appendChild(make('div', 'ng-hub-bio', ch.bio));
            hl.appendChild(hm);
            var ha = make('div', 'ng-hub-actions');
            if (ch.live) {
                var wl = make('button', 'ng-btn ng-btn-primary', '');
                wl.appendChild(make('span', 'ng-btn-ico ng-ico-play'));
                wl.appendChild(doc.createTextNode(tr('Watch Live', 'Смотреть эфир')));
                wl.onclick = function () { if (c && c.playLive && ch.live.raw) c.playLive(ch.live.raw, 'Channel'); };
                ha.appendChild(wl);
                activeFocusNodes.hub.push(wl);
                if (ch.live.raw && c && c.openLiveVodForStream) {
                    var rv = make('button', 'ng-btn', '');
                    rv.appendChild(make('span', 'ng-btn-ico ng-ico-rewind'));
                    rv.appendChild(doc.createTextNode(tr('Rewind VOD', 'VOD эфира')));
                    rv.onclick = function () {
                        showToast(tr('Opening live VOD...', 'Открываем VOD эфира...'));
                        c.openLiveVodForStream(ch.live.raw, function (ok, res) {
                            if (!ok) showToast(res === 'no_vod' ? tr('This stream has no active VOD archive', 'У этого эфира нет записи (архив отключён)') : tr('Could not open live VOD', 'Не удалось открыть VOD эфира'));
                        });
                    };
                    ha.appendChild(rv);
                    activeFocusNodes.hub.push(rv);
                }
            }
            var fl = make('button', 'ng-btn', '');
            fl.appendChild(make('span', 'ng-btn-ico ng-ico-heart'));
            fl.appendChild(doc.createTextNode(ch.isFollowing ? tr('Following', 'Вы подписаны') : tr('Follow', 'Подписаться')));
            fl.onclick = function () { if (c && c.toggleChannelFollow) c.toggleChannelFollow(); render(); };
            ha.appendChild(fl);
            activeFocusNodes.hub.push(fl);
            hero.appendChild(hl); hero.appendChild(ha);
            ui.hubSlot.appendChild(hero);

            showTabsRow = true;
            var cTabs = [['vod', tr('Videos', 'Видео')], ['clip', tr('Clips', 'Клипы')]];
            for (var ci = 0; ci < cTabs.length; ci++) {
                (function (k, lbl) {
                    var tp = makePill(lbl, { active: subTab === k, onClick: function () { subTab = k; gridIndex = 0; if (c && c.loadScreen) c.loadScreen(getScreenKeyForRoute(), false); render(); } });
                    ui.tabs.appendChild(tp);
                    activeFocusNodes.tabs.push(tp);
                })(cTabs[ci][0], cTabs[ci][1]);
            }
            var chSt = (!mockData && c && c.getScreen) ? c.getScreen(getScreenKeyForRoute()) : null;
            if (subTab === 'vod') {
                var chHigh = !!(chSt && chSt.highlight);
                var cpvArch = makePill(tr('Past Broadcasts', 'Прошедшие трансляции'), { active: !chHigh, onClick: function () { if (c && c.setHighlight) c.setHighlight(getScreenKeyForRoute(), false); render(); } });
                var cpvHigh = makePill(tr('Highlights', 'Лучшие моменты'), { active: chHigh, onClick: function () { if (c && c.setHighlight) c.setHighlight(getScreenKeyForRoute(), true); render(); } });
                ui.tabsRight.appendChild(cpvArch); ui.tabsRight.appendChild(cpvHigh);
                activeFocusNodes.tabs.push(cpvArch); activeFocusNodes.tabs.push(cpvHigh);
            } else if (subTab === 'clip') {
                var cpNames = isRu() ? ['24 часа', '7 дней', '30 дней', 'Всё время'] : ['24h', '7d', '30d', 'All time'];
                var cCurP = (chSt && chSt.periodPos) || periodPos;
                for (var cpi = 0; cpi < cpNames.length; cpi++) {
                    (function (pos, label) {
                        var cpp = makePill(label, { active: cCurP === pos, onClick: function () { periodPos = pos; if (c && c.setPeriod) c.setPeriod(getScreenKeyForRoute(), pos); render(); } });
                        ui.tabsRight.appendChild(cpp);
                        activeFocusNodes.tabs.push(cpp);
                    })(cpi + 1, cpNames[cpi]);
                }
            }
        } else if (route === 'category') {
            var gm = (mockData && mockData.gameInfo) || gameCtx || {};
            ui.title.textContent = tr('Category', 'Категория');
            var gh = make('div', 'ng-hub-hero');
            var gl = make('div', 'ng-hub-left');
            if (gm.thumb) {
                var gp = doc.createElement('img'); gp.className = 'ng-hub-poster'; gp.src = gm.thumb; gp.alt = '';
                gl.appendChild(gp);
            }
            var gmeta = make('div', 'ng-hub-meta');
            gmeta.appendChild(make('div', 'ng-hub-name', gm.name || 'Category'));
            var gs = [];
            if (gm.viewers) gs.push(gm.viewers + ' ' + tr('viewers', 'зрителей'));
            if (gm.channels) gs.push(gm.channels);
            if (gs.length) gmeta.appendChild(make('div', 'ng-hub-sub', gs.join(' · ')));
            gl.appendChild(gmeta);
            var ga = make('div', 'ng-hub-actions');
            var gFol = c && c.getGameFollow ? !!c.getGameFollow() : false;
            var gfb = make('button', 'ng-btn', '');
            gfb.appendChild(make('span', 'ng-btn-ico ng-ico-heart'));
            gfb.appendChild(doc.createTextNode(gFol ? tr('Following', 'В избранном') : tr('Follow', 'Подписаться')));
            gfb.onclick = function () { if (c && c.toggleGameFollow) c.toggleGameFollow(); render(); };
            ga.appendChild(gfb);
            activeFocusNodes.hub.push(gfb);
            gh.appendChild(gl); gh.appendChild(ga);
            ui.hubSlot.appendChild(gh);

            showTabsRow = true;
            var gTabs = [['live', tr('Live', 'Эфиры')], ['vod', tr('Videos', 'Видео')], ['clip', tr('Clips', 'Клипы')]];
            for (var gi = 0; gi < gTabs.length; gi++) {
                (function (k, lbl) {
                    var tp = makePill(lbl, { active: subTab === k, onClick: function () { subTab = k; gridIndex = 0; if (c && c.loadScreen) c.loadScreen(getScreenKeyForRoute(), false); render(); } });
                    ui.tabs.appendChild(tp);
                    activeFocusNodes.tabs.push(tp);
                })(gTabs[gi][0], gTabs[gi][1]);
            }
            var gmSt = (!mockData && c && c.getScreen) ? c.getScreen(getScreenKeyForRoute()) : null;
            if (subTab === 'vod') {
                var gmHigh = !!(gmSt && gmSt.highlight);
                var gpvArch = makePill(tr('Past Broadcasts', 'Прошедшие трансляции'), { active: !gmHigh, onClick: function () { if (c && c.setHighlight) c.setHighlight(getScreenKeyForRoute(), false); render(); } });
                var gpvHigh = makePill(tr('Highlights', 'Лучшие моменты'), { active: gmHigh, onClick: function () { if (c && c.setHighlight) c.setHighlight(getScreenKeyForRoute(), true); render(); } });
                ui.tabsRight.appendChild(gpvArch); ui.tabsRight.appendChild(gpvHigh);
                activeFocusNodes.tabs.push(gpvArch); activeFocusNodes.tabs.push(gpvHigh);
            } else if (subTab === 'clip') {
                var gpNames = isRu() ? ['24 часа', '7 дней', '30 дней', 'Всё время'] : ['24h', '7d', '30d', 'All time'];
                var gCurP = (gmSt && gmSt.periodPos) || periodPos;
                for (var gpi = 0; gpi < gpNames.length; gpi++) {
                    (function (pos, label) {
                        var gpp = makePill(label, { active: gCurP === pos, onClick: function () { periodPos = pos; if (c && c.setPeriod) c.setPeriod(getScreenKeyForRoute(), pos); render(); } });
                        ui.tabsRight.appendChild(gpp);
                        activeFocusNodes.tabs.push(gpp);
                    })(gpi + 1, gpNames[gpi]);
                }
            }
        } else if (route === 'search') {
            ui.title.textContent = tr('Search', 'Поиск');
            var sb = make('div', 'ng-search-bar');
            var sbox = make('div', 'ng-search-box');
            sbox.appendChild(make('span', 'ng-pill-ico ng-ico-search'));
            var inp = doc.createElement('input');
            inp.type = 'text';
            inp.className = 'ng-search-input';
            inp.placeholder = tr('Channels, live streams, categories, videos…', 'Каналы, стримы, категории, видео…');
            inp.value = searchQuery;
            inp.oninput = function () { searchQuery = inp.value; };
            inp.onkeydown = function (ev) {
                var code = ev.keyCode || ev.which;
                if (code === 13) {
                    ev.preventDefault();
                    searchQuery = inp.value.trim();
                    if (searchQuery) {
                        saveRecent(searchQuery);
                        if (c && c.setSearchQuery) c.setSearchQuery(searchQuery);
                        if (c && c.loadScreen) c.loadScreen(getScreenKeyForRoute(), true);
                        inp.blur();
                        focusZone = 'grid';
                        render();
                    }
                }
            };
            sbox.appendChild(inp);
            var goBtn = make('button', 'ng-btn ng-btn-primary', tr('Find', 'Найти'));
            goBtn.type = 'button';
            goBtn.onclick = function () {
                searchQuery = inp.value.trim();
                if (searchQuery) {
                    saveRecent(searchQuery);
                    if (c && c.setSearchQuery) c.setSearchQuery(searchQuery);
                    if (c && c.loadScreen) c.loadScreen(getScreenKeyForRoute(), true);
                    focusZone = 'grid';
                    render();
                }
            };
            sb.appendChild(sbox); sb.appendChild(goBtn);
            ui.searchSlot.appendChild(sb);
            activeFocusNodes.header = [sbox, goBtn];

            if (recentSearches.length) {
                var rr = make('div', 'ng-recent-row');
                rr.appendChild(make('span', 'ng-recent-lbl', tr('Recent:', 'Недавние:')));
                for (var ri = 0; ri < recentSearches.length; ri++) {
                    (function (q, rIdx) {
                        var rc = makePill(q, { onClick: function () { searchQuery = q; if (c && c.setSearchQuery) c.setSearchQuery(q); if (c && c.loadScreen) c.loadScreen(getScreenKeyForRoute(), true); focusZone = 'grid'; render(); } });
                        rc.onmouseenter = function () {
                            if (modalKind || drawerOpen || navOpen) return;
                            recentIndex = rIdx; focusZone = 'recent'; applyFocus();
                        };
                        rr.appendChild(rc);
                        activeFocusNodes.recent.push(rc);
                    })(recentSearches[ri], ri);
                }
                ui.searchSlot.appendChild(rr);
            }

            showTabsRow = true;
            var sTabs = [['channels', tr('Channels', 'Каналы')], ['live', tr('Live', 'Эфиры')], ['games', tr('Categories', 'Категории')], ['videos', tr('Videos', 'Видео')]];
            for (var si = 0; si < sTabs.length; si++) {
                (function (k, lbl) {
                    var tp = makePill(lbl, { active: searchTab === k, onClick: function () {
                        searchTab = k; gridIndex = 0;
                        if (searchQuery && c && c.setSearchQuery) { c.setSearchQuery(searchQuery); c.loadScreen(getScreenKeyForRoute(), true); }
                        render();
                    } });
                    ui.tabs.appendChild(tp);
                    activeFocusNodes.tabs.push(tp);
                })(sTabs[si][0], sTabs[si][1]);
            }
        } else if (route === 'settings') {
            ui.title.textContent = tr('Settings', 'Настройки');
            ui.tabsRow.style.display = 'none';
            renderSettingsView();
            applyFocus();
            return;
        } else if (route === 'user') {
            ui.title.textContent = tr('Account & Sign in', 'Аккаунт и вход');
            ui.tabsRow.style.display = 'none';
            renderUserView();
            applyFocus();
            return;
        }

        ui.tabsRow.style.display = showTabsRow ? 'flex' : 'none';

        // Data source (mock override or live TwitchNGCore)
        var items = [];
        var loading = false;
        var st = null;
        if (mockData && mockData.routes && mockData.routes[route]) {
            var mr = mockData.routes[route];
            if (route === 'history' && mr[subTab]) items = mr[subTab];
            else if ((route === 'channel' || route === 'category') && mr[subTab]) items = mr[subTab];
            else if (route === 'search' && mr[searchTab]) items = mr[searchTab];
            else if (mr.length !== undefined) items = mr;
        } else if (route === 'history') {
            var histRaw = c && c.getHistory ? c.getHistory(subTab) : [];
            for (var hk = 0; hk < histRaw.length; hk++) items.push(B.normalizeHistory(subTab, histRaw[hk]));
        } else {
            st = c && c.getScreen ? c.getScreen(getScreenKeyForRoute()) : null;
            if (st) {
                ui.updated.textContent = st.lastRefresh ? B.formatAgo(st.lastRefresh) : '';
                items = B.normalizeItems(st.screenType, st.items);
                if (route === 'channels') items = B.sortChannelsLiveFirst(items);
                loading = !!(st.loading && !items.length);
            }
        }

        gridCols = (route === 'games' || (route === 'search' && searchTab === 'games')) ? 5
            : (route === 'channels' || (route === 'search' && searchTab === 'channels')) ? 4 : 3;

        if (loading) {
            ui.body.appendChild(B.renderSkeletonGrid(doc, gridCols, gridCols * 2));
            applyFocus();
            return;
        }

        if (!items.length) {
            var isSearchEmpty = route === 'search' && !searchQuery;
            var isAuthUser = !!(mockData && mockData.users && mockData.users.length) || !!(c && c.isLoggedIn && c.isLoggedIn());
            var needsAuth = (route === 'channels' || route === 'followed') && !isAuthUser;
            var emptyTitle = isSearchEmpty
                ? tr('Start typing to search Twitch', 'Введите запрос для поиска')
                : (route === 'history' ? tr('Your watch history is empty', 'История просмотров пуста')
                    : (route === 'followed' && isAuthUser ? tr('No followed channels live', 'Никто из подписок сейчас не в эфире')
                        : (route === 'channels' && isAuthUser ? tr('No followed channels yet', 'Нет отслеживаемых каналов') : tr('Nothing here yet', 'Здесь пока пусто'))));
            var emptySub = isSearchEmpty
                ? tr('Press OK on the search bar above to find channels, categories, or streams.', 'Нажмите OK на строке поиска выше, чтобы найти канал, категорию или стрим.')
                : (needsAuth
                    ? tr('Sign in to see your followed channels and live streams.', 'Войдите в аккаунт, чтобы видеть ваши подписки и каналы.')
                    : tr('Try refreshing or switching filters.', 'Попробуйте обновить список или сменить фильтр.'));
            var emptyBtn = isSearchEmpty
                ? null
                : (needsAuth ? tr('Sign in', 'Войти') : tr('Refresh', 'Обновить'));
            var emptyFn = isSearchEmpty
                ? null
                : function () {
                    if (needsAuth) go('user');
                    else if (c && c.loadScreen) c.loadScreen(getScreenKeyForRoute(), true);
                };
            ui.body.appendChild(renderEmpty(
                route === 'search' ? 'ng-ico-search' : (route === 'history' ? 'ng-ico-history' : 'ng-ico-radio'),
                emptyTitle, emptySub, emptyBtn, emptyFn
            ));
            applyFocus();
            return;
        }

        ui.subtitle.textContent = String(items.length);
        var track = make('div', 'ng-grid-track ng-grid-' + gridCols);
        ui.gridTrack = track;
        currentItems = items;
        var k, node, eager;
        for (k = 0; k < items.length; k++) {
            eager = (k < gridCols * 2);
            if (items[k].kind === 'game') node = B.renderGameCard(doc, items[k], eager);
            else if (items[k].kind === 'channel') node = B.renderChannelCard(doc, items[k]);
            else node = B.renderStreamCard(doc, items[k], eager);
            (function (idx, item) {
                node.onmouseenter = function () {
                    if (modalKind || drawerOpen || navOpen) return;
                    gridIndex = idx; focusZone = 'grid'; applyFocus();
                };
                node.onclick = function () { gridIndex = idx; focusZone = 'grid'; playOrOpenItem(item); };
            })(k, items[k]);
            track.appendChild(node);
            activeFocusNodes.grid.push(node);
        }
        setClass(ui.body, 'ng-body-grid', true);
        ui.body.appendChild(track);
        if (gridIndex >= activeFocusNodes.grid.length) gridIndex = Math.max(0, activeFocusNodes.grid.length - 1);
        applyFocus();
        hydrateTimer = setTimeout(function () {
            hydrateTimer = null;
            hydrateVisibleImages(Math.floor(gridIndex / gridCols));
        }, 350);
    }

    function hydrateVisibleImages(centerRow) {
        if (!activeFocusNodes.grid.length || !gridCols) return;
        var startRow = Math.max(0, centerRow - 1);
        var endRow = centerRow + 2;
        var i0 = startRow * gridCols;
        var i1 = Math.min(activeFocusNodes.grid.length, (endRow + 1) * gridCols);
        var i, card, imgs, j, ds;
        for (i = i0; i < i1; i++) {
            card = activeFocusNodes.grid[i];
            if (!card || !card.querySelectorAll) continue;
            imgs = card.querySelectorAll('img[data-ng-src]');
            for (j = 0; j < imgs.length; j++) {
                ds = imgs[j].getAttribute('data-ng-src');
                if (ds) {
                    imgs[j].src = ds;
                    imgs[j].removeAttribute('data-ng-src');
                }
            }
        }
    }

    function clearFocusClasses(arr) {
        var i;
        for (i = 0; i < arr.length; i++) setClass(arr[i], 'ng-focused', false);
    }

    function deferScrollIntoView(el) {
        if (!el || !el.scrollIntoView) return;
        var run = function () {
            try { el.scrollIntoView({ block: 'nearest' }); } catch (e) {}
        };
        if (w.requestAnimationFrame) w.requestAnimationFrame(run);
        else run();
    }

    function scrollGridToFocused() {
        if (!ui.gridTrack || !activeFocusNodes.grid.length || route === 'settings' || route === 'user') return;
        var row = Math.floor(gridIndex / gridCols);
        if (row === cachedGridRow && cachedRowStep > 0) return;
        if (!cachedRowStep) {
            var card = activeFocusNodes.grid[0];
            var h = card && card.offsetHeight ? card.offsetHeight : (card && card.getBoundingClientRect ? card.getBoundingClientRect().height : 0);
            if (!h) return;
            var gap = Math.round(w.innerHeight * (gridCols === 5 ? 0.020 : 0.026));
            cachedRowStep = h + gap;
        }
        var viewH = ui.body && ui.body.clientHeight ? ui.body.clientHeight : Math.round(w.innerHeight * 0.72);
        var contentH = ui.gridTrack.scrollHeight || (Math.ceil(activeFocusNodes.grid.length / gridCols) * cachedRowStep);
        var maxScroll = Math.max(0, contentH - viewH);
        var cardTop = row * cachedRowStep;
        var cardBot = cardTop + cachedRowStep;
        var curY = cachedGridRow >= 0 ? cachedGridRow * cachedRowStep : 0;
        var y = row <= 0 ? 0 : Math.min(maxScroll, cardTop);
        if (row > 0 && cardBot <= viewH && curY === 0) y = 0;
        cachedGridRow = row;
        ui.gridTrack.style.transform = 'translate3d(0, ' + (-Math.max(0, y)) + 'px, 0)';
        hydrateVisibleImages(row);
    }

    function applyFocus() {
        if (lastFocusedEl) {
            setClass(lastFocusedEl, 'ng-focused', false);
            lastFocusedEl = null;
        }

        var nextEl = null;
        if (focusZone === 'nav' && activeFocusNodes.nav[navIndex]) {
            nextEl = activeFocusNodes.nav[navIndex];
            deferScrollIntoView(nextEl);
        } else if (focusZone === 'header' && activeFocusNodes.header[headerIndex]) {
            lastContentZone = 'header';
            nextEl = activeFocusNodes.header[headerIndex];
        } else if (focusZone === 'recent' && activeFocusNodes.recent[recentIndex]) {
            lastContentZone = 'recent';
            nextEl = activeFocusNodes.recent[recentIndex];
        } else if (focusZone === 'hub' && activeFocusNodes.hub[hubIndex]) {
            lastContentZone = 'hub';
            nextEl = activeFocusNodes.hub[hubIndex];
        } else if (focusZone === 'tabs' && activeFocusNodes.tabs[tabIndex]) {
            lastContentZone = 'tabs';
            nextEl = activeFocusNodes.tabs[tabIndex];
        } else if (focusZone === 'grid' && activeFocusNodes.grid[gridIndex]) {
            lastContentZone = 'grid';
            nextEl = activeFocusNodes.grid[gridIndex];
            scrollGridToFocused();
        } else if (focusZone === 'set-cats' && activeFocusNodes.setCats[setCatIndex]) {
            lastContentZone = 'set-cats';
            nextEl = activeFocusNodes.setCats[setCatIndex];
        } else if (focusZone === 'set-rows' && activeFocusNodes.setRows[setRowIndex]) {
            lastContentZone = 'set-rows';
            nextEl = activeFocusNodes.setRows[setRowIndex];
            if (setRowIndex >= 0) deferScrollIntoView(nextEl);
        } else if (focusZone === 'drawer' && activeFocusNodes.drawer[drawerIndex]) {
            nextEl = activeFocusNodes.drawer[drawerIndex];
            if (drawerIndex >= 0) deferScrollIntoView(nextEl);
        } else if (focusZone === 'modal' && activeFocusNodes.modal[modalIndex]) {
            nextEl = activeFocusNodes.modal[modalIndex];
        }

        if (nextEl) {
            setClass(nextEl, 'ng-focused', true);
            lastFocusedEl = nextEl;
        }
    }

    function moveUpFromGrid() {
        if (activeFocusNodes.tabs.length) { focusZone = 'tabs'; return; }
        if (activeFocusNodes.recent.length) { focusZone = 'recent'; return; }
        if (activeFocusNodes.hub.length) { focusZone = 'hub'; return; }
        if (activeFocusNodes.header.length) { focusZone = 'header'; return; }
    }

    function consumeEv(ev) {
        if (w.NgInput && w.NgInput.consume) { w.NgInput.consume(ev); return; }
        if (ev && ev.preventDefault) ev.preventDefault();
        if (ev && ev.stopImmediatePropagation) ev.stopImmediatePropagation();
        else if (ev && ev.stopPropagation) ev.stopPropagation();
    }

    function onSearchInputExit(action) {
        if (action === 'DOWN') {
            focusZone = activeFocusNodes.tabs.length ? 'tabs' : (activeFocusNodes.grid.length ? 'grid' : 'header');
        } else {
            focusZone = 'header';
        }
        applyFocus();
    }

    function onReturnFromPlayer() {
        cancelOkTimer();
        modalKind = '';
        if (ui.modalWrap) setClass(ui.modalWrap, 'ng-open', false);
        drawerOpen = false;
        if (ui.drawerBackdrop) setClass(ui.drawerBackdrop, 'ng-open', false);
        if (ui.drawer) setClass(ui.drawer, 'ng-open', false);
        setNavOpen(false);
        syncActiveClass();
        var c = core();
        if (c && !mockData && route === 'home' && !currentItems.length && c.loadScreen) {
            c.loadScreen(getScreenKeyForRoute(), false);
        }
        restoreContentFocus();
    }

    function handleInput(ev, info, isUp) {
        var action = info && info.action ? info.action : '';
        var isRepeat = !!(info && info.isRepeat);
        if (!action) return;

        consumeEv(ev);

        if (isUp) {
            if (action === 'OK' && okDownTimer) {
                var idx = okPendingIdx;
                var wasLong = okLongFired;
                cancelOkTimer();
                if (!wasLong && focusZone === 'grid' && idx >= 0 && currentItems[idx] && !drawerOpen && !modalKind) {
                    playOrOpenItem(currentItems[idx]);
                }
            }
            return;
        }

        if (action !== 'OK') cancelOkTimer();

        if (modalKind) {
            if (action === 'BACK') { if (!isRepeat) closeModal(); return; }
            if (modalKind === 'exit' || modalKind === 'confirm') {
                if (action === 'LEFT') { modalIndex = (modalIndex - 1 + modalBtns.length) % modalBtns.length; applyFocus(); }
                else if (action === 'RIGHT') { modalIndex = (modalIndex + 1) % modalBtns.length; applyFocus(); }
                else if (action === 'OK' && !isRepeat && modalBtns[modalIndex]) { modalBtns[modalIndex].fn(); }
            } else if (action === 'OK' && !isRepeat) { closeModal(); }
            return;
        }

        if (drawerOpen) {
            if (action === 'BACK') { if (!isRepeat) closeDrawer(); return; }
            if (action === 'UP') { if (drawerItems.length) drawerIndex = (drawerIndex - 1 + drawerItems.length) % drawerItems.length; applyFocus(); }
            else if (action === 'DOWN') { if (drawerItems.length) drawerIndex = (drawerIndex + 1) % drawerItems.length; applyFocus(); }
            else if (action === 'OK' && !isRepeat && drawerItems[drawerIndex] && drawerItems[drawerIndex].action) { drawerItems[drawerIndex].action(); }
            return;
        }

        if ((action === 'MENU' || action === 'RED') && focusZone === 'grid' && currentItems[gridIndex] && !currentItems[gridIndex]._action) {
            openCardContext(currentItems[gridIndex]);
            return;
        }

        if (navOpen || focusZone === 'nav') {
            if (action === 'BACK') {
                if (!isRepeat) { setNavOpen(false); restoreContentFocus(); }
                return;
            }
            if (action === 'UP') { navIndex = Math.max(0, navIndex - 1); applyFocus(); }
            else if (action === 'DOWN') { navIndex = Math.min(navEntries.length - 1, navIndex + 1); applyFocus(); }
            else if (action === 'RIGHT') { setNavOpen(false); restoreContentFocus(); }
            else if (action === 'OK' && !isRepeat && navEntries[navIndex]) { setNavOpen(false); navEntries[navIndex].action(); }
            return;
        }

        if (action === 'BACK') {
            if (isRepeat) return;
            if (focusZone === 'set-rows') { focusZone = 'set-cats'; applyFocus(); return; }
            if (popHistory()) return;
            if (route !== 'home') { go('home'); return; }
            setNavOpen(true);
            focusZone = 'nav';
            applyFocus();
            return;
        }

        if (focusZone === 'set-cats') {
            var cats = S.getCategories();
            if (action === 'UP') { setCatIndex = Math.max(0, setCatIndex - 1); setRowIndex = 0; renderSettingsRowsOnly(); applyFocus(); }
            else if (action === 'DOWN') { setCatIndex = Math.min(cats.length - 1, setCatIndex + 1); setRowIndex = 0; renderSettingsRowsOnly(); applyFocus(); }
            else if (action === 'LEFT') { setNavOpen(true); focusZone = 'nav'; applyFocus(); }
            else if (action === 'RIGHT' || (action === 'OK' && !isRepeat)) { focusZone = 'set-rows'; applyFocus(); }
            return;
        }

        if (focusZone === 'set-rows') {
            var items = S.getCategories()[setCatIndex].items;
            if (action === 'UP') { setRowIndex = Math.max(0, setRowIndex - 1); applyFocus(); }
            else if (action === 'DOWN') { setRowIndex = Math.min(items.length - 1, setRowIndex + 1); applyFocus(); }
            else if (action === 'LEFT') { focusZone = 'set-cats'; applyFocus(); }
            else if (action === 'OK' && !isRepeat) { S.activateItem(items[setRowIndex], openSettingsPicker, function () { renderSettingsRowsOnly(); applyFocus(); }, function (cfg) { openModal('confirm', cfg); }); }
            return;
        }

        if (focusZone === 'header') {
            if (action === 'LEFT') {
                if (headerIndex > 0) headerIndex--;
                else { setNavOpen(true); focusZone = 'nav'; }
                applyFocus();
            } else if (action === 'RIGHT') { headerIndex = Math.min(activeFocusNodes.header.length - 1, headerIndex + 1); applyFocus(); }
            else if (action === 'DOWN') {
                focusZone = activeFocusNodes.recent.length ? 'recent' : (activeFocusNodes.tabs.length ? 'tabs' : (activeFocusNodes.grid.length ? 'grid' : 'header'));
                applyFocus();
            } else if (action === 'OK' && !isRepeat && activeFocusNodes.header[headerIndex]) {
                var hn = activeFocusNodes.header[headerIndex];
                var innerInp = hn.querySelector ? hn.querySelector('input') : null;
                if (innerInp) innerInp.focus();
                else if (hn.onclick) hn.onclick();
            }
            return;
        }

        if (focusZone === 'recent') {
            if (action === 'LEFT') {
                if (recentIndex > 0) recentIndex--;
                else { setNavOpen(true); focusZone = 'nav'; }
                applyFocus();
            } else if (action === 'RIGHT') { recentIndex = Math.min(activeFocusNodes.recent.length - 1, recentIndex + 1); applyFocus(); }
            else if (action === 'UP') { if (activeFocusNodes.header.length) focusZone = 'header'; applyFocus(); }
            else if (action === 'DOWN') {
                focusZone = activeFocusNodes.tabs.length ? 'tabs' : (activeFocusNodes.grid.length ? 'grid' : 'recent');
                applyFocus();
            } else if (action === 'OK' && !isRepeat && activeFocusNodes.recent[recentIndex] && activeFocusNodes.recent[recentIndex].onclick) {
                activeFocusNodes.recent[recentIndex].onclick();
            }
            return;
        }

        if (focusZone === 'hub') {
            if (action === 'LEFT') {
                if (hubIndex > 0) hubIndex--;
                else { setNavOpen(true); focusZone = 'nav'; }
                applyFocus();
            } else if (action === 'RIGHT') { hubIndex = Math.min(activeFocusNodes.hub.length - 1, hubIndex + 1); applyFocus(); }
            else if (action === 'DOWN') { focusZone = activeFocusNodes.tabs.length ? 'tabs' : (activeFocusNodes.grid.length ? 'grid' : 'hub'); applyFocus(); }
            else if (action === 'OK' && !isRepeat && activeFocusNodes.hub[hubIndex] && activeFocusNodes.hub[hubIndex].onclick) activeFocusNodes.hub[hubIndex].onclick();
            return;
        }

        if (focusZone === 'tabs') {
            if (action === 'LEFT') {
                if (tabIndex > 0) tabIndex--;
                else { setNavOpen(true); focusZone = 'nav'; }
                applyFocus();
            } else if (action === 'RIGHT') { tabIndex = Math.min(activeFocusNodes.tabs.length - 1, tabIndex + 1); applyFocus(); }
            else if (action === 'UP') {
                if (activeFocusNodes.recent.length) focusZone = 'recent';
                else if (activeFocusNodes.hub.length) focusZone = 'hub';
                else if (activeFocusNodes.header.length) focusZone = 'header';
                applyFocus();
            } else if (action === 'DOWN') { if (activeFocusNodes.grid.length) focusZone = 'grid'; applyFocus(); }
            else if (action === 'OK' && !isRepeat && activeFocusNodes.tabs[tabIndex] && activeFocusNodes.tabs[tabIndex].onclick) activeFocusNodes.tabs[tabIndex].onclick();
            return;
        }

        // Grid focus
        if (action === 'LEFT') {
            if (gridIndex % gridCols === 0) { setNavOpen(true); focusZone = 'nav'; }
            else gridIndex = Math.max(0, gridIndex - 1);
            applyFocus();
        } else if (action === 'RIGHT') {
            if (gridIndex + 1 < activeFocusNodes.grid.length) gridIndex++;
            applyFocus();
        } else if (action === 'UP') {
            if (gridIndex - gridCols >= 0) gridIndex -= gridCols;
            else moveUpFromGrid();
            applyFocus();
        } else if (action === 'DOWN') {
            if (gridIndex + gridCols < activeFocusNodes.grid.length) {
                gridIndex += gridCols;
                applyFocus();
                var c = core();
                if (c && !mockData && gridIndex >= activeFocusNodes.grid.length - gridCols * 2) {
                    c.loadMore(getScreenKeyForRoute());
                }
            }
        } else if (action === 'OK' && currentItems[gridIndex]) {
            // Do NOT reset long-press timer on ev.repeat
            if (isRepeat || okDownTimer) return;
            okLongFired = false;
            okPendingIdx = gridIndex;
            okDownTimer = setTimeout(function () {
                var idx = okPendingIdx;
                okLongFired = true;
                if (idx >= 0 && currentItems[idx] && !currentItems[idx]._action) {
                    openCardContext(currentItems[idx]);
                }
            }, 450);
        }
    }

    function fallbackNormalize(ev) {
        var code = ev.keyCode || ev.which || 0;
        var a = code === 461 || code === 113 || code === 27 || code === 8 || code === 10009 ? 'BACK'
            : code === 13 ? 'OK' : code === 37 ? 'LEFT' : code === 38 ? 'UP' : code === 39 ? 'RIGHT' : code === 40 ? 'DOWN'
            : (code === 77 || code === 73 || code === 457 || code === 403) ? 'MENU' : '';
        return { action: a, code: code, isRepeat: !!ev.repeat };
    }
    function onKeyDownFallback(ev) {
        if (!isUiActive() || isBlockedByOtherLayer()) return;
        handleInput(ev, fallbackNormalize(ev), false);
    }
    function onKeyUpFallback(ev) {
        if (!isUiActive() || isBlockedByOtherLayer()) return;
        handleInput(ev, fallbackNormalize(ev), true);
    }

    function init() {
        buildShellDom();
        if (w.MutationObserver) {
            var mo = new w.MutationObserver(function () { syncActiveClass(); });
            mo.observe(root, { attributes: true, attributeFilter: ['class'] });
        }
        render();
        setTimeout(render, 600);
    }

    if (doc.addEventListener) {
        if (!w.NgInput) {
            doc.addEventListener('keydown', onKeyDownFallback, true);
            doc.addEventListener('keyup', onKeyUpFallback, true);
        }
        if (doc.readyState === 'loading') doc.addEventListener('DOMContentLoaded', init);
        else init();
    }

    w.NgShell = {
        isActive: function () { return isUiActive() && hasClass(root, 'ng-shell-ready'); },
        go: go,
        render: render,
        applyPrefs: applyPrefs,
        handleInput: handleInput,
        onSearchInputExit: onSearchInputExit,
        onReturnFromPlayer: onReturnFromPlayer,
        openNav: function () { setNavOpen(true); focusZone = 'nav'; applyFocus(); },
        closeNav: function () { setNavOpen(false); restoreContentFocus(); },
        openModal: openModal,
        closeModal: closeModal,
        openSettingsPicker: function (catIdx, rowIdx) {
            setCatIndex = catIdx || 0;
            setRowIndex = rowIdx || 0;
            route = 'settings';
            focusZone = 'set-rows';
            lastContentZone = 'set-rows';
            render();
            var item = S.getCategories()[setCatIndex].items[setRowIndex];
            if (item) S.activateItem(item, openSettingsPicker, render, function (cfg) { openModal('confirm', cfg); });
        },
        selectSettingsCategory: function (idx) {
            setCatIndex = Math.max(0, Math.min(S.getCategories().length - 1, idx || 0));
            setRowIndex = 0;
            route = 'settings';
            focusZone = 'set-rows';
            render();
        },
        openContextDrawer: function (idx) {
            if (currentItems[idx !== undefined ? idx : gridIndex]) openCardContext(currentItems[idx !== undefined ? idx : gridIndex]);
        },
        closeDrawer: closeDrawer,
        scrollToRow: function (r) {
            gridIndex = Math.min(Math.max(0, activeFocusNodes.grid.length - 1), (r || 0) * gridCols);
            focusZone = 'grid';
            applyFocus();
        },
        onData: function (screenKey) {
            if (!isUiActive()) return;
            if (screenKey === getScreenKeyForRoute()) render();
        },
        onChannel: function () { if (isUiActive() && route === 'channel') render(); },
        onGameFollow: function () { if (isUiActive() && route === 'category') render(); },
        onAuthCode: function (code, uri) { authState = { code: code, uri: uri }; if (route === 'user') render(); },
        setMockData: function (data) { mockData = data || null; render(); },
        state: function () {
            return {
                active: isUiActive(),
                route: route,
                subTab: subTab,
                searchTab: searchTab,
                focusZone: focusZone,
                navOpen: navOpen,
                navIndex: navIndex,
                gridIndex: gridIndex,
                gridCols: gridCols,
                setCatIndex: setCatIndex,
                setRowIndex: setRowIndex,
                drawerOpen: drawerOpen,
                modalKind: modalKind,
                itemsCount: currentItems.length
            };
        }
    };
})(window);
