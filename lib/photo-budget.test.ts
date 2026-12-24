import { describe, expect, it } from 'vitest';
import { fitPhoto, MAX_UPLOAD_BYTES, photoBudget } from './photo-budget';

const blob = (size: number) => new Blob([new Uint8Array(size)]);

describe('photo upload budget', () => {
  it('keeps eight photos under the 4.5 MB platform limit', () => {
    expect(photoBudget(8) * 8).toBeLessThanOrEqual(MAX_UPLOAD_BYTES);
    expect(MAX_UPLOAD_BYTES).toBeLessThan(4.5 * 1000 * 1000);
  });

  it('keeps the best quality that fits', async () => {
    const tried: number[] = [];
    const result = await fitPhoto(500, async (side) => { tried.push(side); return blob(side > 1300 ? 900 : 400); });
    expect(result?.size).toBe(400);
    expect(tried).toEqual([1800, 1600, 1280]);
  });

  it('returns null instead of an oversized photo', async () => {
    expect(await fitPhoto(10, async () => blob(100))).toBeNull();
  });
});
