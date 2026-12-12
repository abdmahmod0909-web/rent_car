import { Injectable, Logger } from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import { PDFDocument, PDFFont, rgb, StandardFonts } from 'pdf-lib';
import { htmlToLines } from './render';

export interface PdfSignature {
  role: string;
  typedName: string;
  signedAt: Date;
  ip?: string;
  image?: Buffer | null;
}

/**
 * HTML → PDF.
 *  - pdflib (default): text-based, Latin script only. Fully offline, no browser needed.
 *  - puppeteer: full HTML/CSS and Arabic shaping. Requires `pnpm add puppeteer` and PDF_RENDERER=puppeteer.
 * Arabic contracts without puppeteer fall back to an English-only PDF notice; the signed HTML record stays authoritative.
 */
@Injectable()
export class PdfService {
  private readonly log = new Logger(PdfService.name);
  constructor(private readonly config: ConfigService) {}

  async render(title: string, html: string, sigs: PdfSignature[], opts: { rtl?: boolean; footer?: string } = {}): Promise<Buffer> {
    if (this.config.get('PDF_RENDERER') === 'puppeteer') {
      try {
        return await this.viaPuppeteer(html, sigs, opts);
      } catch (e) {
        this.log.warn(`Puppeteer render failed (${(e as Error).message}); falling back to pdf-lib`);
      }
    }
    return this.viaPdfLib(title, html, sigs, opts);
  }

  private async viaPuppeteer(html: string, sigs: PdfSignature[], opts: { rtl?: boolean }): Promise<Buffer> {
    const mod = 'puppeteer';
    const puppeteer = await import(/* webpackIgnore: true */ mod);
    const sigHtml = sigs.map((s) => `<div class="sig"><b>${s.role}</b>: ${s.typedName} — ${s.signedAt.toISOString()}${s.ip ? ` — IP ${s.ip}` : ''}${s.image ? `<br><img height="60" src="data:image/png;base64,${s.image.toString('base64')}">` : ''}</div>`).join('');
    const doc = `<html dir="${opts.rtl ? 'rtl' : 'ltr'}"><body style="font-family:sans-serif;font-size:12px;line-height:1.5">${html}<hr>${sigHtml}</body></html>`;
    const browser = await puppeteer.launch({ args: ['--no-sandbox'] });
    try {
      const page = await browser.newPage();
      await page.setContent(doc);
      return Buffer.from(await page.pdf({ format: 'A4', margin: { top: '20mm', bottom: '20mm', left: '15mm', right: '15mm' } }));
    } finally {
      await browser.close();
    }
  }

  private async viaPdfLib(title: string, html: string, sigs: PdfSignature[], opts: { footer?: string }): Promise<Buffer> {
    const pdf = await PDFDocument.create();
    pdf.setTitle(title);
    const font = await pdf.embedFont(StandardFonts.Helvetica);
    const bold = await pdf.embedFont(StandardFonts.HelveticaBold);
    const W = 595, H = 842, M = 50, SIZE = 10, LEAD = 14;
    let page = pdf.addPage([W, H]);
    let y = H - M;
    const ensure = (h: number) => {
      if (y - h < M) { page = pdf.addPage([W, H]); y = H - M; }
    };
    const draw = (text: string, f: PDFFont, size: number) => {
      for (const line of wrap(text, f, size, W - 2 * M)) {
        ensure(LEAD);
        page.drawText(line, { x: M, y, size, font: f, color: rgb(0, 0, 0) });
        y -= size + 4;
      }
    };
    const hasNonLatin = /[^\u0000-ÿ]/.test(html);
    if (hasNonLatin) draw('Note: this PDF contains Latin text only. The full signed Arabic text is stored in the Rentee app.', bold, 9);
    for (const raw of htmlToLines(html)) {
      if (!raw) { y -= 6; continue; }
      const isHeading = /^\d+\.\s/.test(raw) || raw === raw.toUpperCase();
      draw(winAnsi(raw), isHeading ? bold : font, isHeading ? 11 : SIZE);
    }
    ensure(40);
    y -= 10;
    draw('SIGNATURES', bold, 11);
    for (const s of sigs) {
      ensure(90);
      draw(winAnsi(`${s.role}: ${s.typedName}  -  ${s.signedAt.toISOString()}${s.ip ? `  -  IP ${s.ip}` : ''}`), font, SIZE);
      if (s.image) {
        try {
          const img = await pdf.embedPng(s.image);
          const h = 50, w = (img.width / img.height) * h;
          ensure(h + 10);
          page.drawImage(img, { x: M, y: y - h, width: Math.min(w, 200), height: h });
          y -= h + 10;
        } catch { /* ignore a corrupt signature image; the typed name and timestamp are still printed */ }
      }
    }
    if (opts.footer) {
      pdf.getPages().forEach((p, i) => p.drawText(winAnsi(`${opts.footer}  -  page ${i + 1}/${pdf.getPageCount()}`), { x: M, y: 25, size: 7, font, color: rgb(0.4, 0.4, 0.4) }));
    }
    return Buffer.from(await pdf.save());
  }
}

/** Standard PDF fonts only support WinAnsi (Latin-1) – replace everything else. */
const winAnsi = (s: string) => s.replace(/[^ -~ -ÿ]/g, '?');

function wrap(text: string, font: PDFFont, size: number, max: number): string[] {
  const out: string[] = [];
  let line = '';
  for (const word of text.split(' ')) {
    const t = line ? `${line} ${word}` : word;
    if (font.widthOfTextAtSize(t, size) > max && line) { out.push(line); line = word; } else line = t;
  }
  if (line) out.push(line);
  return out;
}
