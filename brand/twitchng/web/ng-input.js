/*
 * ng-input.js - Twitch NG shared LG webOS remote key normalizer & single priority input router.
 * Strict ES5 (old webOS Chromium compatibility). Zero external dependencies.
 *
 * Solves real-TV webOS input hazards in one place:
 *   1. Physical LG Back (461) is converted by webosCompatBridge.js to a synchronous 3x burst of
 *      synthetic keyCode 113 (F2) on activeElement, document.body, and document for BOTH
 *      keydown and keyup. NgInput maps 461 / 113 / 10009 / 27 / non-input 8 / GoBack / BrowserBack
 *      to action 'BACK' and deduplicates the synchronous 113 burst.
 *   2. Single capture-phase router on window for BOTH keydown and keyup prevents stale main.js
 *      listeners from leaking behind NgShell or NgPlayer.
 *   3. Checks element visibility strictly (missing elements, .hide, display:none, visibility:hidden,
 *      opacity <= 0.05) so hidden legacy elements (e.g. missing #password_dialog) never deadlock input.
 */
(function (w) {
    'use strict';
    var doc = w.document;
    var root = doc && doc.documentElement;
    if (!doc || !root || w.NgInput) return;

    var backBurstLock = false;
    var backBurstTimer = null;

    function hasClass(el, c) {
        if (!el) return false;
        if (el.classList && typeof el.classList.contains === 'function') {
            return !!el.classList.contains(c);
        }
        return (' ' + (el.className || '') + ' ').indexOf(' ' + c + ' ') >= 0;
    }

    function isVisibleEl(elOrId) {
        var el = typeof elOrId === 'string' ? (doc.getElementById ? doc.getElementById(elOrId) : null) : elOrId;
        if (!el) return false;
        if (hasClass(el, 'hide')) return false;
        if (el.style && el.style.display === 'none') return false;
        if (el.style && el.style.visibility === 'hidden') return false;
        try {
            if (typeof w.getComputedStyle === 'function') {
                var cs = w.getComputedStyle(el);
                if (cs) {
                    if (cs.display === 'none' || cs.visibility === 'hidden') return false;
                    if (cs.opacity !== undefined && cs.opacity !== '' && parseFloat(cs.opacity) <= 0.05) return false;
                }
            }
        } catch (e) {}
        return true;
    }

    function isInside(el, containerId) {
        var cur = el;
        while (cur) {
            if (cur.id === containerId) return true;
            cur = cur.parentNode;
        }
        return false;
    }

    function isActiveTextInput(el) {
        var target = el || doc.activeElement;
        if (!target || !target.tagName) return false;
        var tag = String(target.tagName).toUpperCase();
        if (tag !== 'INPUT' && tag !== 'TEXTAREA' && !target.isContentEditable) return false;
        return isVisibleEl(target);
    }

    function isTextInputLike(el) {
        if (!el || !el.tagName) return false;
        var tag = String(el.tagName).toUpperCase();
        return tag === 'INPUT' || tag === 'TEXTAREA' || !!el.isContentEditable;
    }

    function consume(ev) {
        if (!ev) return;
        if (typeof ev.preventDefault === 'function') ev.preventDefault();
        if (typeof ev.stopImmediatePropagation === 'function') ev.stopImmediatePropagation();
        else if (typeof ev.stopPropagation === 'function') ev.stopPropagation();
    }

    function normalize(ev, opts) {
        var code = (ev && (ev.keyCode || ev.which)) || 0;
        var key = ev && typeof ev.key === 'string' ? ev.key : '';
        var domCode = ev && typeof ev.code === 'string' ? ev.code : '';
        var allowBackspace = !(opts && opts.inTextInput);
        var action = '';

        // Check numeric keyCode/which FIRST because LG webOS often emits key: 'Unidentified'
        if (code === 461 || code === 113 || code === 10009 || code === 27 || (code === 8 && allowBackspace)) {
            action = 'BACK';
        } else if (code === 13) {
            action = 'OK';
        } else if (code === 37) {
            action = 'LEFT';
        } else if (code === 38) {
            action = 'UP';
        } else if (code === 39) {
            action = 'RIGHT';
        } else if (code === 40) {
            action = 'DOWN';
        } else if (code === 415) {
            action = 'PLAY';
        } else if (code === 19) {
            action = 'PAUSE';
        } else if (code === 179) {
            action = 'PLAY_PAUSE';
        } else if (code === 413 || code === 178) {
            action = 'STOP';
        } else if (code === 412 || code === 227) {
            action = 'REWIND';
        } else if (code === 417 || code === 228) {
            action = 'FAST_FORWARD';
        } else if (code === 77 || code === 73 || code === 457) {
            action = 'MENU';
        } else if (code === 403) {
            action = 'RED';
        } else if (code === 404) {
            action = 'GREEN';
        } else if (code === 405) {
            action = 'YELLOW';
        } else if (code === 406) {
            action = 'BLUE';
        } else if (code === 427 || code === 33) {
            action = 'CH_UP';
        } else if (code === 428 || code === 34) {
            action = 'CH_DOWN';
        } else if (key === 'GoBack' || key === 'BrowserBack' || key === 'Escape' || key === 'XF86Back' || key === 'Back' || domCode === 'BrowserBack') {
            action = 'BACK';
        } else if (key === 'Enter') {
            action = 'OK';
        } else if (key === 'ArrowLeft') {
            action = 'LEFT';
        } else if (key === 'ArrowUp') {
            action = 'UP';
        } else if (key === 'ArrowRight') {
            action = 'RIGHT';
        } else if (key === 'ArrowDown') {
            action = 'DOWN';
        }

        return {
            action: action,
            code: code,
            key: key,
            isRepeat: !!(ev && ev.repeat),
            isSyntheticBack: code === 113
        };
    }

    function resetBurstLock() {
        backBurstLock = false;
        if (backBurstTimer) {
            try { w.clearTimeout(backBurstTimer); } catch (e) {}
            backBurstTimer = null;
        }
    }

    function armBurstLock() {
        backBurstLock = true;
        if (backBurstTimer) {
            try { w.clearTimeout(backBurstTimer); } catch (e) {}
        }
        backBurstTimer = w.setTimeout(function () {
            backBurstLock = false;
            backBurstTimer = null;
        }, 30);
    }

    function isPlayerBlockingOverlay() {
        var c = w.TwitchNGCore;
        if (c) {
            if (c.isEndDialog && c.isEndDialog()) return true;
            if (c.isVodStartDialog && c.isVodStartDialog()) return true;
            if (c.isChatSendVisible && c.isChatSendVisible()) return true;
            if (c.isUserFeed && c.isUserFeed()) return true;
            if (c.isMultiDialog && c.isMultiDialog()) return true;
        }
        var ids = ['dialog_vod_start', 'dialog_end_stream', 'chat_send', 'main_dialog_exit', 'dialog_about', 'dialog_controls'];
        var i;
        for (i = 0; i < ids.length; i++) {
            if (isVisibleEl(ids[i])) return true;
        }
        return false;
    }

    function isScene2Active() {
        if (w.NgPlayer && w.NgPlayer.isMockActive && w.NgPlayer.isMockActive()) return true;
        var c = w.TwitchNGCore;
        if (c && c.isScene2Visible) return !!c.isScene2Visible();
        return isVisibleEl('scene2');
    }

    function routeKeyEvent(ev, isUp) {
        if (!hasClass(root, 'ng-ui')) return;

        var activeEl = doc.activeElement;
        var eventTarget = ev && ev.target;
        var inTextInput = (isTextInputLike(activeEl) && isVisibleEl(activeEl)) || (isTextInputLike(eventTarget) && isVisibleEl(eventTarget));
        var info = normalize(ev, { inTextInput: inTextInput });

        // Deduplicate synchronous webosCompatBridge F2 (113) 3-target burst
        if (info.isSyntheticBack && backBurstLock) {
            consume(ev);
            return;
        }
        if (!isUp && info.isSyntheticBack && info.action === 'BACK') {
            armBurstLock();
        }

        // Priority 1: Visible welcome intro dialog yields to main.js
        if (isVisibleEl('welcome_dialog')) return;

        // Priority 2: Active visible text input
        if (inTextInput) {
            var inputEl = isTextInputLike(activeEl) && isVisibleEl(activeEl) ? activeEl : eventTarget;
            var insideShell = isInside(inputEl, 'ng_app') || (inputEl && String(inputEl.className || '').indexOf('ng-search-input') >= 0);
            if (insideShell && (info.action === 'DOWN' || (info.action === 'BACK' && info.code !== 8))) {
                consume(ev);
                if (!isUp) {
                    if (inputEl && typeof inputEl.blur === 'function') {
                        try { inputEl.blur(); } catch (e) {}
                    }
                    if (w.NgShell && w.NgShell.onSearchInputExit) w.NgShell.onSearchInputExit(info.action);
                }
                return;
            }
            // Otherwise allow typing / Backspace / Enter inside input (or yield chat_send_input)
            return;
        }

        // Priority 3: Active NgPlayer (#scene2 visible or mock active)
        if (isScene2Active() && w.NgPlayer && w.NgPlayer.handleInput) {
            if (isVisibleEl('burn_in_protection')) {
                consume(ev);
                if (!isUp) {
                    var cc = w.TwitchNGCore;
                    if (cc && cc.clearScreenOff) cc.clearScreenOff();
                }
                return;
            }
            // Active NgPlayer drawer ALWAYS owns keys (zero Back trap guarantee)
            if (w.NgPlayer.hasActiveDrawer && w.NgPlayer.hasActiveDrawer()) {
                w.NgPlayer.handleInput(ev, info, isUp);
                return;
            }
            if (isPlayerBlockingOverlay()) return;
            w.NgPlayer.handleInput(ev, info, isUp);
            return;
        }

        // Priority 4: Visible native #scene1 blocking modal yields to main.js
        var core = w.TwitchNGCore;
        if (core && core.isNativeBlockingModal && core.isNativeBlockingModal()) {
            // Double-check against stale DOM state unless a modal element is truly visible
            if (isVisibleEl('backup_dialog') || isVisibleEl('dialog_codecs') || isVisibleEl('dialog_settings') || isVisibleEl('yes_no_dialog')) {
                return;
            }
        }

        // Priority 5/6/7: Active NgShell (#ng_app)
        if (w.NgShell && w.NgShell.isActive && w.NgShell.isActive() && w.NgShell.handleInput) {
            w.NgShell.handleInput(ev, info, isUp);
        }
    }

    function onKeyDown(ev) { routeKeyEvent(ev, false); }
    function onKeyUp(ev) { routeKeyEvent(ev, true); }

    if (w.addEventListener) {
        w.addEventListener('keydown', onKeyDown, true);
        w.addEventListener('keyup', onKeyUp, true);
    } else if (doc.addEventListener) {
        doc.addEventListener('keydown', onKeyDown, true);
        doc.addEventListener('keyup', onKeyUp, true);
    }

    w.NgInput = {
        normalize: normalize,
        isVisibleEl: isVisibleEl,
        isActiveTextInput: isActiveTextInput,
        consume: consume,
        resetBurstLock: resetBurstLock,
        routeKeyEvent: routeKeyEvent
    };
})(window);
