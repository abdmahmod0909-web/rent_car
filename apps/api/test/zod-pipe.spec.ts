import { carSchema, createStoreSchema } from '@rentgo/shared';
import { ZodPipe } from '../src/common/pipes/zod.pipe';

/** The app builds its translated messages from these details. */
const issues = (schema: any, value: unknown): any[] => { try { new ZodPipe(schema).transform(value); } catch (e: any) { return e.getResponse().errors; } return []; };

it('names every wrong field, with enough detail to translate the problem', () => {
  const store = issues(createStoreSchema, { name: 'A', phone: 'abc', city: 'Amman', address: 'Main St', lat: 120, lng: 35, commercialRegNumber: null });
  expect(store).toEqual(expect.arrayContaining([
    expect.objectContaining({ path: 'name', code: 'too_small', type: 'string', minimum: 2 }),
    expect.objectContaining({ path: 'phone', message: 'Invalid phone number' }),
    expect.objectContaining({ path: 'lat', code: 'too_big', type: 'number', maximum: 90 }),
    expect.objectContaining({ path: 'commercialRegNumber', code: 'invalid_type', received: 'null' }),
  ]));
  const car = issues(carSchema, { brand: 'Kia', model: 'Rio', year: 2022, color: 'Red', plateNumber: '12-3', transmission: 'أوتوماتيك', fuelType: 'PETROL', seats: 5, status: 'متاحة', pricing: { perDay: 0 } });
  expect(car.map((i) => [i.path, i.code])).toEqual(expect.arrayContaining([['transmission', 'invalid_enum_value'], ['status', 'invalid_enum_value'], ['pricing.perDay', 'too_small']]));
});
