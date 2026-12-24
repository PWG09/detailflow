/**
 * Vercel rejects requests over 4.5 MB before our code runs, so all photos of a request together
 * must stay under this size. It leaves room for the text fields.
 */
export const MAX_UPLOAD_BYTES = 4 * 1024 * 1024;

/** Largest side in pixels and JPEG quality, from best to smallest. */
const STEPS = [[1800, 0.82], [1600, 0.75], [1280, 0.7], [1024, 0.6], [800, 0.5]] as const;

export const photoBudget = (count: number) => Math.floor(MAX_UPLOAD_BYTES / Math.max(1, count));

/** Tries each step until the encoded photo fits. `encode` is passed in so this can be tested without a browser. */
export async function fitPhoto(budget: number, encode: (maxSide: number, quality: number) => Promise<Blob | null>): Promise<Blob | null> {
  for (const [maxSide, quality] of STEPS) {
    const blob = await encode(maxSide, quality);
    if (blob && blob.size <= budget) return blob;
  }
  return null;
}
