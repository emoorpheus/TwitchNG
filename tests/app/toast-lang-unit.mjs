// tests/app/toast-lang-unit.mjs - dynamic toast language follows localStorage.app_lang_string before navigator.language
import { loadAddon } from '../load.mjs';

let fails = 0;
function ok(cond, msg, extra) {
  console.log((cond ? 'PASS ' : 'FAIL ') + msg + (extra !== undefined ? '  ' + JSON.stringify(extra) : ''));
  if (!cond) fails++;
}

function mkLS() {
  const s = {};
  return {
    getItem: (k) => (k in s ? s[k] : null),
    setItem: (k, v) => { s[k] = String(v); },
    removeItem: (k) => { delete s[k]; },
    clear: () => { Object.keys(s).forEach((k) => delete s[k]); }
  };
}

const ls = mkLS();
const nav = { language: 'en-US' };
const a = loadAddon({ localStorage: ls, navigator: nav });
const I = a._internals;

const lastToast = () => {
  const evs = a.events(20).filter((e) => e.type === 'toast');
  return evs.length ? evs[evs.length - 1].data : '';
};

I.toast('on', 1.5);
ok(lastToast() === 'Speed 1.5× · audio engine' && I.isRu() === false,
  'Default (no app_lang_string, navigator en-US) -> English toast', lastToast());

ls.setItem('app_lang_string', 'ru_RU');
I.toast('on', 1.5);
ok(lastToast() === 'Скорость 1.5× · звук: аудио-движок' && I.isRu() === true,
  'app_lang_string=ru_RU overrides navigator en-US -> Russian toast', lastToast());

ls.setItem('app_lang_string', '"ru_RU"');
I.toast('on', 2);
ok(lastToast() === 'Скорость 2× · звук: аудио-движок' && I.isRu() === true,
  'Quoted app_lang_string="ru_RU" -> Russian toast', lastToast());

ls.setItem('app_lang_string', 'en_US');
nav.language = 'ru-RU';
I.toast('on', 1.25);
ok(lastToast() === 'Speed 1.25× · audio engine' && I.isRu() === false,
  'app_lang_string=en_US overrides navigator ru-RU -> English toast', lastToast());

ls.removeItem('app_lang_string');
I.toast('on', 1.5);
ok(lastToast() === 'Скорость 1.5× · звук: аудио-движок' && I.isRu() === true,
  'Removed app_lang_string falls back to navigator ru-RU -> Russian toast', lastToast());

console.log(fails ? `\n${fails} FAILED` : '\nALL TOAST LANG UNIT CHECKS PASSED');
process.exit(fails ? 1 : 0);
