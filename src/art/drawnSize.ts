/*
 * The size at which a picture is drawn, whatever size it says of itself, and the size of a photo that is not
 * drawn at all.
 *
 * A picture of any type says its own size, and a few bytes may say tens of thousands of pixels a side. A canvas
 * or a texture of that size is gigabytes, so whoever makes one of a picture asks here first. A picture that is
 * drawn from outlines costs what it is drawn at. A photo costs what it says: a browser decodes it whole to draw
 * it at any size, so one that says too many pixels is not handed to a browser.
 */

/** The longest side, in pixels, at which a picture is handed to the graphics card or drawn for an export. */
export const MOST_SIDE = 4096

/**
 * A picture's own size where neither side is longer than the longest side, else the size within it, its sides in
 * proportion. A side that is no number of pixels, or one without an end, is drawn at nothing.
 */
export function drawnSize(width: number, height: number): { width: number; height: number } {
  if (!Number.isFinite(width) || !Number.isFinite(height)) return { width: 0, height: 0 }
  const longer = Math.max(width, height)
  if (longer <= MOST_SIDE) return { width, height }
  return { width: Math.max(1, Math.round((width * MOST_SIDE) / longer)), height: Math.max(1, Math.round((height * MOST_SIDE) / longer)) }
}

/** The most pixels of a photo that is drawn: a browser holds four bytes for each while it draws, however small the file is. */
export const MOST_PIXELS = 120_000_000

/** The most pixels of the picture of an image shape that is drawn: a square of the longest side, which holds the largest picture that the app itself keeps. */
export const MOST_PIXELS_OF_A_SHAPE = MOST_SIDE * MOST_SIDE

/** The most pixels of a picture of a sticky note that is drawn: 2,048 by 2,048. A stage draws dozens of them at once, a texture each. */
export const MOST_PIXELS_OF_A_NOTE = 4_194_304

/** True for the size of a photo of more than `most` pixels, and for one whose pixels cannot be counted. */
export function tooManyPixels({ width, height }: { width: number; height: number }, most = MOST_PIXELS): boolean {
  return !(width * height <= most)
}
