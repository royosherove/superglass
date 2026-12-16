/**
 * Advance widths of the label font (Barlow Semi Condensed, the files in `scene/fonts.ts`) for the printable
 * ASCII characters, in thousandths of the font size. Index 0 is the space (code 32), the last entry is `~`.
 *
 * They let `textFit.ts` predict how a label will wrap before the text renderer has laid it out, which
 * happens asynchronously. Read from the font files' `hmtx` tables; regenerate them if the font changes.
 * `LATIN1_ADVANCES` and `OTHER_ADVANCES` below hold the rest of what the font draws, from the same tables.
 */
export const ASCII_ADVANCES = {
  regular: [
    200, 295, 286, 634, 495, 808, 619, 141, 272, 272, 379, 468, 227, 360, 238, 395, 507, 309, 480,
    471, 505, 471, 472, 431, 478, 463, 291, 260, 468, 468, 468, 438, 791, 533, 540, 530, 544, 515,
    487, 535, 560, 240, 507, 541, 488, 623, 587, 542, 522, 516, 533, 507, 507, 559, 529, 762, 526,
    514, 476, 355, 395, 355, 432, 445, 202, 471, 492, 470, 492, 478, 326, 483, 487, 233, 227, 467,
    213, 742, 487, 490, 497, 497, 341, 437, 322, 485, 445, 659, 449, 432, 408, 313, 169, 313, 492,
  ],
  bold: [
    200, 311, 352, 651, 508, 795, 654, 169, 329, 329, 380, 462, 238, 370, 247, 444, 511, 319, 499,
    487, 544, 488, 488, 451, 490, 482, 319, 274, 462, 462, 462, 479, 786, 577, 545, 536, 547, 511,
    490, 540, 554, 246, 518, 558, 499, 631, 590, 547, 531, 527, 543, 520, 526, 554, 555, 783, 553,
    546, 485, 381, 444, 381, 448, 472, 226, 487, 505, 486, 505, 492, 342, 498, 497, 237, 235, 491,
    227, 755, 497, 503, 508, 508, 354, 457, 335, 496, 478, 698, 488, 464, 416, 360, 194, 360, 512,
  ],
  italic: [
    194, 286, 277, 615, 480, 783, 601, 137, 264, 264, 368, 454, 220, 349, 231, 383, 492, 299, 465,
    457, 490, 457, 457, 418, 464, 449, 282, 252, 454, 454, 454, 425, 768, 517, 524, 514, 527, 500,
    473, 519, 543, 233, 492, 525, 473, 604, 569, 525, 506, 501, 517, 492, 492, 542, 513, 739, 510,
    498, 462, 345, 383, 345, 419, 432, 196, 476, 477, 456, 477, 463, 316, 469, 472, 226, 220, 453,
    207, 720, 472, 475, 482, 482, 331, 424, 313, 470, 432, 640, 435, 419, 396, 304, 164, 304, 477,
  ],
  boldItalic: [
    194, 302, 342, 632, 493, 772, 634, 164, 319, 319, 369, 448, 231, 359, 239, 431, 496, 309, 484,
    473, 528, 473, 474, 438, 476, 468, 310, 266, 448, 448, 448, 465, 762, 559, 528, 520, 531, 496,
    475, 524, 538, 239, 502, 542, 484, 612, 572, 531, 515, 511, 526, 504, 511, 538, 539, 759, 536,
    529, 470, 369, 431, 369, 434, 458, 219, 489, 490, 471, 490, 477, 332, 484, 482, 230, 228, 476,
    220, 732, 482, 488, 493, 493, 344, 443, 325, 481, 463, 677, 474, 450, 404, 349, 189, 349, 497,
  ],
} as const

export type FontVariant = keyof typeof ASCII_ADVANCES

/**
 * The same at weight 600, in which the plate beside a handle says its words (`scene/handles/Readout.tsx`,
 * reckoned by `plateDrawn` of `scene/handles/metrics.ts`). No label is drawn at that weight, so it stands beside
 * the variants of a label and is none of them. A digit is as wide as every other digit.
 */
export const SEMIBOLD_ASCII_ADVANCES: readonly number[] = [
  200, 302, 315, 642, 501, 802, 635, 153, 298, 298, 380, 465, 232, 364, 242, 417, 507, 507, 507,
  507, 507, 507, 507, 507, 507, 507, 304, 266, 465, 465, 465, 456, 789, 552, 542, 533, 545, 513,
  489, 537, 557, 243, 512, 549, 493, 627, 588, 544, 526, 521, 537, 513, 516, 557, 540, 771, 538,
  528, 480, 366, 417, 366, 439, 457, 213, 478, 498, 477, 498, 484, 333, 490, 491, 235, 231, 478,
  219, 747, 491, 490, 502, 502, 342, 446, 328, 489, 460, 677, 466, 446, 412, 334, 180, 334, 501,
]

/** Font units per em of the tables above and below. */
export const UNITS_PER_EM = 1000

/**
 * The same for the Latin-1 characters: index 0 is the no-break space (code 160), the last entry is `ÿ` (255).
 * An accented letter is as wide as its base letter, which is narrower than any one width guessed for all of them:
 * guessed, a name such as "Señor Ångström" was predicted wider than it is drawn and wrapped a line early.
 */
export const LATIN1_ADVANCES = {
  regular: [
    200, 295, 470, 558, 536, 607, 169, 436, 344, 835, 307, 498, 468, 360, 443, 357, 369, 468, 292,
    296, 202, 492, 540, 213, 141, 169, 321, 498, 748, 736, 830, 438, 533, 533, 533, 533, 533, 533,
    827, 530, 515, 515, 515, 515, 240, 240, 240, 240, 593, 587, 542, 542, 542, 542, 542, 405, 593,
    559, 559, 559, 559, 514, 511, 502, 470, 470, 470, 470, 470, 470, 749, 470, 477, 477, 477, 477,
    199, 199, 199, 199, 488, 487, 483, 483, 483, 483, 483, 468, 489, 487, 487, 487, 487, 432, 485,
    432,
  ],
  bold: [
    200, 311, 486, 565, 570, 608, 194, 466, 382, 804, 311, 484, 462, 370, 439, 315, 367, 462, 305,
    303, 226, 501, 569, 230, 160, 175, 326, 484, 771, 747, 855, 479, 577, 577, 577, 577, 577, 577,
    858, 536, 511, 511, 511, 511, 246, 246, 246, 246, 588, 590, 547, 547, 547, 547, 547, 422, 584,
    554, 554, 554, 554, 546, 523, 518, 486, 486, 486, 486, 486, 486, 762, 486, 490, 490, 490, 490,
    213, 213, 213, 213, 500, 497, 496, 496, 496, 496, 496, 462, 504, 497, 497, 497, 497, 463, 496,
    463,
  ],
  italic: [
    194, 286, 456, 541, 519, 588, 164, 423, 334, 810, 298, 483, 454, 349, 429, 346, 358, 454, 284,
    288, 196, 478, 524, 206, 137, 164, 312, 483, 725, 714, 805, 425, 517, 517, 517, 517, 517, 517,
    802, 514, 500, 500, 500, 500, 233, 233, 233, 233, 575, 569, 525, 525, 525, 525, 525, 393, 575,
    542, 542, 542, 542, 498, 496, 487, 456, 456, 456, 456, 456, 456, 726, 456, 463, 463, 463, 463,
    193, 193, 193, 193, 473, 472, 468, 468, 468, 468, 468, 454, 474, 472, 472, 472, 472, 419, 470,
    419,
  ],
  boldItalic: [
    194, 302, 471, 548, 553, 590, 189, 452, 370, 780, 302, 469, 448, 359, 426, 305, 356, 448, 295,
    294, 219, 486, 552, 223, 156, 170, 316, 469, 748, 724, 829, 465, 559, 559, 559, 559, 559, 559,
    832, 520, 496, 496, 496, 496, 239, 239, 239, 239, 570, 572, 531, 531, 531, 531, 531, 410, 566,
    538, 538, 538, 538, 529, 507, 502, 472, 472, 472, 472, 472, 472, 739, 471, 475, 475, 475, 475,
    207, 207, 207, 207, 485, 482, 481, 481, 481, 481, 481, 448, 489, 482, 482, 482, 482, 449, 482,
    449,
  ],
} as const satisfies Record<FontVariant, readonly number[]>

/**
 * And for the few characters the font draws beyond Latin-1 (typographic punctuation, a handful of letters and
 * marks): the code point, then its advance in the regular, bold, italic and bold italic files.
 */
const OTHER_ADVANCES: ReadonlyArray<readonly [code: number, regular: number, bold: number, italic: number, boldItalic: number]> = [
  [305, 199, 213, 193, 207], // ı
  [338, 806, 811, 782, 786], // Œ
  [339, 766, 781, 743, 758], // œ
  [699, 155, 196, 150, 190], // ʻ
  [700, 155, 196, 150, 190], // ʼ
  [710, 269, 312, 261, 303], // ˆ
  [730, 272, 281, 264, 272], // ˚
  [732, 340, 354, 330, 343], // ˜
  [768, 0, 0, 0, 0], // combining U+0300
  [769, 0, 0, 0, 0], // combining U+0301
  [771, 0, 0, 0, 0], // combining U+0303
  [772, 0, 0, 0, 0], // combining U+0304
  [776, 0, 0, 0, 0], // combining U+0308
  [777, 0, 0, 0, 0], // combining U+0309
  [803, 0, 0, 0, 0], // combining U+0323
  [8211, 417, 428, 405, 416], // –
  [8212, 634, 626, 615, 607], // —
  [8216, 155, 196, 150, 190], // ‘
  [8217, 155, 196, 150, 190], // ’
  [8218, 600, 600, 582, 582], // ‚
  [8220, 294, 358, 285, 347], // “
  [8221, 294, 358, 285, 347], // ”
  [8222, 295, 366, 286, 355], // „
  [8226, 305, 311, 296, 302], // •
  [8230, 735, 780, 713, 757], // …
  [8242, 455, 526, 442, 510], // ′
  [8243, 338, 390, 328, 379], // ″
  [8249, 328, 313, 318, 304], // ‹
  [8250, 351, 324, 341, 314], // ›
  [8260, 227, 221, 220, 214], // ⁄
  [8364, 563, 567, 546, 550], // €
  [8482, 593, 606, 575, 588], // ™
  [8722, 468, 462, 454, 448], // −
  [8725, 497, 516, 482, 501], // ∕
]

const VARIANT_COLUMN: Record<FontVariant, 1 | 2 | 3 | 4> = { regular: 1, bold: 2, italic: 3, boldItalic: 4 }
const OTHER_BY_CODE = new Map(OTHER_ADVANCES.map((row) => [row[0], row]))

/**
 * The advance width of a character the label font has a glyph for, in thousandths of the font size; undefined
 * for a character it does not draw (see `BUNDLED_CODE_RANGES`).
 */
export function bundledAdvance(code: number, variant: FontVariant): number | undefined {
  if (code >= 32 && code <= 126) return ASCII_ADVANCES[variant][code - 32]
  if (code >= 160 && code <= 255) return LATIN1_ADVANCES[variant][code - 160]
  return OTHER_BY_CODE.get(code)?.[VARIANT_COLUMN[variant]]
}

/**
 * The characters the label font has a glyph for, as inclusive code-point ranges (the same in all four files):
 * Basic Latin, Latin-1 and a little typographic punctuation. Anything else is painted with the system's fonts
 * (see `labelText.ts` and `systemText.tsx`), never fetched. Read from the fonts' `cmap` tables.
 */
export const BUNDLED_CODE_RANGES: ReadonlyArray<readonly [number, number]> = [
  [32, 126],
  [160, 255],
  [305, 305],
  [338, 339],
  [699, 700],
  [710, 710],
  [730, 730],
  [732, 732],
  [768, 769],
  [771, 772],
  [776, 777],
  [803, 803],
  [8211, 8212],
  [8216, 8218],
  [8220, 8222],
  [8226, 8226],
  [8230, 8230],
  [8242, 8243],
  [8249, 8250],
  [8260, 8260],
  [8364, 8364],
  [8482, 8482],
  [8722, 8722],
  [8725, 8725],
]

/**
 * Width assumed for a character the label font does not draw. Such text is painted with the system's fonts,
 * whose widths this file cannot know, so this is a middle value and not a measurement: on the Mac it was
 * checked on, Greek letters average 0.60 of the font size, Cyrillic 0.56, Hebrew 0.57 and mathematical signs
 * 0.61 (single characters run from 0.4 to 0.9). Where the exact size matters, ask the text that was drawn
 * (`onSync` of `SystemText`), as a standing tag does.
 */
export const FALLBACK_ADVANCE = 600
/** Ideographs, emoji and other full-width characters fill the whole em. */
export const WIDE_ADVANCE = 1000
/**
 * Characters below the ideographs that the system's fonts draw nearly as wide as the em, as inclusive
 * code-point ranges: arrows, box-drawing characters, blocks and geometric shapes, symbols and dingbats (on the
 * same Mac they average 0.84 to 0.91 of the font size). Assumed a whole em, so a name made of them is
 * predicted a little wider than it is drawn rather than much narrower, as it was at `FALLBACK_ADVANCE`.
 */
const WIDE_SYMBOL_RANGES: ReadonlyArray<readonly [number, number]> = [
  [0x2190, 0x21ff],
  [0x2500, 0x27bf],
  [0x27f0, 0x27ff],
  [0x2900, 0x297f],
  [0x2b00, 0x2bff],
]

/** The width assumed for a character the label font does not draw, in thousandths of the font size. */
export function estimatedAdvance(code: number): number {
  if (code >= 0x2e80) return WIDE_ADVANCE
  for (const [from, to] of WIDE_SYMBOL_RANGES) {
    if (code < from) break
    if (code <= to) return WIDE_ADVANCE
  }
  return FALLBACK_ADVANCE
}
