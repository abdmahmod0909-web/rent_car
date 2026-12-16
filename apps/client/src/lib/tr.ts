import i18n from './i18n';

/**
 * Translate a literal English UI string via the "dict" namespace (src/locales/ar-dict.json).
 * English falls through unchanged; unknown strings are shown as-is. `{{name}}` placeholders are interpolated.
 * Pages are remounted on language change (see Layout), so this plain function does not need to be a hook.
 */
export function tr(s: string, vars?: Record<string, string | number>): string {
  return i18n.t(s, { ns: 'dict', keySeparator: false, nsSeparator: false, defaultValue: s, interpolation: { escapeValue: false }, ...vars }) as string;
}
