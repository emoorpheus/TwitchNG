/*
 * ng-settings.js - Twitch NG 2-column 10-foot Settings Hub & Account / Device-Code Sign-In.
 * Strict ES5 (old webOS Chromium compatibility). Zero external dependencies.
 * Reads & writes real STTV settings via window.TwitchNGCore (never leaks auth tokens).
 */
(function (w) {
    'use strict';
    if (w.NgSettings) return;

    function isRu() {
        var l = '';
        try { l = String(w.localStorage.getItem('app_lang_string') || (w.TwitchNG && w.TwitchNG.lang ? w.TwitchNG.lang() : '') || w.navigator.language || ''); } catch (e) {}
        return l.toLowerCase().indexOf('ru') === 0;
    }
    function tr(en, ru) { return isRu() ? ru : en; }

    var CATEGORIES = [
        {
            id: 'general', ico: 'ng-ico-sliders', en: 'General', ru: 'Основные',
            items: [
                { key: 'content_lang', en: 'Content language', ru: 'Язык контента', descEn: 'Language of live streams, VODs, and clips.', descRu: 'Язык трансляций, записей и клипов.' },
                { key: 'loadAll_lang', type: 'toggle', en: 'Fallback to All languages', ru: 'Автопереключение на «Все»', descEn: 'Show all languages when a screen has no matches.', descRu: 'Показывать все языки, если для выбранного нет контента.' },
                { key: 'app_lang', en: 'App language', ru: 'Язык приложения', descEn: 'Interface language (Russian / English / etc.).', descRu: 'Язык интерфейса приложения.' },
                { key: 'start_user_screen', type: 'toggle', en: 'Start at Account screen', ru: 'Запуск на экране аккаунта', descEn: 'Choose user on launch instead of restoring playback.', descRu: 'Выбирать профиль при старте вместо восстановления плеера.' },
                { key: 'enable_mature', type: 'toggle', en: 'Mature content', ru: 'Контент для взрослых', descEn: 'Allow streams, VODs, and clips marked as mature.', descRu: 'Разрешить показ контента с пометкой «для взрослых».' },
                { key: 'auto_refresh_screen', en: 'Auto-refresh interval', ru: 'Автообновление списков', descEn: 'Refresh browse feeds automatically.', descRu: 'Периодически обновлять списки трансляций.' }
            ]
        },
        {
            id: 'appearance', ico: 'ng-ico-palette', en: 'Appearance & OLED', ru: 'Внешний вид и OLED',
            items: [
                { key: '_ng_oled', type: 'ng-oled', en: 'OLED True-Black Theme', ru: 'OLED-тема (чистый чёрный)', descEn: 'Zero-luminance #000 canvas for LG OLED panels (toggles soft Night tint).', descRu: 'Чистый чёрный фон #000 для матриц LG OLED (переключает мягкий оттенок).' },
                { key: '_ng_classic_ui', type: 'ng-classic-ui', en: 'Switch to Classic Layout', ru: 'Классический интерфейс', descEn: 'Restart with the legacy SmartTwitchTV layout (requires confirmation).', descRu: 'Перезапустить в классическом виде (с подтверждением).' },
                { key: 'burn_in_protection', type: 'toggle', en: 'Burn-in protection', ru: 'Защита от выгорания', descEn: 'Dim static UI elements for OLED safety.', descRu: 'Приглушать статичные элементы на OLED.' },
                { key: 'app_animations', type: 'toggle', en: 'UI animations', ru: 'Анимации интерфейса', descEn: 'Smooth focus and drawer transitions.', descRu: 'Плавные переходы фокуса и шторок.' },
                { key: 'hide_main_clock', type: 'toggle', en: 'Hide header clock', ru: 'Скрыть часы в шапке', descEn: 'Hide clock on browsing screens.', descRu: 'Скрывать часы на экранах обзора.' },
                { key: 'hide_player_clock', type: 'toggle', en: 'Hide player clock', ru: 'Скрыть часы в плеере', descEn: 'Hide clock inside video player OSD.', descRu: 'Скрывать часы в плеере.' },
                { key: 'thumb_quality', en: 'Thumbnail quality', ru: 'Качество превью', descEn: 'Preview image resolution in grids.', descRu: 'Разрешение картинок предпросмотра.' }
            ]
        },
        {
            id: 'player', ico: 'ng-ico-play', en: 'Player & Speed', ru: 'Плеер и скорость',
            items: [
                { key: 'default_quality', en: 'Default quality', ru: 'Качество по умолчанию', descEn: 'Initial resolution when opening streams or VODs.', descRu: 'Стартовое разрешение при запуске видео.' },
                { key: '_ng_remember_speed', type: 'ng-remember-speed', en: 'Remember VOD & Clip speed', ru: 'Запоминать скорость VOD и клипов', descEn: 'Auto-apply your last selected speed when opening a new VOD or clip.', descRu: 'Автоматически применять последнюю выбранную скорость.' },
                { key: '_ng_seek_step', type: 'ng-seek-step', en: 'D-pad seek step', ru: 'Шаг перемотки с пульта', descEn: 'Jump interval for Left/Right timeline and Rewind/FF keys.', descRu: 'Интервал перемотки для стрелок и кнопок ◀◀ / ▶▶.' },
                { key: '_ng_mini_speed_badge', type: 'ng-mini-speed-badge', en: 'Persistent mini speed badge', ru: 'Мини-индикатор скорости', descEn: 'Show a dimmed corner speed pill while VOD/Clip speed is not 1×.', descRu: 'Показывать приглушённую метку скорости, когда она ≠ 1×.' },
                { key: 'restor_playback', type: 'toggle', en: 'Restore playback', ru: 'Восстанавливать плеер', descEn: 'Resume last stream/VOD on app relaunch.', descRu: 'Продолжать последнее видео после перезапуска.' },
                { key: 'vod_dialog', en: 'VOD resume dialog', ru: 'Диалог продолжения VOD', descEn: 'Ask before resuming saved VOD position.', descRu: 'Спрашивать, продолжить ли запись с паузы.' },
                { key: 'single_clickExit', type: 'toggle', en: 'Single-click exit player', ru: 'Выход из плеера одним нажатием', descEn: 'Close player on single Back press.', descRu: 'Закрывать плеер одним нажатием «Назад».' },
                { key: 'seek_preview', en: 'Seek preview', ru: 'Превью при перемотке', descEn: 'Show preview frames while scrubbing VODs.', descRu: 'Показывать кадры при перемотке записи.' },
                { key: 'open_host', type: 'toggle', en: 'Auto-open hosts/raids', ru: 'Открывать рейды и хосты', descEn: 'Follow hosted streams automatically.', descRu: 'Автоматически переходить на рейд.' },
                { key: 'clip_autoPlayNext', type: 'toggle', en: 'Auto-play next clip', ru: 'Автопереключение клипов', descEn: 'Play next clip when current finishes.', descRu: 'Включать следующий клип автоматически.' },
                { key: 'blocked_codecs', type: 'action', en: 'Blocked video codecs', ru: 'Отключённые кодеки', descEn: 'Open hardware codec filter dialog.', descRu: 'Открыть диалог отключения кодеков.' }
            ]
        },
        {
            id: 'chat', ico: 'ng-ico-chat', en: 'Live Chat', ru: 'Чат',
            items: [
                { key: 'chat_show_badges', type: 'toggle', en: 'Show chat badges', ru: 'Показывать значки в чате', descEn: 'Display subscriber and role badges.', descRu: 'Отображать бейджи подписчиков и ролей.' },
                { key: 'chat_show_badges_mod', type: 'toggle', en: 'Moderator badges', ru: 'Значки модераторов', descEn: 'Show moderator icon next to names.', descRu: 'Показывать иконку модератора.' },
                { key: 'chat_timestamp', type: 'toggle', en: 'Message timestamps', ru: 'Время сообщений', descEn: 'Show send time before each message.', descRu: 'Показывать время отправки сообщений.' },
                { key: 'chat_nickcolor', type: 'toggle', en: 'Colored usernames', ru: 'Цветные ники', descEn: 'Use Twitch username colors.', descRu: 'Окрашивать ники в цвета Twitch.' },
                { key: 'highlight_atstreamer', type: 'toggle', en: 'Highlight @streamer', ru: 'Подсветка @стримера', descEn: 'Emphasize mentions of the broadcaster.', descRu: 'Выделять упоминания канала.' },
                { key: 'highlight_atuser', type: 'toggle', en: 'Highlight @you', ru: 'Подсветка @вас', descEn: 'Emphasize messages mentioning your name.', descRu: 'Выделять сообщения с вашим ником.' },
                { key: 'chat_bot', type: 'toggle', en: 'Show bot messages', ru: 'Показывать ботов', descEn: 'Display known chat bots.', descRu: 'Отображать сообщения чат-ботов.' }
            ]
        },
        {
            id: 'notifications', ico: 'ng-ico-bell', en: 'Notifications', ru: 'Уведомления',
            items: [
                { key: 'live_notification', type: 'toggle', en: 'Live alerts', ru: 'Уведомления о стримах', descEn: 'Notify when followed channels go live.', descRu: 'Сообщать, когда каналы выходят в эфир.' },
                { key: 'title_notification', type: 'toggle', en: 'Title change alerts', ru: 'Смена названия стрима', descEn: 'Notify on stream title updates.', descRu: 'Сообщать о смене названия трансляции.' },
                { key: 'game_notification', type: 'toggle', en: 'Category change alerts', ru: 'Смена категории', descEn: 'Notify when streamer switches games.', descRu: 'Сообщать о смене игры на стриме.' },
                { key: 'live_notification_position', en: 'Notification position', ru: 'Позиция уведомлений', descEn: 'Corner of the screen for alerts.', descRu: 'Угол экрана для всплывающих уведомлений.' }
            ]
        },
        {
            id: 'network', ico: 'ng-ico-wifi', en: 'Network & Proxy', ru: 'Сеть и прокси',
            items: [
                { key: 'ttv_lolProxy', type: 'toggle', en: 'TTV LOL Proxy', ru: 'Прокси TTV LOL', descEn: 'Route playlist requests via proxy.', descRu: 'Загружать плейлисты через прокси.' },
                { key: 'k_twitch', type: 'toggle', en: 'Backup proxy fallback', ru: 'Резервный прокси', descEn: 'Use backup endpoint if primary fails.', descRu: 'Использовать резервный адрес при сбое.' },
                { key: 'T1080', type: 'toggle', en: 'Prefer 1080p60', ru: 'Приоритет 1080p60', descEn: 'Request highest bitrate playlist.', descRu: 'Запрашивать максимальное качество потока.' },
                { key: 'check_source', type: 'toggle', en: 'Check source availability', ru: 'Проверка доступности потока', descEn: 'Verify source variant before playback.', descRu: 'Проверять поток перед запуском плеера.' },
                { key: 'ping_warn', type: 'toggle', en: 'Network error warnings', ru: 'Предупреждения о сети', descEn: 'Show toast on connection failures.', descRu: 'Показывать предупреждения при обрывах.' }
            ]
        },
        {
            id: 'advanced', ico: 'ng-ico-cpu', en: 'Advanced & Backup', ru: 'Дополнительно',
            items: [
                { key: 'vod_seek_min', en: 'VOD seek step (min)', ru: 'Шаг перемотки VOD (мин.)', descEn: 'Minimum jump interval.', descRu: 'Минимальный шаг перемотки записи.' },
                { key: 'vod_seek_max', en: 'VOD seek step (max)', ru: 'Шаг перемотки VOD (макс.)', descEn: 'Maximum jump interval when held.', descRu: 'Максимальный шаг при удержании.' },
                { key: 'live_feed_sort', en: 'Live Feed sorting', ru: 'Сортировка ленты эфиров', descEn: 'Sort order inside side Live Feed.', descRu: 'Порядок каналов в боковой ленте.' },
                { key: 'backup_sync', type: 'action', en: 'Sync & Backup', ru: 'Синхронизация и бэкап', descEn: 'Open backup / restore dialog.', descRu: 'Открыть резервное копирование настроек.' }
            ]
        }
    ];

    function getCategories() {
        return CATEGORIES;
    }

    var SEEK_KEYS = ['auto', '10', '15', '30', '60'];
    function seekLabels() {
        return isRu() ? ['Авто', '10 с', '15 с', '30 с', '60 с'] : ['Auto', '10s', '15s', '30s', '60s'];
    }
    function notifPosLabels() {
        return isRu()
            ? ['Сверху слева', 'Сверху по центру', 'Сверху справа', 'Снизу слева', 'Снизу по центру', 'Снизу справа']
            : ['Top left', 'Top center', 'Top right', 'Bottom left', 'Bottom center', 'Bottom right'];
    }
    function notifyLivePref(key) {
        if (key === 'hide_main_clock' || key === 'app_animations') {
            try { if (w.NgShell && w.NgShell.applyPrefs) w.NgShell.applyPrefs(); } catch (e) {}
        }
        if (key === 'hide_player_clock' || key === 'app_animations') {
            try { if (w.NgPlayer && w.NgPlayer.refresh) w.NgPlayer.refresh(); } catch (e2) {}
        }
    }
    function lsGet(k) { try { return w.localStorage ? w.localStorage.getItem(k) : null; } catch (e) { return null; } }
    function lsSet(k, v) { try { if (w.localStorage) { if (v === null) w.localStorage.removeItem(k); else w.localStorage.setItem(k, String(v)); } } catch (e) {} }

    function readItemState(item) {
        var core = w.TwitchNGCore;
        if (item.type === 'ng-oled') {
            var pure = lsGet('ng_oled_surface') !== 'soft';
            return { isToggle: true, boolVal: pure, label: pure ? tr('Pure #000', 'Чистый #000') : tr('Soft', 'Мягкий'), values: [tr('Soft', 'Мягкий'), tr('Pure #000', 'Чистый #000')], index: pure ? 1 : 0 };
        }
        if (item.type === 'ng-classic-ui') {
            return { isAction: true, label: tr('Restart', 'Перезапуск'), values: [], index: 0 };
        }
        if (item.type === 'ng-remember-speed') {
            var rem = lsGet('ng_remember_speed') === '1';
            return { isToggle: true, boolVal: rem, label: rem ? tr('On', 'Вкл') : tr('Off', 'Выкл'), values: [tr('Off', 'Выкл'), tr('On', 'Вкл')], index: rem ? 1 : 0 };
        }
        if (item.type === 'ng-mini-speed-badge') {
            var mb = lsGet('ng_mini_speed_badge') !== '0';
            return { isToggle: true, boolVal: mb, label: mb ? tr('On', 'Вкл') : tr('Off', 'Выкл'), values: [tr('Off', 'Выкл'), tr('On', 'Вкл')], index: mb ? 1 : 0 };
        }
        if (item.type === 'ng-seek-step') {
            var cur = String(lsGet('ng_seek_step') || 'auto');
            var sIdx = SEEK_KEYS.indexOf(cur);
            if (sIdx < 0) sIdx = 0;
            var sLbls = seekLabels();
            return { isToggle: false, label: sLbls[sIdx], values: sLbls, index: sIdx };
        }
        if (item.type === 'ng-ui') {
            var ui = w.TwitchNG && w.TwitchNG.state ? !!w.TwitchNG.state().ui : true;
            return { isToggle: true, boolVal: ui, label: ui ? tr('On', 'Вкл') : tr('Off', 'Выкл'), values: [tr('Off', 'Выкл'), tr('On', 'Вкл')], index: ui ? 1 : 0 };
        }
        if (item.type === 'action') {
            return { isAction: true, label: tr('Open', 'Открыть'), values: [], index: 0 };
        }
        var st = core && core.getSetting ? core.getSetting(item.key) : null;
        if (!st) {
            return { isToggle: item.type === 'toggle', boolVal: false, label: '—', values: [], index: 0 };
        }
        var vals = st.values || [];
        if (item.key === 'live_notification_position') {
            vals = notifPosLabels();
        }
        var isBool = item.type === 'toggle' || vals.length === 2;
        var lbl = vals[st.index] !== undefined ? String(vals[st.index]) : String(st.index);
        return {
            isToggle: isBool,
            boolVal: st.index === 1,
            label: lbl,
            values: vals,
            index: st.index
        };
    }

    function activateItem(item, onOpenPicker, onRefresh, onConfirm) {
        var core = w.TwitchNGCore;
        // Safe OLED surface toggle: never kills #ng_app or strands the user in legacy #scene1
        if (item.type === 'ng-oled') {
            var pure = lsGet('ng_oled_surface') !== 'soft';
            lsSet('ng_oled_surface', pure ? 'soft' : null);
            var root = w.document && w.document.documentElement;
            if (root) {
                if (pure) root.className = (root.className ? root.className + ' ' : '') + 'ng-oled-soft';
                else root.className = (' ' + root.className + ' ').replace(' ng-oled-soft ', ' ').replace(/^\s+|\s+$/g, '');
            }
            if (onRefresh) onRefresh();
            return;
        }
        // Switching away from Next-Gen UI requires explicit confirmation + clean reload
        if (item.type === 'ng-classic-ui' || item.type === 'ng-ui') {
            var doSwitch = function () {
                if (w.TwitchNG && w.TwitchNG.ui) w.TwitchNG.ui(false);
                else lsSet('TWITCHNG_UI', '0');
                try { if (w.location && w.location.reload) w.location.reload(); } catch (e) {}
            };
            if (typeof onConfirm === 'function') {
                onConfirm({
                    title: tr('Switch to Classic layout?', 'Перейти на классический интерфейс?'),
                    sub: tr('The app will reload using the legacy SmartTwitchTV layout. You can restore Next-Gen UI anytime from console or reinstalling.', 'Приложение перезагрузится в классическом виде. Вернуть Next-Gen UI можно через консоль или сброс настроек.'),
                    confirmLabel: tr('Restart', 'Перезагрузить'),
                    onConfirm: doSwitch
                });
            }
            return;
        }
        if (item.type === 'ng-remember-speed') {
            lsSet('ng_remember_speed', lsGet('ng_remember_speed') === '1' ? '0' : '1');
            if (onRefresh) onRefresh();
            return;
        }
        if (item.type === 'ng-mini-speed-badge') {
            lsSet('ng_mini_speed_badge', lsGet('ng_mini_speed_badge') === '0' ? '1' : '0');
            if (onRefresh) onRefresh();
            return;
        }
        if (item.type === 'ng-seek-step') {
            var cur = String(lsGet('ng_seek_step') || 'auto');
            var idx0 = SEEK_KEYS.indexOf(cur);
            if (idx0 < 0) idx0 = 0;
            if (onOpenPicker) {
                onOpenPicker({
                    title: isRu() ? item.ru : item.en,
                    sub: isRu() ? item.descRu : item.descEn,
                    values: seekLabels(),
                    activeIndex: idx0,
                    onSelect: function (idx) {
                        lsSet('ng_seek_step', SEEK_KEYS[idx] || 'auto');
                        if (onRefresh) onRefresh();
                    }
                });
            }
            return;
        }
        if (item.type === 'action') {
            if (core && core.openNativeSettingsDialog) core.openNativeSettingsDialog(item.key);
            return;
        }
        var st = readItemState(item);
        if (st.isToggle) {
            var next = st.index === 1 ? 0 : 1;
            if (core && core.setSetting) core.setSetting(item.key, next);
            notifyLivePref(item.key);
            if (onRefresh) onRefresh();
            return;
        }
        if (onOpenPicker && st.values && st.values.length) {
            onOpenPicker({
                title: isRu() ? item.ru : item.en,
                sub: isRu() ? item.descRu : item.descEn,
                values: st.values,
                activeIndex: st.index,
                onSelect: function (idx) {
                    if (core && core.setSetting) core.setSetting(item.key, idx);
                    notifyLivePref(item.key);
                    if (onRefresh) onRefresh();
                }
            });
        }
    }

    w.NgSettings = {
        getCategories: getCategories,
        readItemState: readItemState,
        activateItem: activateItem,
        tr: tr,
        isRu: isRu
    };
})(window);
