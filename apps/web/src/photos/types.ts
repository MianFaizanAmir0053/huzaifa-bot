// The workers' page, its photos and its sizes: what it lists and what saving answers.

export type PhotoProduct = {
  id: string;
  sku: string;
  name: string;
  category: string;
  color: string | null;
  pricePkr: number;
  // Real photos only: a "photo coming soon" picture doesn't count.
  photos: number;
  // The first real photo.
  image: string | null;
};

// A product with one piece left, whose size nobody had recorded.
export type SizeProduct = Omit<PhotoProduct, "photos"> & {
  // The sizes that such a piece usually comes in.
  sizes: string[];
  // The one that was noted for it.
  noted: string | null;
};
// As long as the admin's own sizes may be.
export const MAX_SIZE_LENGTH = 30;

export type PhotoPicks = {
  products: PhotoProduct[];
  total: number;
  closest: boolean;
  corrected: string | null;
  // Products with a real photo, out of all of them.
  done: number;
  all: number;
};

// What the person sending the photo or the size may be told.
export class PhotoError extends Error {}

export type SavedPhoto = { imageId: string; added: boolean };

export const PICKS_PER_PAGE = 30;
export const MAX_PICKS = 300;
export const MAX_PHOTOS_AT_ONCE = 6;
// Phones shrink photos before sending them. A server on Vercel takes at most 4.5 MB per request.
export const PHOTO_MAX_BYTES = 4_000_000;
export const PHOTO_KEY_HEADER = "x-photo-key";
