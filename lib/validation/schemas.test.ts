import { describe, expect, it } from 'vitest';
import { publicQuoteSchema } from './public-quote';

const valid = {
  businessSlug: 'acme-detailing', serviceName: 'Full detail', firstName: 'Jordan', lastName: 'Lee', email: 'jordan@example.com',
  phone: '(555) 014-8820', year: '2021', makeModel: 'Porsche Macan', vehicleType: 'SUV', consent: 'true',
};
const firstError = (change: Record<string, unknown>) => publicQuoteSchema.safeParse({ ...valid, ...change }).error?.issues[0]?.message;

describe('public lead form', () => {
  it('accepts a complete request', () => {
    expect(publicQuoteSchema.parse(valid)).toMatchObject({ year: 2021, condition: '' });
  });

  // Customers read these messages, so a library upgrade must not replace them with technical ones.
  it('explains problems in plain words', () => {
    expect(firstError({ firstName: null })).toBe('Enter your first name.');
    expect(firstError({ email: 'nope' })).toBe('Enter a valid email address.');
    expect(firstError({ year: 'abc' })).toBe('Enter the vehicle year.');
    expect(firstError({ vehicleType: 'Boat' })).toBe('Select a vehicle type.');
    expect(firstError({ consent: 'false' })).toBe('Please accept the privacy and terms notice.');
  });
});
