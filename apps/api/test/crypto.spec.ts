import { ConfigService } from '@nestjs/config';
import { durationToMs } from '../src/common/config/env';
import { FieldCryptoService } from '../src/common/crypto/field-crypto.service';

const svc = new FieldCryptoService(new ConfigService({ FIELD_ENCRYPTION_KEY: 'a'.repeat(64) }) as any);

describe('FieldCryptoService', () => {
  it('round-trips and uses a random IV', () => {
    const a = svc.encrypt('9871234567');
    expect(a).not.toContain('9871234567');
    expect(svc.decrypt(a)).toBe('9871234567');
    expect(svc.encrypt('9871234567')).not.toBe(a);
  });
  it('detects tampering', () => {
    const parts = svc.encrypt('secret').split(':');
    parts[3] = Buffer.from('xxxxxx').toString('base64');
    expect(() => svc.decrypt(parts.join(':'))).toThrow();
  });
  it('masks', () => {
    expect(FieldCryptoService.mask('9871234567')).toBe('*******567');
  });
});

describe('durationToMs', () => {
  it('parses', () => {
    expect(durationToMs('15m')).toBe(900_000);
    expect(durationToMs('30d')).toBe(2_592_000_000);
    expect(() => durationToMs('abc')).toThrow();
  });
});
