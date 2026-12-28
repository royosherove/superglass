import { describe, expect, it } from 'vitest'
import { bundledAdvance } from '../scene/nodes/fontMetrics'
import { LINE_HEIGHT } from '../scene/nodes/textFit'
import { fileOf, importsOf } from '../testing/imports'
import { CUBIC, FREEHAND } from './line'
import { PEN_LETTERS, type PenCut, penStretch, penStrokes, penWidth as widthOfTheTable } from './penSigns'
import { nameSeed, type PenLine, penWidth, penWords } from './penWords'
import { strokesOf } from './pieces'
import { chance, seedOf } from './seed'

const PEN = 'src/freehand/penWords.ts'
const CUTS: readonly PenCut[] = ['regular', 'bold', 'italic', 'boldItalic']
const SLANTED: ReadonlySet<PenCut> = new Set<PenCut>(['italic', 'boldItalic'])
/** The 94 inked signs of ASCII, by their numbers. */
const DRAWN = Array.from({ length: 94 }, (_, index) => 33 + index)
const UNITS = PEN_LETTERS.units
/** The room that the table keeps over and under the base line of a text, in thousandths of its size. */
const HEIGHTS = { under: -250, over: 800 } as const

/** How far a point of a sign may stand beside its cell and past the heights of a line, as shares of the size. */
const BEYOND = { aside: 0.12, heights: 0.06 } as const

/** The most that the hand moves a point, as shares of the size: reckoned from the entries of the look. */
const LEANS = FREEHAND.penLean * (HEIGHTS.over / UNITS)
const MOVES = { across: LEANS + FREEHAND.penPush, up: FREEHAND.penOff + FREEHAND.penPush, sum: FREEHAND.penOff + LEANS + FREEHAND.penPush } as const

const signOf = (code: number): string => String.fromCharCode(code)
const stepsOf = (code: number): number => (penStrokes(code) ?? []).reduce((sum, stroke) => sum + stroke.steps.length, 0)
const sum = (numbers: readonly number[]): number => numbers.reduce((total, n) => total + n, 0)

/** The lines as the pen lays them with the widths of the label font; a refusal fails the row. */
function lay(lines: readonly string[], size = 15, cut: PenCut = 'regular', seedText = 'shape-1|name'): PenLine[] {
  const laid = penWords(lines, size, cut, seedText, bundledAdvance)
  if (!laid) throw new Error(`the pen refused ${JSON.stringify(lines)}`)
  return laid
}

/** How far two rows of numbers stand apart at the most; endless where they differ in length. */
function apart(one: ArrayLike<number>, other: ArrayLike<number>): number {
  if (one.length !== other.length) return Number.POSITIVE_INFINITY
  return Array.from(one).reduce((most, n, at) => Math.max(most, Math.abs(n - other[at])), 0)
}

/** The cubics of every inked sign of a name in the order of the name, each with x from the left edge of its own cell. */
function signsOf(lines: readonly string[], laid: readonly PenLine[], size: number, cut: PenCut): number[][] {
  const signs: number[][] = []
  lines.forEach((line, row) => {
    let left = 0
    let at = 0
    for (const sign of line) {
      const code = sign.charCodeAt(0)
      const steps = stepsOf(code)
      if (steps > 0) signs.push(Array.from(laid[row].cubics.subarray(at * CUBIC, (at + steps) * CUBIC), (n, k) => (k % 2 === 0 ? n - (left * size) / UNITS : n)))
      at += steps
      left += bundledAdvance(code, cut) ?? 0
    }
  })
  return signs
}

/** The straight pieces of every inked sign of one line, sign by sign, with whether the sign before it in the line is inked too. */
function piecesOf(text: string, line: PenLine): { sign: string; joined: boolean; pieces: Float64Array[] }[] {
  const signs: { sign: string; joined: boolean; pieces: Float64Array[] }[] = []
  let at = 0
  Array.from(text).forEach((sign, place) => {
    const steps = stepsOf(sign.charCodeAt(0))
    if (steps > 0) signs.push({ sign, joined: place > 0 && stepsOf(text.charCodeAt(place - 1)) > 0, pieces: strokesOf(line.cubics.subarray(at * CUBIC, (at + steps) * CUBIC)) })
    at += steps
  })
  return signs
}

/** Whether the straight piece from a to b crosses the one from c to d: each has an end on either side of the other. */
function crosses(ax: number, ay: number, bx: number, by: number, cx: number, cy: number, dx: number, dy: number): boolean {
  const side = (px: number, py: number, qx: number, qy: number, rx: number, ry: number): number => Math.sign((qx - px) * (ry - py) - (qy - py) * (rx - px))
  return side(ax, ay, bx, by, cx, cy) * side(ax, ay, bx, by, dx, dy) < 0 && side(cx, cy, dx, dy, ax, ay) * side(cx, cy, dx, dy, bx, by) < 0
}

/** Whether a stroke of one sign crosses a stroke of the other. */
function strokesCross(one: readonly Float64Array[], other: readonly Float64Array[]): boolean {
  for (const a of one) {
    for (const b of other) {
      for (let i = 2; i < a.length; i += 2) {
        for (let k = 2; k < b.length; k += 2) if (crosses(a[i - 2], a[i - 1], a[i], a[i + 1], b[k - 2], b[k - 1], b[k], b[k + 1])) return true
      }
    }
  }
  return false
}

/** Names of a made-up drawing and words of hard cases: the neighbours that a name is read by. */
const NAMES = ['Mixer', 'Proof box', 'Oven 3', 'Cooling tunnel no. 4', 'Weigh and label every tray', 'Pack & ship', 'Night baker', 'Timer: 45 min', 'Bakery line 2', 'illicit Wi-Fi rn m 0O 1lI mmm www', 'bread dough rests in a warm place and grows by a third in an hour'] as const

type Point = readonly [number, number]
const towards = (from: Point, to: Point, share: number): Point => [from[0] + (to[0] - from[0]) * share, from[1] + (to[1] - from[1]) * share]

/** The cubics of one sign as the table has it in a cut, before any lean, in thousandths: where the hand starts from. */
function cleanOf(code: number, cut: PenCut): number[] {
  const regular = bundledAdvance(code, 'regular') ?? 0
  const advance = bundledAdvance(code, cut) ?? 0
  const at = (x: number, y: number): Point => [penStretch(x, regular, advance), y]
  const clean: number[] = []
  for (const stroke of penStrokes(code) ?? []) {
    let from = at(stroke.from[0], stroke.from[1])
    for (const step of stroke.steps) {
      const to = step.length === 4 ? at(step[2], step[3]) : at(step[0], step[1])
      const bend = step.length === 4 ? at(step[0], step[1]) : null
      clean.push(...from, ...(bend ? towards(from, bend, 2 / 3) : towards(from, to, 1 / 3)), ...(bend ? towards(to, bend, 2 / 3) : towards(from, to, 2 / 3)), ...to)
      from = to
    }
  }
  return clean
}

/** The points of one sign, laid alone at a size of a thousand, that stand too far beside its cell, too far past the heights or too far from the table. */
function astray(code: number, cut: PenCut, seedText: string): string[] {
  const [line] = lay([signOf(code)], UNITS, cut, seedText)
  const clean = cleanOf(code, cut)
  const slant = SLANTED.has(cut) ? PEN_LETTERS.lean : 0
  const found: string[] = []
  for (let at = 0; at < line.cubics.length; at += 2) {
    const y = line.cubics[at + 1]
    const x = line.cubics[at] - slant * y
    const off = Math.sqrt((x - clean[at]) ** 2 + (y - clean[at + 1]) ** 2)
    const inside = x >= -BEYOND.aside * UNITS && x <= line.width + BEYOND.aside * UNITS && y >= HEIGHTS.under - BEYOND.heights * UNITS && y <= HEIGHTS.over + BEYOND.heights * UNITS
    if (!inside || !(off <= MOVES.sum * UNITS + 1e-9)) found.push(`${signOf(code)} ${cut} ${seedText} ${x} ${y}`)
  }
  return found
}

describe('the pen for words', () => {
  it('names a name by the id of its shape or of its connector', () => {
    expect(nameSeed('shape-1')).toBe('shape-1|name')
  })

  it('lays the same strokes at every call, other strokes by another seed text, and twice the numbers at twice the size', () => {
    const lines = ['Night baker', 'no. 4']
    const first = lay(lines, 15, 'bold', 'n_baker|name')
    expect(lay(lines, 15, 'bold', 'n_baker|name')).toEqual(first)
    const other = lay(lines, 15, 'bold', 'n_oven|name')
    expect(other.map((line) => [line.cubics.length, line.width, line.inked])).toEqual(first.map((line) => [line.cubics.length, line.width, line.inked]))
    expect(apart(other[0].cubics, first[0].cubics)).toBeGreaterThan(0.01)
    const twice = lay(lines, 30, 'bold', 'n_baker|name')
    first.forEach((line, row) => {
      expect(apart(twice[row].cubics, Array.from(line.cubics, (n) => 2 * n))).toBeLessThan(1e-6)
      expect(twice[row].width).toBeCloseTo(2 * line.width, 6)
    })
  })

  it('gives a sign the same strokes inside its cell however the name is broken into lines and however many spaces it holds', () => {
    const size = 15
    const asOneLine = ['Proof box']
    const inCell = (lines: readonly string[]) => signsOf(lines, lay(lines, size, 'italic'), size, 'italic')
    const first = inCell(asOneLine)
    expect(first).toHaveLength(8)
    for (const lines of [['Proof', 'box'], ['Proof  box'], ['', ' Pr', 'oof box ']]) {
      const signs = inCell(lines)
      expect(signs.map((sign, at) => apart(sign, first[at])).filter((far) => !(far < 1e-6))).toEqual([])
      expect(signs).toHaveLength(first.length)
    }
  })

  it('moves a point across by less than a sign may stand beside its cell, and two lines of a name never touch', () => {
    expect(BEYOND).toEqual({ aside: 0.12, heights: 0.06 })
    expect(MOVES.across).toBeLessThan(BEYOND.aside)
    expect(MOVES.across).toBeLessThan(MOVES.sum)
    expect((HEIGHTS.over - HEIGHTS.under) / UNITS + 2 * BEYOND.heights).toBeLessThan(LINE_HEIGHT)
  })

  it('keeps every number of every sign in all four cuts, by a hundred seed texts each, within 0.12 of the size beside its cell and 0.06 past the heights of a line, and no further from the table than the look says', () => {
    const found = CUTS.flatMap((cut) => DRAWN.flatMap((code) => Array.from({ length: 100 }, (_, name) => astray(code, cut, `shape-${name}|name`)).flat()))
    expect(found).toEqual([])
  })

  it('lays no stroke of a sign across a stroke of the sign before it, in the names of a drawing, in all four cuts, by twenty seed texts each', () => {
    const found: string[] = []
    for (const cut of CUTS) {
      for (const name of NAMES) {
        for (let seed = 0; seed < 20; seed++) {
          const signs = piecesOf(name, lay([name], 15, cut, `shape-${seed}|name`)[0])
          signs.forEach((sign, at) => {
            if (sign.joined && strokesCross(signs[at - 1].pieces, sign.pieces)) found.push(`${signs[at - 1].sign}${sign.sign} in ${name} ${cut} ${seed}`)
          })
        }
      }
    }
    expect(found).toEqual([])
  })

  it('moves the points of a sign off the table, and a slanted cut leans the sign as the hand left it', () => {
    const code = 'l'.charCodeAt(0)
    const [upright] = lay(['l'], UNITS, 'regular', 'shape-1|name')
    expect(apart(upright.cubics, cleanOf(code, 'regular'))).toBeGreaterThan(1)
    const [slanted] = lay(['l'], UNITS, 'italic', 'shape-1|name')
    const back = Array.from(slanted.cubics, (n, at) => (at % 2 === 0 ? n - PEN_LETTERS.lean * slanted.cubics[at + 1] : n))
    expect(apart(back, cleanOf(code, 'italic'))).toBeLessThanOrEqual(MOVES.sum * UNITS)
    expect(apart(slanted.cubics, cleanOf(code, 'italic'))).toBeGreaterThan(MOVES.sum * UNITS)
  })

  it('makes a line as wide as the advances that it was handed, and a sign of as many cubics as its strokes have steps', () => {
    const laid = CUTS.map((cut) => DRAWN.map((code) => ({ code, cut, line: lay([signOf(code)], 15, cut)[0] })))
    for (const { code, cut, line } of laid.flat()) {
      expect([signOf(code), cut, line.cubics.length / CUBIC, line.inked]).toEqual([signOf(code), cut, stepsOf(code), 1])
      expect(line.width).toBeCloseTo(((bundledAdvance(code, cut) ?? 0) * 15) / UNITS, 9)
      expect(strokesOf(line.cubics)).toHaveLength((penStrokes(code) ?? []).length)
    }
    expect(laid.map((ofCut) => sum(ofCut.map(({ line }) => line.cubics.length / CUBIC)))).toEqual([344, 344, 344, 344])
    expect(laid.map((ofCut) => sum(ofCut.map(({ line }) => strokesOf(line.cubics).length)))).toEqual([152, 152, 152, 152])
    const words = 'Pack & ship'
    const [line] = lay([words], 13, 'bold')
    expect(line.width).toBeCloseTo((sum(Array.from(words, (sign) => bundledAdvance(sign.charCodeAt(0), 'bold') ?? 0)) * 13) / UNITS, 9)
    expect(line.inked).toBe(9)
  })

  it('lays no cubic for a line without an inked sign, and nothing for no line', () => {
    expect(lay([])).toEqual([])
    const [empty, spaces] = lay(['', '   '])
    expect([empty.cubics.length, empty.width, empty.inked]).toEqual([0, 0, 0])
    expect([spaces.cubics.length, spaces.inked]).toEqual([0, 0])
    expect(spaces.width).toBeCloseTo((3 * (bundledAdvance(32, 'regular') ?? 0) * 15) / UNITS, 9)
  })

  it('lays a letter with an accent as one sign: the strokes of its letter, then those of its mark', () => {
    const [plain, marked] = ['Cafe 3', `Caf${signOf(233)} 3`].map((name) => lay([name])[0])
    expect(marked.inked).toBe(plain.inked)
    expect((marked.cubics.length - plain.cubics.length) / CUBIC).toBe(stepsOf(233) - stepsOf(101))
    expect(stepsOf(233)).toBeGreaterThan(stepsOf(101))
  })

  it.each([
    ['a mark after a letter with which it makes no letter of the pen', 803],
    ['a tab', 9],
    ['a line feed', 10],
    ['a no-break space', 160],
    ['the sign after the tilde', 127],
    ['a letter of another writing', 1488],
    ['half of a pair', 55357],
  ])('refuses the whole name for %s', (_, code) => {
    expect(penWords(['Oven 3', `no${signOf(code)}4`], 15, 'regular', 'shape-1|name', bundledAdvance)).toBeNull()
  })

  it('lays a letter and the accent after it as the one letter that they make, stroke for stroke', () => {
    const whole = `Caf${signOf(233)} 3`
    expect(lay([whole.normalize('NFD')])).toEqual(lay([whole]))
  })

  it('refuses the whole name for a sign without an advance, in its cut or in the regular one, and for a size that is no finite number above nought', () => {
    expect(penWords(['Oven'], 15, 'bold', 'shape-1|name', () => undefined)).toBeNull()
    expect(penWords(['Oven'], 15, 'bold', 'shape-1|name', (code, cut) => (cut === 'regular' ? undefined : bundledAdvance(code, cut)))).toBeNull()
    expect(penWords(['Oven'], 15, 'bold', 'shape-1|name', (code, cut) => (signOf(code) === 'n' ? Number.NaN : bundledAdvance(code, cut)))).toBeNull()
    expect(penWords(['Ov en'], 15, 'regular', 'shape-1|name', (code, cut) => (code === 32 ? 0 : bundledAdvance(code, cut)))).toBeNull()
    for (const size of [0, -15, Number.NaN, Number.POSITIVE_INFINITY]) expect(penWords(['Oven'], size, 'regular', 'shape-1|name', bundledAdvance), String(size)).toBeNull()
  })

  it('lays a name of as many inked signs as a name may have, and refuses one sign more before it asks for a width', () => {
    const most = 'a'.repeat(PEN_LETTERS.signs)
    expect(sum(lay([most.slice(0, 50), `${most.slice(50)}   `]).map((line) => line.inked))).toBe(PEN_LETTERS.signs)
    expect(penWords([`${most}a`], 15, 'regular', 'shape-1|name', bundledAdvance)).toBeNull()
    expect(penWords([most, ' a'], 15, 'regular', 'shape-1|name', bundledAdvance)).toBeNull()
    let asked = 0
    const counting = (code: number, cut: PenCut) => {
      asked++
      return bundledAdvance(code, cut)
    }
    expect(penWords(['a'.repeat(1_000_000)], 15, 'bold', 'shape-1|name', counting)).toBeNull()
    expect(asked).toBeLessThanOrEqual(PEN_LETTERS.signs + 1)
  })

  it('lays a thousand names of ten letters as so many cubics and so many straight pieces', () => {
    const next = chance(seedOf('a thousand names'))
    const letters = 'abcdefghijklmnopqrstuvwxyz'
    let cubics = 0
    let pieces = 0
    for (let name = 0; name < 1000; name++) {
      const words = Array.from({ length: 10 }, () => letters[Math.floor(next() * letters.length)]).join('')
      const [line] = lay([words], 15, 'regular', `shape-${name}|name`)
      cubics += line.cubics.length / CUBIC
      for (const stroke of strokesOf(line.cubics)) pieces += stroke.length / 2 - 1
    }
    expect({ cubics, pieces }).toEqual({ cubics: 40_072, pieces: 240_432 })
  })

  it('hands on the width of the pen of the table, so that who lays a name asks the pen for words alone', () => {
    expect(penWidth).toBe(widthOfTheTable)
    expect(penWidth(15, true)).toBe(15 * PEN_LETTERS.widthBold)
  })

  it('imports the seed, the look and the table of signs, and nothing else', () => {
    expect(
      [...new Set(importsOf(PEN).map(({ from }) => fileOf(from, PEN)))].sort(),
    ).toEqual(['src/freehand/line.ts', 'src/freehand/penSigns.ts', 'src/freehand/seed.ts'])
  })
})
