import { createHash } from 'crypto';
import sanitizeHtml from 'sanitize-html';

const ESC: Record<string, string> = { '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' };
export const escapeHtml = (v: string) => v.replace(/[&<>"']/g, (c) => ESC[c]!);

/** {{{raw}}} inserts trusted server-built HTML; {{name}} is HTML-escaped; unknown names render empty. */
export function renderTemplate(tpl: string, vars: Record<string, string>, raw: Set<string> = new Set()): string {
  return tpl
    .replace(/\{\{\{\s*(\w+)\s*\}\}\}/g, (_m, k: string) => (raw.has(k) ? vars[k] ?? '' : escapeHtml(vars[k] ?? '')))
    .replace(/\{\{\s*(\w+)\s*\}\}/g, (_m, k: string) => escapeHtml(vars[k] ?? ''));
}

/** Store-provided templates are untrusted: allow basic formatting only (no scripts, handlers, iframes, remote images). */
export function sanitizeTemplate(html: string): string {
  return sanitizeHtml(html, {
    allowedTags: ['h1', 'h2', 'h3', 'h4', 'p', 'br', 'strong', 'b', 'em', 'i', 'u', 'ul', 'ol', 'li', 'table', 'thead', 'tbody', 'tr', 'th', 'td', 'hr', 'div', 'span'],
    allowedAttributes: { '*': ['dir'], td: ['colspan'], th: ['colspan'] },
    disallowedTagsMode: 'discard',
  });
}

export const sha256Hex = (s: string | Buffer) => createHash('sha256').update(s).digest('hex');

/** Minimal HTML → plain text lines for the text-based PDF renderer. */
export function htmlToLines(html: string): string[] {
  const text = html
    .replace(/<\/(h[1-6]|p|div|tr|li|table)>/gi, '\n')
    .replace(/<br\s*\/?>/gi, '\n')
    .replace(/<\/t[dh]>/gi, '  |  ')
    .replace(/<li[^>]*>/gi, '• ')
    .replace(/<[^>]+>/g, '')
    .replace(/&nbsp;/g, ' ').replace(/&lt;/g, '<').replace(/&gt;/g, '>').replace(/&quot;/g, '"').replace(/&#39;/g, "'").replace(/&amp;/g, '&');
  return text.split('\n').map((l) => l.replace(/\s+\|\s+$/, '').trim());
}
