import i18n from './i18n';

/** Arabic month names with Latin digits (matches prices and phone numbers); day-first in English. */
export const locale = () => (i18n.language === 'ar' ? 'ar-JO-u-nu-latn' : 'en-GB');
type D = string | number | Date;
export const fmtDate = (d: D) => new Date(d).toLocaleDateString(locale(), { day: 'numeric', month: 'short', year: 'numeric' });
export const fmtDateTime = (d: D) => new Date(d).toLocaleString(locale(), { day: 'numeric', month: 'short', year: 'numeric', hour: '2-digit', minute: '2-digit' });
