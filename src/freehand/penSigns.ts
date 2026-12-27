/**
 * The letters of the pen: the inked signs of ASCII as strokes of the centre of a pen. They are our own drawing,
 * in the widths of the label font: a sign is drawn inside the advance that the regular cut of the label font
 * gives it, so the table says no width.
 *
 * A sign is one to four strokes, written as one text of M (a stroke begins), L (a straight line to a point) and
 * Q (a curve by one bending point to a point). Every number is whole and stands on a grid of ten, in thousandths
 * of the size of the text: x from the left edge of the cell, y from the base line and rising. Small letters
 * are about 500 high, capitals, digits and tall stems about 700, and a tail reaches about 200 under the line.
 * A dot is a short stroke of its own, so that it has a length. The space has no entry: it is its advance alone.
 *
 * The signs are keyed by their number, so this file stays plain ASCII.
 */

/** The numbers that the letters are drawn for. */
export const PEN_LETTERS = {
  /** The units of the table to one size of the text. */
  units: 1000,
  /** The grid that every number of the table stands on. */
  grid: 10,
  /** The most strokes of one sign. */
  strokes: 4,
  /** The most inked signs of one name that the pen lays: four full lines of fifty letters. */
  signs: 200,
  /** The width of the pen as a share of the size of the text, for a regular and for a bold name. */
  width: 0.09,
  widthBold: 0.13,
  /** How far a slanted name leans to the right for each unit over the base line: the same strokes, leaned. */
  lean: 0.2,
} as const

/** The four cuts of a name, named as the table of the widths of the label font names them. */
export type PenCut = 'regular' | 'bold' | 'italic' | 'boldItalic'

/** The strokes of every sign, by the number of the sign. */
export const PEN_SIGNS: Readonly<Record<number, string>> = {
  33: 'M 150 700 L 150 220 M 140 20 L 160 20', // !
  34: 'M 80 720 L 80 520 M 210 720 L 210 520', // "
  35: 'M 260 700 L 180 0 M 450 700 L 370 0 M 70 470 L 560 470 M 70 230 L 560 230', // #
  36: 'M 420 540 Q 400 640 250 640 Q 70 640 70 500 Q 70 370 250 350 Q 420 330 420 210 Q 420 60 250 60 Q 70 60 70 170 M 250 760 L 250 -70', // $
  37: 'M 180 700 Q 70 700 70 550 Q 70 400 180 400 Q 290 400 290 550 Q 290 700 180 700 M 620 300 Q 510 300 510 150 Q 510 0 620 0 Q 730 0 730 150 Q 730 300 620 300 M 640 700 L 160 0', // %
  38: 'M 550 0 L 190 500 Q 120 700 250 700 Q 380 700 360 540 Q 340 410 170 300 Q 70 230 70 130 Q 70 0 240 0 Q 430 0 550 340', // &
  39: 'M 70 720 L 70 520', // the apostrophe
  40: 'M 210 770 Q 60 620 60 270 Q 60 -80 210 -230', // (
  41: 'M 60 770 Q 210 620 210 270 Q 210 -80 60 -230', // )
  42: 'M 190 680 L 190 360 M 80 600 L 300 440 M 80 440 L 300 600', // *
  43: 'M 70 300 L 400 300 M 240 470 L 240 130', // +
  44: 'M 130 40 L 90 -110', // ,
  45: 'M 70 270 L 290 270', // -
  46: 'M 110 20 L 130 20', // .
  47: 'M 60 -60 L 330 740', // /
  48: 'M 280 700 Q 90 700 90 350 Q 90 0 260 0 Q 420 0 420 350 Q 420 700 230 690 M 220 260 L 300 440', // 0
  49: 'M 70 540 L 210 700 L 210 0', // 1
  50: 'M 70 550 Q 80 700 240 700 Q 410 700 410 520 Q 410 360 70 0 L 410 0', // 2
  51: 'M 70 700 L 400 700 L 220 410 Q 400 410 400 200 Q 400 0 240 0 Q 80 0 70 110', // 3
  52: 'M 270 700 L 70 230 L 440 230 M 330 470 L 330 0', // 4
  53: 'M 390 700 L 100 700 L 70 400 Q 400 520 400 220 Q 400 0 240 0 Q 80 0 70 100', // 5
  54: 'M 370 700 Q 70 600 70 230 Q 70 0 240 0 Q 400 0 400 220 Q 400 440 240 440 Q 100 440 70 230', // 6
  55: 'M 70 700 L 360 700 L 170 0', // 7
  56: 'M 240 700 Q 100 700 100 540 Q 100 380 240 380 Q 410 380 410 190 Q 410 0 240 0 Q 70 0 70 190 Q 70 380 240 380 Q 380 380 380 540 Q 380 700 240 700', // 8
  57: 'M 390 480 Q 390 700 230 700 Q 70 700 70 480 Q 70 260 230 260 Q 390 260 390 480 Q 390 80 120 0', // 9
  58: 'M 140 20 L 160 20 M 140 400 L 160 400', // :
  59: 'M 120 400 L 140 400 M 140 40 L 100 -110', // ;
  60: 'M 400 540 L 70 300 L 400 60', // <
  61: 'M 70 380 L 400 380 M 70 220 L 400 220', // =
  62: 'M 70 540 L 400 300 L 70 60', // >
  63: 'M 70 540 Q 70 700 220 700 Q 370 700 370 540 Q 370 400 220 340 L 220 210 M 210 20 L 230 20', // ?
  64: 'M 530 -100 Q 70 -160 70 250 Q 70 620 400 620 Q 720 620 720 250 Q 720 60 600 60 M 390 410 Q 280 410 280 250 Q 280 90 390 90 Q 500 90 500 250 Q 500 410 390 410 M 500 430 L 500 150 Q 500 60 600 60', // @
  65: 'M 70 0 L 270 700 L 470 0 M 150 220 L 390 250', // A
  66: 'M 70 700 L 70 0 M 70 700 L 230 700 Q 440 700 440 540 Q 440 390 230 390 L 70 390 M 230 390 Q 470 390 470 190 Q 470 0 230 0 L 70 0', // B
  67: 'M 460 560 Q 440 700 280 700 Q 70 700 70 350 Q 70 0 280 0 Q 440 0 460 150', // C
  68: 'M 70 700 L 70 0 M 70 700 L 200 700 Q 470 700 470 350 Q 470 0 200 0 L 70 0', // D
  69: 'M 440 700 L 70 700 L 70 0 L 440 0 M 70 360 L 390 390', // E
  70: 'M 420 700 L 70 700 L 70 0 M 70 350 L 370 380', // F
  71: 'M 460 560 Q 440 700 280 700 Q 70 700 70 350 Q 70 0 280 0 Q 460 0 460 180 L 460 320 L 300 320', // G
  72: 'M 70 700 L 70 0 M 490 700 L 490 0 M 70 340 L 490 380', // H
  73: 'M 120 700 L 120 0 M 80 700 L 160 700 M 80 0 L 160 0', // I
  74: 'M 380 700 L 380 200 Q 380 0 230 0 Q 70 0 70 180', // J
  75: 'M 70 700 L 70 0 M 470 700 L 70 280 M 190 410 L 470 0', // K
  76: 'M 70 700 L 70 0 L 420 0', // L
  77: 'M 70 0 L 70 700 L 310 200 L 550 700 L 550 0', // M
  78: 'M 70 0 L 70 700 L 520 0 L 520 700', // N
  79: 'M 290 700 Q 70 700 70 350 Q 70 0 270 0 Q 470 0 470 350 Q 470 700 240 690', // O
  80: 'M 70 700 L 70 0 M 70 700 L 230 700 Q 450 700 450 510 Q 450 320 230 320 L 70 320', // P
  81: 'M 280 700 Q 70 700 70 350 Q 70 0 260 0 Q 450 0 450 350 Q 450 700 230 690 M 300 180 L 450 -50', // Q
  82: 'M 70 700 L 70 0 M 70 700 L 240 700 Q 450 700 450 510 Q 450 320 240 320 L 70 320 M 240 320 L 460 0', // R
  83: 'M 440 570 Q 420 700 260 700 Q 70 700 70 530 Q 70 380 260 350 Q 440 320 440 180 Q 440 0 260 0 Q 70 0 70 130', // S
  84: 'M 70 680 L 440 710 M 260 700 L 260 0', // T
  85: 'M 70 700 L 70 230 Q 70 0 280 0 Q 490 0 490 230 L 490 700', // U
  86: 'M 70 700 L 270 0 L 460 700', // V
  87: 'M 70 700 L 230 0 L 380 560 L 530 0 L 690 700', // W
  88: 'M 70 700 L 460 0 M 460 700 L 70 0', // X
  89: 'M 70 700 L 260 340 L 450 700 M 260 340 L 260 0', // Y
  90: 'M 70 700 L 410 700 L 70 0 L 410 0', // Z
  91: 'M 290 760 L 70 760 L 70 -220 L 290 -220', // [
  92: 'M 60 740 L 330 -60', // the backslash
  93: 'M 70 760 L 290 760 L 290 -220 L 70 -220', // ]
  94: 'M 70 400 L 220 700 L 360 400', // ^
  95: 'M 70 -110 L 380 -110', // _
  96: 'M 60 740 L 140 620', // the grave accent
  97: 'M 360 380 Q 360 500 220 500 Q 70 500 70 250 Q 70 0 220 0 Q 360 0 360 130 M 360 500 L 360 80 Q 360 0 400 0', // a
  98: 'M 70 720 L 70 0 M 70 370 Q 70 500 250 500 Q 420 500 420 250 Q 420 0 250 0 Q 70 0 70 130', // b
  99: 'M 400 390 Q 370 500 240 500 Q 70 500 70 250 Q 70 0 240 0 Q 370 0 400 110', // c
  100: 'M 420 380 Q 420 500 250 500 Q 70 500 70 250 Q 70 0 250 0 Q 420 0 420 130 M 420 720 L 420 0', // d
  101: 'M 80 240 L 410 280 Q 410 500 240 500 Q 70 500 70 250 Q 70 0 240 0 Q 380 0 410 110', // e
  102: 'M 260 690 Q 130 760 130 560 L 130 0 M 70 440 L 250 470', // f
  103: 'M 410 380 Q 410 500 240 500 Q 70 500 70 250 Q 70 0 240 0 Q 410 0 410 130 M 410 500 L 410 -60 Q 410 -200 240 -200 Q 100 -200 80 -120', // g
  104: 'M 70 720 L 70 0 M 70 350 Q 70 500 250 500 Q 420 500 420 330 L 420 0', // h
  105: 'M 100 500 L 100 70 Q 100 0 150 10 M 100 670 L 100 690', // i
  106: 'M 140 500 L 140 -80 Q 140 -200 70 -190 M 140 670 L 140 690', // j
  107: 'M 70 720 L 70 0 M 390 500 L 70 210 M 190 310 L 400 0', // k
  108: 'M 90 720 L 90 80 Q 90 0 140 0', // l
  109: 'M 70 500 L 70 0 M 70 350 Q 70 500 220 500 Q 370 500 370 330 L 370 0 M 370 350 Q 370 500 520 500 Q 670 500 670 330 L 670 0', // m
  110: 'M 70 500 L 70 0 M 70 350 Q 70 500 250 500 Q 420 500 420 330 L 420 0', // n
  111: 'M 270 500 Q 70 500 70 250 Q 70 0 250 0 Q 420 0 420 250 Q 420 500 220 490', // o
  112: 'M 70 500 L 70 -200 M 70 370 Q 70 500 250 500 Q 430 500 430 250 Q 430 0 250 0 Q 70 0 70 130', // p
  113: 'M 430 380 Q 430 500 250 500 Q 70 500 70 250 Q 70 0 250 0 Q 430 0 430 130 M 430 500 L 430 -200', // q
  114: 'M 70 500 L 70 0 M 70 330 Q 90 500 270 480', // r
  115: 'M 370 410 Q 350 500 220 500 Q 70 500 70 380 Q 70 270 220 250 Q 370 230 370 130 Q 370 0 220 0 Q 70 0 70 100', // s
  116: 'M 120 660 L 120 90 Q 120 0 250 10 M 70 460 L 250 490', // t
  117: 'M 70 500 L 70 170 Q 70 0 240 0 Q 410 0 410 180 M 410 500 L 410 0', // u
  118: 'M 70 500 L 230 0 L 380 500', // v
  119: 'M 70 500 L 210 0 L 330 430 L 450 0 L 590 500', // w
  120: 'M 70 500 L 380 0 M 380 500 L 70 0', // x
  121: 'M 360 500 L 150 -100 Q 110 -200 70 -180 M 70 500 L 220 110', // y
  122: 'M 70 500 L 340 500 L 70 0 L 340 0', // z
  123: 'M 250 770 Q 160 770 160 640 L 160 380 Q 160 270 60 270 Q 160 270 160 160 L 160 -100 Q 160 -230 250 -230', // {
  124: 'M 90 780 L 90 -230', // |
  125: 'M 60 770 Q 160 770 160 640 L 160 380 Q 160 270 250 270 Q 160 270 160 160 L 160 -100 Q 160 -230 60 -230', // }
  126: 'M 70 250 Q 160 400 250 300 Q 330 200 420 350', // ~
}

/** A straight line to a point (x, y), or a curve by one bending point to a point (the bend's x and y, then x, y). */
export type PenStep = readonly [number, number] | readonly [number, number, number, number]

/** One stroke of a sign: where the pen is set down and the steps it then draws. */
export interface PenStroke {
  from: readonly [number, number]
  steps: readonly PenStep[]
}

/** How many numbers follow each letter of the text of a sign. */
const NUMBERS_AFTER: ReadonlyMap<string, number> = new Map([
  ['M', 2],
  ['L', 2],
  ['Q', 4],
])

/** A whole number on the grid, written the one way a number is written; null for anything else. */
function onGrid(word: string): number | null {
  if (!/^(?:0|-?[1-9][0-9]*)$/.test(word)) return null
  const value = Number(word)
  return value % PEN_LETTERS.grid === 0 ? value : null
}

/**
 * The strokes of the text of a sign as numbers; null for a text that is not one to four strokes of M, L and Q
 * with whole numbers on the grid, each stroke with a step at the least.
 */
export function penStrokesRead(text: string): PenStroke[] | null {
  const words = text.split(' ')
  const strokes: { from: readonly [number, number]; steps: PenStep[] }[] = []
  for (let at = 0; at < words.length; ) {
    const letter = words[at]
    const count = NUMBERS_AFTER.get(letter)
    if (count === undefined) return null
    const numbers: number[] = []
    for (const word of words.slice(at + 1, at + 1 + count)) {
      const value = onGrid(word)
      if (value === null) return null
      numbers.push(value)
    }
    if (numbers.length < count) return null
    at += 1 + count
    if (letter === 'M') strokes.push({ from: [numbers[0], numbers[1]], steps: [] })
    else if (strokes.length === 0) return null
    else if (letter === 'L') strokes[strokes.length - 1].steps.push([numbers[0], numbers[1]])
    else strokes[strokes.length - 1].steps.push([numbers[0], numbers[1], numbers[2], numbers[3]])
  }
  const whole = strokes.length >= 1 && strokes.length <= PEN_LETTERS.strokes && strokes.every((stroke) => stroke.steps.length > 0)
  return whole ? strokes : null
}

/** The strokes of every sign as numbers, by the number of the sign: read from the table at the first asking. */
let read: ReadonlyMap<number, PenStroke[]> | undefined

function signsRead(): ReadonlyMap<number, PenStroke[]> {
  read ??= new Map(
    Object.entries(PEN_SIGNS).flatMap(([code, text]) => {
      const strokes = penStrokesRead(text)
      return strokes ? [[Number(code), strokes] as const] : []
    }),
  )
  return read
}

/** The strokes of a sign by its number; null for a sign that the table lacks. */
export function penStrokes(code: number): PenStroke[] | null {
  return signsRead().get(code) ?? null
}

/** How many steps the strokes of a sign have, which is the cubics that the pen lays for it; none for a sign that the table lacks. */
export function penSteps(code: number): number {
  let steps = 0
  for (const stroke of penStrokes(code) ?? []) steps += stroke.steps.length
  return steps
}

/** The number of the space: it is its advance and no ink. */
const SPACE = 32

/**
 * How many inked signs the lines of a name hold; null for a name that the pen does not lay: one with a sign that
 * is neither a space nor a sign of the table, or with more inked signs than a name may have. It reads no sign
 * past the one that is too many.
 */
export function penInked(lines: readonly string[]): number | null {
  let inked = 0
  for (const line of lines) {
    for (let at = 0; at < line.length; at++) {
      const code = line.charCodeAt(at)
      if (code === SPACE) continue
      if (!Object.hasOwn(PEN_SIGNS, code) || ++inked > PEN_LETTERS.signs) return null
    }
  }
  return inked
}

/**
 * Where an x of the table stands in another cut: stretched by the advance of that cut over the advance of the
 * regular cut, which the table is drawn in.
 */
export function penStretch(x: number, regularAdvance: number, cutAdvance: number): number {
  return (x * cutAdvance) / regularAdvance
}

/** The width of the pen for a name of a size. */
export function penWidth(size: number, bold: boolean): number {
  return size * (bold ? PEN_LETTERS.widthBold : PEN_LETTERS.width)
}
