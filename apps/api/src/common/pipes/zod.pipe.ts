import { BadRequestException, PipeTransform } from '@nestjs/common';
import type { ZodIssue, ZodType } from 'zod';

/** `code` and the limits let the app show the problem in the user's language. */
const describe = (i: ZodIssue) => {
  const { type, received, minimum, maximum, inclusive } = i as ZodIssue & { type?: unknown; received?: unknown; minimum?: unknown; maximum?: unknown; inclusive?: unknown };
  return { path: i.path.join('.'), message: i.message, code: i.code, type, received: i.code === 'invalid_type' ? received : undefined, minimum, maximum, inclusive };
};

export class ZodPipe<T> implements PipeTransform<unknown, T> {
  constructor(private readonly schema: ZodType<T, any, any>) {}
  transform(value: unknown): T {
    const r = this.schema.safeParse(value);
    if (!r.success) {
      throw new BadRequestException({
        message: 'Validation failed',
        errors: r.error.issues.map(describe),
      });
    }
    return r.data;
  }
}
