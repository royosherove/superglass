/**
 * A length that follows its letters, as the sheets write it: the px it has at the usual text size over the usual
 * letter, as ONE number of six significant digits at the most, rounded up. `max-width: 104.616em` is a bar of
 * 1360 px at a letter of 13 px; `line-height: 1.33334` is a line of 16 px at a letter of 12.
 *
 * Why not the sum itself (`calc(1360em / 13)`): the build works a sum out and writes it with six digits, rounded
 * to the nearest. 104.615em is a hair UNDER 1360 px, and a line of `calc(20em / 13)` was laid 19.98 px high on
 * the built page where the development page laid 20. A number of six digits is written by the build as it
 * stands, and rounded up it reaches its px on both pages: the hair it is over is less than the sixty-fourth of
 * a px a browser lays by, so at the usual size a line is exactly as high as it was.
 */

const DIGITS = 6

/** What a division of two whole numbers may be off by: a sum that comes out whole must not be rounded up for it. */
const NOISE = 1e-6

/** The number of letters that a length of whole px is at the usual size, as a sheet writes it. */
export function lettersFor(px: number, letter: number): string {
  const exact = px / letter
  const decimals = Math.max(0, DIGITS - 1 - Math.floor(Math.log10(exact)))
  return String(Number((Math.ceil(exact * 10 ** decimals - NOISE) / 10 ** decimals).toFixed(decimals)))
}

/** The whole px that a written number of letters is at the usual size; NaN where it is not written as `lettersFor` writes it. */
export function usualPx(written: string, letter: number): number {
  const px = Math.floor(Number(written) * letter + NOISE)
  return px > 0 && lettersFor(px, letter) === written ? px : NaN
}
