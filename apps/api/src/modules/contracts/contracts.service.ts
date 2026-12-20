import { BadRequestException, ConflictException, Injectable, NotFoundException, OnModuleInit } from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import { Role } from '@prisma/client';
import { randomUUID } from 'crypto';
import { filsToDecimalString, toFils, type SignContractInput } from '@rentgo/shared';
import { FieldCryptoService } from '../../common/crypto/field-crypto.service';
import { PrismaService } from '../../common/prisma/prisma.service';
import { StorageService } from '../../common/storage/storage.service';
import { DEFAULT_TEMPLATE_AR, DEFAULT_TEMPLATE_EN, LEGAL_NOTICE } from './default-templates';
import { PdfService, PdfSignature } from './pdf.service';
import { escapeHtml, renderTemplate, sanitizeTemplate, sha256Hex } from './render';

export interface SignMeta { ip: string; userAgent: string }

const wrapDoc = (html: string, lang: string) =>
  `<div class="contract" lang="${lang}" dir="${lang === 'ar' ? 'rtl' : 'ltr'}">${html}</div>`;

const money = (fils: number | string, cur = 'JOD') => `${(Number(fils) / 1000).toFixed(3)} ${cur}`;

@Injectable()
export class ContractsService implements OnModuleInit {
  constructor(
    private readonly prisma: PrismaService,
    private readonly crypto: FieldCryptoService,
    private readonly storage: StorageService,
    private readonly pdf: PdfService,
    private readonly config: ConfigService,
  ) {}

  /** Make sure an active default template exists for each language. */
  async onModuleInit() {
    for (const [language, bodyHtml] of [['en', DEFAULT_TEMPLATE_EN], ['ar', DEFAULT_TEMPLATE_AR]] as const) {
      if (!(await this.prisma.contractTemplate.count({ where: { language } }))) {
        await this.prisma.contractTemplate.create({ data: { language, version: 1, bodyHtml, active: true, governingLaw: this.config.get('GOVERNING_LAW', 'Jordan') } });
      }
    }
  }

  /** Create the contract for a booking (idempotent). The text and its hash are frozen from this moment. */
  async generateForBooking(bookingId: string) {
    const existing = await this.prisma.contract.findUnique({ where: { bookingId } });
    if (existing) return existing;

    const b = await this.prisma.booking.findUnique({
      where: { id: bookingId },
      include: {
        customer: { include: { customerProfile: true } },
        store: true,
        car: true,
        priceBreakdown: true,
        allowedArea: true,
      },
    });
    if (!b || !b.priceBreakdown) throw new NotFoundException('Booking not found');

    const language = b.customer.locale === 'ar' ? 'ar' : 'en';
    const cur = b.priceBreakdown.currency;
    const snapshot = b.allowedPolygon as { label?: string } | null;
    const p = b.customer.customerProfile;
    const policy = (b.store.cancellationPolicy as { hoursBefore: number; refundPercent: number }[] | null) ?? [
      { hoursBefore: 48, refundPercent: 100 }, { hoursBefore: 24, refundPercent: 50 }, { hoursBefore: 0, refundPercent: 0 },
    ];
    const bd = b.priceBreakdown;
    const dailyFils = toFils(Number((await this.prisma.carPricing.findUnique({ where: { carId: b.carId } }))?.pricePerDay ?? 0));
    const fmt = (d: Date) => d.toISOString().replace('T', ' ').slice(0, 16) + ' UTC';
    const L = language === 'ar';

    const rows: [string, string][] = [
      [L ? 'الإيجار' : 'Rental', money(toFils(bd.subtotal.toString()), cur)],
      [L ? 'الخصم' : 'Discount', `- ${money(toFils(bd.discountTotal.toString()), cur)}`],
      [L ? `الضريبة (${bd.taxPercent}%)` : `Tax (${bd.taxPercent}%)`, money(toFils(bd.taxAmount.toString()), cur)],
      [L ? 'رسوم التوصيل' : 'Delivery fee', money(toFils(bd.deliveryFee.toString()), cur)],
      [L ? 'الإجمالي' : 'Total', money(toFils(bd.total.toString()), cur)],
      [L ? 'تأمين مسترد' : 'Refundable deposit', money(toFils(bd.depositAmount.toString()), cur)],
      [L ? 'الإجمالي مع التأمين المسترد' : 'Total including deposit', money(toFils(bd.total.add(bd.depositAmount).toString()), cur)],
    ];
    const priceTable = `<table border="1" cellpadding="4" style="border-collapse:collapse;width:100%">${rows
      .map(([k, v]) => `<tr><td>${escapeHtml(k)}</td><td>${escapeHtml(v)}</td></tr>`).join('')}</table>`;

    const vars: Record<string, string> = {
      booking_ref: b.reference,
      date: fmt(new Date()),
      lessor_name: b.store.name, lessor_cr: b.store.commercialRegNumber, lessor_phone: b.store.phone, lessor_address: `${b.store.address}, ${b.store.city}`,
      lessee_name: b.customer.fullName,
      lessee_id: p?.nationalIdEnc ? this.crypto.decrypt(p.nationalIdEnc) : '',
      lessee_license: p?.licenseNumberEnc ? this.crypto.decrypt(p.licenseNumberEnc) : '',
      lessee_license_expiry: p?.licenseExpiry ? p.licenseExpiry.toISOString().slice(0, 10) : '',
      lessee_phone: b.customer.phone ?? '', lessee_email: b.customer.email ?? '',
      car_desc: `${b.car.brand} ${b.car.model} ${b.car.year}`, car_plate: b.car.plateNumber, car_color: b.car.color,
      start: fmt(b.startAt), end: fmt(b.endAt),
      pickup_terms: b.handoverMethod === 'DELIVERY' ? `${L ? 'التوصيل إلى' : 'delivery to'} ${b.deliveryAddress ?? `${b.deliveryLat?.toFixed(5)}, ${b.deliveryLng?.toFixed(5)}`}` : `${L ? 'الاستلام من' : 'pick-up at'} ${b.store.address}`,
      return_terms: b.returnMethod === 'PICKUP_FROM_CUSTOMER' ? `${L ? 'الاستلام من المستأجر في' : 'collection from the Lessee at'} ${b.returnAddress ?? `${b.returnLat?.toFixed(5)}, ${b.returnLng?.toFixed(5)}`}` : `${L ? 'الإرجاع إلى' : 'return to'} ${b.store.address}`,
      area: snapshot?.label ?? b.allowedArea?.nameEn ?? '',
      price_table: priceTable,
      deposit: filsToDecimalString(toFils(bd.depositAmount.toString())), currency: cur,
      mileage_policy: b.car.mileagePolicy ?? (b.car.dailyKmLimit ? `${b.car.dailyKmLimit} km/day${b.car.extraKmFee ? `, ${b.car.extraKmFee} ${cur}/extra km` : ''}` : L ? 'مفتوح' : 'unlimited'),
      fuel_policy: L ? 'تُرجع المركبة بنفس مستوى الوقود المسجل في صور التسليم، وإلا يتحمل المستأجِر كلفة التعبئة بسعر السوق.' : 'return with the same fuel level shown in the handover photographs; otherwise the Lessee pays the refuelling cost at market price.',
      insurance: b.car.insuranceInfo ?? (L ? 'المركبة مؤمَّنة وفق التأمين الإلزامي. قيمة التحمّل التأميني على المستأجِر محددة في بند الأضرار.' : 'The Vehicle carries the mandatory insurance. The Lessee bears the excess as described in the damage clauses below.'),
      late_fee: L
        ? `يُحتسب التأخير بعد مهلة ٦٠ دقيقة بنسبة ١/٢٤ من سعر اليوم (${money(Math.round(dailyFils / 24), cur)}) عن كل ساعة، وبحد أقصى سعر يوم كامل لكل ٢٤ ساعة.`
        : `After a 60-minute grace period, late return is charged pro rata at 1/24 of the daily rate (${money(Math.round(dailyFils / 24), cur)}) per hour, up to one full daily rate per 24 hours.`,
      cancellation_policy: [...policy].sort((a, c) => c.hoursBefore - a.hoursBefore)
        .map((t) => (L ? `قبل ${t.hoursBefore} ساعة أو أكثر من الاستلام: استرداد ${t.refundPercent}%` : `${t.hoursBefore}+ hours before pick-up: ${t.refundPercent}% refund`)).join(' — '),
      tracking_interval: String(this.config.get('TRACKING_INTERVAL_SECONDS', 120)),
      retention_days: String(this.config.get('LOCATION_RETENTION_DAYS', 90)),
      governing_law: this.config.get('GOVERNING_LAW', 'Jordan'),
    };

    // Which text? Store's own template (sanitized) or the active platform default.
    let source: 'PLATFORM_DEFAULT' | 'STORE_TEMPLATE' | 'STORE_PDF' = b.store.contractSource;
    let body: string;
    let templateId: string | null = null;
    if (source === 'STORE_TEMPLATE' && b.store.contractTemplateHtml) {
      body = sanitizeTemplate(b.store.contractTemplateHtml);
    } else {
      if (source === 'STORE_TEMPLATE') source = 'PLATFORM_DEFAULT';
      const tpl = await this.prisma.contractTemplate.findFirst({ where: { language, active: true }, orderBy: { version: 'desc' } });
      if (!tpl) throw new NotFoundException('No active contract template');
      body = tpl.bodyHtml;
      templateId = tpl.id;
    }

    let attachmentKey: string | null = null;
    let attachmentSha: string | null = null;
    if (source === 'STORE_PDF') {
      if (b.store.contractPdfKey) {
        attachmentKey = b.store.contractPdfKey;
        attachmentSha = sha256Hex(await this.storage.get(attachmentKey));
      } else source = 'PLATFORM_DEFAULT';
    }

    const html = wrapDoc(renderTemplate(body, vars, new Set(['price_table'])), language);
    return this.prisma.contract.create({
      data: { bookingId, templateId, source, renderedHtml: html, contentHash: sha256Hex(html + (attachmentSha ?? '')), attachmentKey, attachmentSha256: attachmentSha, language },
    });
  }

  async view(bookingId: string, userId: string, role: Role) {
    await this.assertParty(bookingId, userId, role);
    const c = await this.prisma.contract.findUnique({ where: { bookingId }, include: { signatures: { orderBy: { signedAt: 'asc' } } } });
    if (!c) throw new NotFoundException('Contract not found');
    return {
      id: c.id, language: c.language, source: c.source, html: c.renderedHtml, contentHash: c.contentHash,
      attachmentUrl: c.attachmentKey ? await this.storage.signedUrl(c.attachmentKey, 900) : null,
      pdfUrl: c.pdfKey ? await this.storage.signedUrl(c.pdfKey, 900) : null,
      signatures: c.signatures.map((s) => ({ role: s.signerRole, typedName: s.typedName, signedAt: s.signedAt })),
      customerSigned: c.signatures.some((s) => s.signerRole === 'CUSTOMER'),
      ownerSigned: c.signatures.some((s) => s.signerRole === 'RENTAL_OWNER'),
    };
  }

  async sign(bookingId: string, customerId: string, dto: SignContractInput, meta: SignMeta) {
    const b = await this.prisma.booking.findFirst({ where: { id: bookingId, customerId }, include: { customer: { select: { fullName: true } } } });
    if (!b) throw new NotFoundException('Booking not found');
    if (b.status !== 'PENDING_PAYMENT') throw new BadRequestException('This contract can no longer be signed');
    const c = await this.prisma.contract.findUnique({ where: { bookingId }, include: { signatures: true } });
    if (!c) throw new NotFoundException('Contract not found');
    if (c.signatures.some((s) => s.signerRole === 'CUSTOMER')) throw new ConflictException('Already signed');
    if (dto.contentHash !== c.contentHash) throw new ConflictException('The contract changed; reload and read it again');
    if (norm(dto.typedName) !== norm(b.customer.fullName)) throw new BadRequestException('Typed name must match your registered name');

    const png = Buffer.from(dto.signatureImage.split(',')[1]!, 'base64');
    if (png.length < 50 || png.length > 300_000 || png.subarray(1, 4).toString() !== 'PNG') throw new BadRequestException('Invalid signature image');
    const key = `contracts/${bookingId}/sig-customer-${randomUUID()}.png`;
    await this.storage.put(key, png, 'image/png');
    await this.prisma.contractSignature.create({
      data: {
        contractId: c.id, signerId: customerId, signerRole: 'CUSTOMER', typedName: dto.typedName.trim(), signatureImageKey: key,
        contentHash: c.contentHash, readToEnd: true, ip: meta.ip, userAgent: meta.userAgent.slice(0, 250), deviceInfo: dto.deviceInfo as never,
      },
    });
    await this.buildPdf(bookingId);
    return this.view(bookingId, customerId, 'CUSTOMER');
  }

  /** Called when the store accepts the booking: the owner counter-signs the same hash. */
  async ownerCountersign(bookingId: string, owner: { id: string; fullName: string }, meta: SignMeta) {
    const c = await this.prisma.contract.findUnique({ where: { bookingId }, include: { signatures: true } });
    if (!c) throw new NotFoundException('Contract not found');
    if (c.signatures.some((s) => s.signerRole === 'RENTAL_OWNER')) return;
    await this.prisma.contractSignature.create({
      data: { contractId: c.id, signerId: owner.id, signerRole: 'RENTAL_OWNER', typedName: owner.fullName, contentHash: c.contentHash, readToEnd: true, ip: meta.ip, userAgent: meta.userAgent.slice(0, 250) },
    });
    await this.buildPdf(bookingId);
  }

  async isCustomerSigned(bookingId: string) {
    return (await this.prisma.contractSignature.count({ where: { contract: { bookingId }, signerRole: 'CUSTOMER' } })) > 0;
  }

  async pdfUrl(bookingId: string, userId: string, role: Role) {
    await this.assertParty(bookingId, userId, role);
    const c = await this.prisma.contract.findUnique({ where: { bookingId } });
    if (!c?.pdfKey) throw new NotFoundException('The PDF is available after the contract is signed');
    return { url: await this.storage.signedUrl(c.pdfKey, 900) };
  }

  private async buildPdf(bookingId: string) {
    const c = await this.prisma.contract.findUniqueOrThrow({ where: { bookingId }, include: { signatures: { orderBy: { signedAt: 'asc' } }, booking: { select: { reference: true } } } });
    const sigs: PdfSignature[] = await Promise.all(
      c.signatures.map(async (s) => ({
        role: s.signerRole === 'CUSTOMER' ? 'Lessee' : 'Lessor', typedName: s.typedName, signedAt: s.signedAt, ip: s.ip,
        image: s.signatureImageKey ? await this.storage.get(s.signatureImageKey) : null,
      })),
    );
    const buf = await this.pdf.render(`Rental Agreement ${c.booking.reference}`, c.renderedHtml, sigs, {
      rtl: c.language === 'ar', footer: `Contract ${c.booking.reference} - SHA-256 ${c.contentHash.slice(0, 16)}...`,
    });
    const key = `contracts/${bookingId}/contract-${randomUUID()}.pdf`;
    await this.storage.put(key, buf, 'application/pdf');
    if (c.pdfKey) await this.storage.delete(c.pdfKey);
    await this.prisma.contract.update({ where: { id: c.id }, data: { pdfKey: key } });
  }

  private async assertParty(bookingId: string, userId: string, role: Role) {
    const b = await this.prisma.booking.findUnique({ where: { id: bookingId }, select: { customerId: true, store: { select: { ownerId: true } } } });
    if (!b) throw new NotFoundException('Booking not found');
    if (role !== 'PLATFORM_ADMIN' && b.customerId !== userId && b.store.ownerId !== userId) throw new NotFoundException('Booking not found');
  }

  // ───────── admin: template versions ─────────

  legalNotice() {
    return LEGAL_NOTICE;
  }
}

const norm = (s: string) => s.normalize('NFKC').trim().replace(/\s+/g, ' ').toLowerCase();
