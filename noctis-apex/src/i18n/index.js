// =====================================================================
//  i18n — Centralized 3-language support (EN default, PT-BR, DE).
//
//  Default language is ALWAYS English ('en') when nothing is saved in
//  localStorage, regardless of browser locale.
// =====================================================================

import en from './en.js';
import pt from './pt.js';
import de from './de.js';

export const STORAGE_KEY = 'noctis_apex_lang';
export const SUPPORTED_LANGS = ['en', 'pt', 'de'];

export const LANG_META = {
  en: { code: 'EN', name: 'English', htmlLang: 'en', locale: 'en-US' },
  pt: { code: 'PT', name: 'Português (BR)', htmlLang: 'pt-BR', locale: 'pt-BR' },
  de: { code: 'DE', name: 'Deutsch', htmlLang: 'de', locale: 'de-DE' },
};

const DICTIONARIES = { en, pt, de };
const listeners = new Set();

function readSavedLang() {
  try {
    const saved = localStorage.getItem(STORAGE_KEY);
    if (saved && SUPPORTED_LANGS.includes(saved)) return saved;
  } catch {
    // localStorage unavailable — stay on default 'en'
  }
  return 'en';
}

let currentLang = readSavedLang();

export function getLang() {
  return currentLang;
}

export function getLocale() {
  return LANG_META[currentLang].locale;
}

function applyDocumentLang() {
  if (typeof document === 'undefined') return;
  document.documentElement.lang = LANG_META[currentLang].htmlLang;
  document.title = t('app.title');
  const loading = document.getElementById('loading');
  if (loading) loading.textContent = t('app.loading');
}

export function initI18n() {
  currentLang = readSavedLang();
  applyDocumentLang();
}

export function setLang(lang) {
  if (!SUPPORTED_LANGS.includes(lang)) return false;
  const changed = lang !== currentLang;
  currentLang = lang;
  try {
    localStorage.setItem(STORAGE_KEY, lang);
  } catch {
    // ignore storage quota / privacy mode errors
  }
  applyDocumentLang();
  if (changed) {
    for (const fn of [...listeners]) {
      try {
        fn(lang);
      } catch (err) {
        console.error('i18n listener error:', err);
      }
    }
  }
  return true;
}

export function onLangChange(fn) {
  listeners.add(fn);
  return () => listeners.delete(fn);
}

function lookup(dict, key) {
  const parts = key.split('.');
  let cur = dict;
  for (const part of parts) {
    if (cur == null || typeof cur !== 'object' || !(part in cur)) return undefined;
    cur = cur[part];
  }
  return typeof cur === 'string' ? cur : undefined;
}

export function t(key, params = null) {
  let value = lookup(DICTIONARIES[currentLang], key);
  if (value === undefined) value = lookup(DICTIONARIES.en, key);
  if (value === undefined) return key;
  if (!params) return value;
  return value.replace(/\{(\w+)\}/g, (_, k) => (params[k] !== undefined ? String(params[k]) : `{${k}}`));
}

// ---------- Data localization helpers (IDs never change) ----------

export function locShip(id, field = 'name') {
  return t(`ships.${id}.${field}`);
}

export function locPart(id, field = 'name') {
  return t(`parts.${id}.${field}`);
}

export function locMission(id, field = 'name') {
  return t(`missionsData.${id}.${field}`);
}

export function locMiningSite(id, field = 'name') {
  return t(`miningSites.${id}.${field}`);
}

export function locOre(id) {
  return t(`ores.${id}`);
}

export function locEnemy(id, field = 'name') {
  return t(`enemies.${id}.${field}`);
}

export function locStructure(id) {
  return t(`structures.${id}`);
}

export function locAction(action) {
  return t(`actions.${action}`);
}

export function locSlot(slot) {
  return t(`slotsLabels.${slot}`);
}

export function locObjective(type) {
  return t(`objectives.${type}`);
}

export function locEnvironment(env) {
  return t(`environments.${env}`);
}

export function formatDate(timestamp) {
  if (!timestamp) return t('slots.unknownDate');
  return new Date(timestamp).toLocaleString(getLocale(), {
    day: '2-digit',
    month: '2-digit',
    year: 'numeric',
    hour: '2-digit',
    minute: '2-digit',
  });
}

// ---------- Reusable language switcher widget (EN | PT | DE) ----------

export function langSwitcherHtml(navPrefix = 'lang') {
  const buttons = SUPPORTED_LANGS.map((lang) => {
    const meta = LANG_META[lang];
    const active = lang === currentLang;
    return `<button type="button" class="lang-btn ${active ? 'active' : ''}" data-lang="${lang}" data-nav-id="${navPrefix}:${lang}" title="${meta.name}" aria-pressed="${active}">${meta.code}</button>`;
  }).join('');
  return `<div class="lang-switcher" role="group" aria-label="${t('app.language')}">${buttons}</div>`;
}

export function bindLangSwitcher(root) {
  if (!root) return;
  root.querySelectorAll('.lang-switcher .lang-btn').forEach((btn) => {
    btn.addEventListener('click', (event) => {
      event.stopPropagation();
      setLang(btn.dataset.lang);
    });
  });
}
