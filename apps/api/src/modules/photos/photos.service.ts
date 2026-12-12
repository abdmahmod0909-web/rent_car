import { BadRequestException, ConflictException, ForbiddenException, Injectable, Logger } from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import { createHmac, randomUUID, timingSafeEqual } from 'crypto';
import sharp from 'sharp';
import { PHOTO_ANGLES } from '@rentgo/shared';
import { PrismaService } from '../../common/prisma/prisma.service';
import { requireFile } from '../../common/storage/file-type';
import { StorageService } from '../../common/storage/storage.service';
import { BookingsService } from '../bookings/bookings.service';

const MAX_CLOCK_SKEW_MS = 3 * 60_000; // a "live" photo must be taken within 3 minutes of upload
const TOKEN_TTL_S = 300;
const MIN_WIDTH = 480;

type Phase = 'HANDOVER' | 'RETURN';

@Injectable()
export class PhotosService {
  private readonly log = new Logger(PhotosService.name);
  private readonly secret: string;

  constructor(
    private readonly prisma: PrismaService,
    private readonly storage: StorageService,
    private readonly bookings: BookingsService,
    config: ConfigService,
  ) {
    this.secret = config.getOrThrow<string>('JWT_SECRET');
  }

  /**
   * The app asks for a short-lived capture token right before opening the live camera. Uploads without a valid token
   * (e.g. a gallery picker or a replayed old request) are refused. Combined with the capturedAt freshness check this makes
   * "live camera only" enforceable on the server as far as a server can: a determined attacker with a rooted device could
   * still feed the camera, which is why the hash, GPS and timestamp are stored for later review in disputes.
   */
  async captureToken(bookingId: string, userId: string, role: 'CUSTOMER' | 'PLATFORM_ADMIN' | 'RENTAL_OWNER') {
    await this.bookings.actorKind(bookingId, { id: userId, role });
    const exp = Math.floor(Date.now() / 1000) + TOKEN_TTL_S;
    return { token: `${exp}.${this.sign(bookingId, userId, exp)}`, expiresIn: TOKEN_TTL_S };
  }

  private sign(bookingId: string, userId: string, exp: number) {
    return createHmac('sha256', this.secret).update(`capture:${bookingId}:${userId}:${exp}`).digest('hex');
  }

  private checkToken(token: string, bookingId: string, userId: string) {
    const [exp, sig] = token.split('.');
    const e = Number(exp);
    if (!sig || !Number.isFinite(e) || e < Date.now() / 1000) throw new ForbiddenException('Capture session expired; open the camera again');
    const a = Buffer.from(sig), b = Buffer.from(this.sign(bookingId, userId, e));
    if (a.length !== b.length || !timingSafeEqual(a, b)) throw new ForbiddenException('Invalid capture session');
  }

  async upload(
    bookingId: string, user: { id: string; role: 'CUSTOMER' | 'RENTAL_OWNER' | 'PLATFORM_ADMIN' }, file: Express.Multer.File | undefined,
    meta: { angle: string; phase: string; captureToken: string; capturedAt: Date; lat?: number; lng?: number },
  ) {
    const kind = await this.bookings.actorKind(bookingId, user);
    if (kind !== 'CUSTOMER' && kind !== 'OWNER') throw new ForbiddenException();
    const takenBy = kind === 'CUSTOMER' ? 'CUSTOMER' : 'STORE';
    if (!(PHOTO_ANGLES as readonly string[]).includes(meta.angle)) throw new BadRequestException('Invalid angle');
    const phase = meta.phase as Phase;
    if (phase !== 'HANDOVER' && phase !== 'RETURN') throw new BadRequestException('Invalid phase');

    const b = await this.prisma.booking.findUniqueOrThrow({ where: { id: bookingId } });
    const okStatus = phase === 'HANDOVER' ? ['CONFIRMED', 'OUT_FOR_DELIVERY'] : ['ACTIVE'];
    if (!okStatus.includes(b.status)) throw new ConflictException(`${phase} photos can only be taken while the booking is ${okStatus.join(' or ')}`);

    this.checkToken(meta.captureToken, bookingId, user.id);
    if (Math.abs(Date.now() - meta.capturedAt.getTime()) > MAX_CLOCK_SKEW_MS) throw new BadRequestException('The photo was not taken just now. Use the live camera.');

    const f = requireFile(file, 'image');
    const originalSha = (await import('crypto')).createHash('sha256').update(f.buffer).digest('hex');
    const stamped = await this.stamp(f.buffer, `${b.reference}  ${meta.angle}  ${phase}  ${takenBy}`, `${meta.capturedAt.toISOString().replace('T', ' ').slice(0, 19)} UTC${meta.lat != null && meta.lng != null ? `  GPS ${meta.lat.toFixed(5)}, ${meta.lng.toFixed(5)}` : ''}`);
    const sha = (await import('crypto')).createHash('sha256').update(stamped).digest('hex');
    const key = `bookings/${bookingId}/${phase.toLowerCase()}/${takenBy.toLowerCase()}-${meta.angle.toLowerCase()}-${randomUUID()}.jpg`;
    await this.storage.put(key, stamped, 'image/jpeg');

    const where = { bookingId_phase_takenBy_angle: { bookingId, phase, takenBy: takenBy as 'CUSTOMER' | 'STORE', angle: meta.angle as never } };
    const prev = await this.prisma.conditionPhoto.findUnique({ where });
    const data = { fileKey: key, sha256: sha, originalSha256: originalSha, lat: meta.lat, lng: meta.lng, capturedAt: meta.capturedAt, uploaderId: user.id };
    await this.prisma.conditionPhoto.upsert({ where, create: { bookingId, phase, takenBy: takenBy as never, angle: meta.angle as never, ...data }, update: data });
    if (prev) await this.storage.delete(prev.fileKey); // a retake replaces the earlier shot
    return this.status(bookingId, user);
  }

  /** Burn booking, angle, timestamp and GPS into the image so a screenshot or forwarded copy still carries its evidence. */
  private async stamp(input: Buffer, line1: string, line2: string): Promise<Buffer> {
    const img = sharp(input, { failOn: 'error' }).rotate(); // apply EXIF orientation
    const m = await img.metadata().catch(() => null);
    if (!m?.width || !m.height) throw new BadRequestException('Unreadable image');
    if (m.width < MIN_WIDTH) throw new BadRequestException(`Photo is too small (min ${MIN_WIDTH}px wide)`);
    const width = Math.min(m.width, 1920);
    const resized = await img.resize({ width, withoutEnlargement: true }).toBuffer({ resolveWithObject: true });
    const w = resized.info.width, h = resized.info.height;
    const fs = Math.max(14, Math.round(w / 45));
    const bandH = fs * 3 + 8;
    const esc = (s: string) => s.replace(/[&<>"']/g, (c) => `&#${c.charCodeAt(0)};`);
    const svg = `<svg xmlns="http://www.w3.org/2000/svg" width="${w}" height="${bandH}"><rect width="100%" height="100%" fill="black" fill-opacity="0.65"/>
<text x="${fs / 2}" y="${fs * 1.3}" font-family="DejaVu Sans, Arial, sans-serif" font-size="${fs}" fill="#fff">${esc(line1)}</text>
<text x="${fs / 2}" y="${fs * 2.6}" font-family="DejaVu Sans, Arial, sans-serif" font-size="${fs}" fill="#ffd54f">${esc(line2)}</text></svg>`;
    try {
      return await sharp(resized.data).composite([{ input: Buffer.from(svg), top: h - bandH, left: 0 }]).jpeg({ quality: 85 }).toBuffer();
    } catch (e) {
      this.log.warn(`Stamping failed (${(e as Error).message}); storing unstamped image`);
      return sharp(resized.data).jpeg({ quality: 85 }).toBuffer();
    }
  }

  /** Everything both parties may see, grouped for the before/after comparison view. */
  async status(bookingId: string, user: { id: string; role: 'CUSTOMER' | 'RENTAL_OWNER' | 'PLATFORM_ADMIN' }) {
    await this.bookings.actorKind(bookingId, user);
    const rows = await this.prisma.conditionPhoto.findMany({ where: { bookingId }, orderBy: { capturedAt: 'asc' } });
    const out: Record<string, Record<string, Record<string, unknown>>> = { HANDOVER: { CUSTOMER: {}, STORE: {} }, RETURN: { CUSTOMER: {}, STORE: {} } };
    for (const r of rows) {
      out[r.phase]![r.takenBy]![r.angle] = { id: r.id, url: await this.storage.signedUrl(r.fileKey, 900), sha256: r.sha256, capturedAt: r.capturedAt, lat: r.lat, lng: r.lng };
    }
    const complete = (ph: string, who: string) => PHOTO_ANGLES.every((a) => out[ph]![who]![a]);
    return {
      photos: out,
      required: PHOTO_ANGLES,
      complete: { handoverCustomer: complete('HANDOVER', 'CUSTOMER'), handoverStore: complete('HANDOVER', 'STORE'), returnCustomer: complete('RETURN', 'CUSTOMER'), returnStore: complete('RETURN', 'STORE') },
    };
  }
}
