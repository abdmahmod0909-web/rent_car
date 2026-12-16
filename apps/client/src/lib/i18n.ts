import i18n from 'i18next';
import { initReactI18next } from 'react-i18next';
import en from '../locales/en.json';
import ar from '../locales/ar.json';
import arDict from '../locales/ar-dict.json';
import { useUi } from '../store/ui';

i18n.use(initReactI18next).init({
  resources: { en: { translation: en }, ar: { translation: ar, dict: arDict } },
  ns: ['translation', 'dict'],
  lng: useUi.getState().lang,
  fallbackLng: 'en',
  interpolation: { escapeValue: false },
});

/** Keep <html lang/dir> and the dark class in sync with the UI store. */
export function applyUi() {
  const { lang, theme } = useUi.getState();
  i18n.changeLanguage(lang);
  document.documentElement.lang = lang;
  document.documentElement.dir = lang === 'ar' ? 'rtl' : 'ltr';
  document.documentElement.classList.toggle('dark', theme === 'dark');
}
useUi.subscribe(applyUi);
applyUi();
export default i18n;
