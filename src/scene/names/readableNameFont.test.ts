import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { ZONE_WALLS_USUAL } from '../../geometry/zoneWall'
import { MONO_ADVANCE } from '../../look/mono'
import type { Plate } from '../factory/plate'
import { wrapLines } from '../nodes/labelText'
import { fontVariant, layoutText } from '../nodes/textFit'
import { breakMeasure, lineWidth, monoLineWidth, NAME_FLOOR, NAME_PAD, nameBlock, nameInMono, tabSeen } from './nameRules'
import type { ZoneOfTab } from './nameRules'

/*
 * The readable name of a shape that says the monospace font: how wide its lines are, where it breaks, what the
 * canvas is handed for it, and which cuts of the font the page is asked for. A name in the usual font is handed
 * what it was handed before.
 */

/** A canvas that writes down what it is handed: each font it is set to, each line it measures, rims and paints. */
function notingCanvas(calls: string[], as: string) {
  let font = ''
  return {
    globalAlpha: 1,
    fillStyle: '',
    strokeStyle: '',
    shadowColor: '',
    shadowBlur: 0,
    lineWidth: 1,
    textBaseline: '',
    textAlign: '',
    lineJoin: '',
    lineCap: '',
    get font() {
      return font
    },
    set font(value: string) {
      font = value
      calls.push(`${as} font ${value}`)
    },
    setTransform: () => undefined,
    clearRect: () => undefined,
    beginPath: () => undefined,
    moveTo: () => undefined,
    arcTo: () => undefined,
    closePath: () => undefined,
    fill: () => undefined,
    fillRect: () => undefined,
    measureText(text: string) {
      calls.push(`${as} measure ${text}`)
      const size = Number(/(\d+(?:\.\d+)?)px/.exec(font)?.[1] ?? 0)
      return { width: [...text].length * size * 0.5 }
    },
    strokeText(this: { textAlign: string }, text: string, x: number, y: number) {
      calls.push(`${as} rim ${this.textAlign} ${text} at ${x},${y}`)
    },
    fillText(this: { textAlign: string }, text: string, x: number, y: number) {
      calls.push(`${as} words ${this.textAlign} ${text} at ${x},${y}`)
    },
  }
}

function notingPlate(calls: string[]): Plate {
  const context = notingCanvas(calls, 'plate')
  return {
    canvas: { width: 0, height: 0, getContext: () => context },
    texture: { needsUpdate: false, dispose: () => undefined },
    uniforms: { size: { value: { set: () => undefined } }, uvScale: { value: { set: () => undefined } } },
    painted: '',
  } as unknown as Plate
}

const INK = '#1c2430'
const GROUND = '#f4f1ea'
const USUAL_FACE = "'Barlow Semi Condensed', 'Barlow', system-ui, sans-serif"
const MONO_FACE = "'DejaVu Sans Mono', ui-monospace, monospace"

interface Asked {
  text: string
  wrapAt: number
  drawnAt: number
  size: number
  bold: boolean
  italic: boolean
  align: 'left' | 'center'
  under: string | null
}

/** The names of a drawing in which no shape says the font: a box, a person in bold and slanted, the title of a zone, a shape that links. */
const USUAL: Asked[] = [
  { text: 'Ledger of berths', wrapAt: 2.4, drawnAt: 0.5, size: 11, bold: false, italic: false, align: 'center', under: null },
  { text: 'Quay crane nine', wrapAt: 1.9, drawnAt: 0.5, size: 10, bold: true, italic: true, align: 'center', under: null },
  { text: 'Outer harbour basin', wrapAt: 9, drawnAt: 0.6, size: 11, bold: true, italic: false, align: 'left', under: null },
  { text: 'Tide table', wrapAt: 4, drawnAt: 0.5, size: 11, bold: false, italic: false, align: 'center', under: 'Slipway' },
]

/** What those four were handed before a name could say the font: the lines, the font and each line the page measured, the font and each line the plate was given, the block. */
const AS_BEFORE = [
  'lines Ledger of / berths',
  `page font 500 11px ${USUAL_FACE}`,
  'page measure Ledger of',
  `page font 500 11px ${USUAL_FACE}`,
  'page measure berths',
  `plate font 500 11px ${USUAL_FACE}`,
  'plate rim center Ledger of at 28,13.23',
  'plate rim center berths at 28,26.43',
  'plate words center Ledger of at 28,13.23',
  'plate words center berths at 28,26.43',
  'block 52 by 29',
  'lines Quay / crane / nine',
  `page font italic 700 10px ${USUAL_FACE}`,
  'page measure Quay',
  `page font italic 700 10px ${USUAL_FACE}`,
  'page measure crane',
  `page font italic 700 10px ${USUAL_FACE}`,
  'page measure nine',
  `plate font italic 700 10px ${USUAL_FACE}`,
  'plate rim center Quay at 15.5,12.3',
  'plate rim center crane at 15.5,24.3',
  'plate rim center nine at 15.5,36.3',
  'plate words center Quay at 15.5,12.3',
  'plate words center crane at 15.5,24.3',
  'plate words center nine at 15.5,36.3',
  'block 27 by 38',
  'lines Outer harbour basin',
  `page font 700 11px ${USUAL_FACE}`,
  'page measure Outer harbour basin',
  `plate font 700 11px ${USUAL_FACE}`,
  'plate rim left Outer harbour basin at 3,13.23',
  'plate words left Outer harbour basin at 3,13.23',
  'block 107 by 16',
  'lines Tide table',
  `page font 500 11px ${USUAL_FACE}`,
  'page measure Tide table',
  `page font 500 11px ${USUAL_FACE}`,
  'page measure Slipway',
  `plate font 500 11px ${USUAL_FACE}`,
  'plate rim center Tide table at 30.5,13.23',
  'plate rim center Slipway at 30.5,26.43',
  'plate words center Tide table at 30.5,13.23',
  'plate words center Slipway at 30.5,26.43',
  'block 57 by 29',
]

type Painter = typeof import('./namePaint')

/** Breaks and paints one name as the stage does, in the font or in the usual one, and writes down every call. */
function drawn(painter: Painter, calls: string[], name: Asked, mono: boolean, plate = notingPlate(calls)): { lines: string[]; block: { width: number; height: number } } {
  const lines = wrapLines(name.text, name.wrapAt, breakMeasure(mono, name.drawnAt, fontVariant(name.bold, name.italic)))
  calls.push(`lines ${lines.join(' / ')}`)
  const all = name.under === null ? lines : [...lines, name.under]
  const block = painter.paintName(plate, { lines: all, size: name.size, bold: name.bold, italic: name.italic, ink: INK, rim: GROUND, align: name.align, resolution: 2, linkFrom: name.under === null ? undefined : lines.length, mono })
  calls.push(`block ${block.width} by ${block.height}`)
  return { lines, block }
}

/** A page that answers for the cuts of a font as it is told to, and writes down each font it is asked for. */
function page(calls: string[], faces: 'declared' | 'none' | 'fails', loads: string[] = []) {
  return {
    createElement: () => ({ getContext: () => notingCanvas(calls, 'page') }),
    fonts: {
      load: (font: string) => {
        loads.push(font)
        if (faces === 'fails') return Promise.reject(new Error('no fonts'))
        return Promise.resolve(faces === 'declared' || !font.includes('DejaVu') ? [{}] : [])
      },
    },
  }
}

describe('the readable name of a shape that says the monospace font', () => {
  let calls: string[] = []
  let painter: Painter
  beforeEach(async () => {
    calls = []
    vi.resetModules()
    vi.stubGlobal('document', page(calls, 'declared'))
    painter = await import('./namePaint')
  })
  afterEach(() => vi.unstubAllGlobals())

  it('is as wide as its letters by the one advance in both cuts, and not as wide as in the usual font', () => {
    const line = 'Berth roster'
    for (const size of [9, 11, 16]) {
      const wide = 12 * MONO_ADVANCE * size
      expect(monoLineWidth(line, size)).toBeCloseTo(wide, 9)
      for (const bold of [false, true]) {
        expect(painter.measureName(line, size, bold, false, 'mono')).toBeCloseTo(wide, 9)
        expect(painter.measureName(line, size, bold, false)).not.toBeCloseTo(wide, 3)
        expect(lineWidth(line, size, fontVariant(bold, false))).not.toBeCloseTo(wide, 3)
      }
    }
    // The page's canvas was asked for the usual font alone: a line in the font is reckoned.
    expect(calls.filter((call) => call.startsWith('page measure'))).toHaveLength(6)
    expect(calls.some((call) => call.includes('DejaVu'))).toBe(false)
  })

  it('breaks on a box that is too narrow where the own name of the stage breaks, and its block is as wide as its longest line', () => {
    const name = 'Mooring ledger north'
    const size = 0.5
    const variant = fontVariant(false, false)
    for (const room of [2.2, 3.1, 4.4, 20]) {
      const lines = wrapLines(name, room, breakMeasure(true, size, variant))
      const own = layoutText(name, size, room, variant, 'mono')
      expect(lines, String(room)).toHaveLength(own.lines)
      expect(Math.max(...lines.map((line) => monoLineWidth(line, size))), String(room)).toBeCloseTo(own.width, 9)
    }
    expect(wrapLines(name, 3.1, breakMeasure(true, size, variant))).toEqual(['Mooring', 'ledger', 'north'])
    // In the usual font the same name has room for two words on a line there.
    expect(wrapLines(name, 3.1, breakMeasure(false, size, variant))).toEqual(['Mooring ledger', 'north'])
    const { block } = drawn(painter, calls, { text: name, wrapAt: 3.1, drawnAt: size, size: 11, bold: false, italic: false, align: 'center', under: null }, true)
    expect(block.width).toBe(Math.ceil(7 * MONO_ADVANCE * 11 + NAME_PAD * 2))
    expect(block).toEqual(nameBlock([7, 6, 5].map((letters) => letters * MONO_ADVANCE * 11), 11))
  })

  it('hands the canvas the monospace face for such a name, its lines from one left edge, and the usual face for the name beside it', () => {
    const name: Asked = { text: 'Pilot desk', wrapAt: 2, drawnAt: 0.5, size: 11, bold: false, italic: false, align: 'center', under: null }
    const plate = notingPlate(calls)
    drawn(painter, calls, name, true, plate)
    expect(calls).toEqual(['lines Pilot / desk', `plate font 400 11px ${MONO_FACE}`, 'plate rim left Pilot at 3,13.23', 'plate rim left desk at 3,26.43', 'plate words left Pilot at 3,13.23', 'plate words left desk at 3,26.43', `block ${Math.ceil(5 * MONO_ADVANCE * 11 + 2)} by 29`])
    // Bold is the bold cut, and slanted words stand upright: the font has no slanted cut.
    calls.length = 0
    drawn(painter, calls, { ...name, bold: true, italic: true }, true)
    expect(calls[1]).toBe(`plate font 700 11px ${MONO_FACE}`)
    // The name beside it, which says no font.
    calls.length = 0
    drawn(painter, calls, name, false)
    expect(calls.filter((call) => call.startsWith('plate font'))).toEqual([`plate font 500 11px ${USUAL_FACE}`])
    expect(calls.some((call) => call.startsWith('plate rim center Pilot'))).toBe(true)
    // The same words on the same plate in the other font are painted again: what a plate was last painted from says its font.
    calls.length = 0
    drawn(painter, calls, name, true, plate)
    expect(calls.filter((call) => call.startsWith('plate'))).toHaveLength(0)
    drawn(painter, calls, { ...name, wrapAt: 20 }, false, plate)
    drawn(painter, calls, { ...name, wrapAt: 20 }, true, plate)
    expect(calls.filter((call) => call.startsWith('plate font'))).toEqual([`plate font 500 11px ${USUAL_FACE}`, `plate font 400 11px ${MONO_FACE}`])
  })

  it('asks for the tab under the title of a zone by the block of that title in the font', () => {
    const zone: ZoneOfTab = { size: { width: 520, height: 0, depth: 340 }, rotation: 0, fontSize: 15, signWidth: 0, radius: undefined, cut: false, lineWidth: 2, walls: ZONE_WALLS_USUAL, frame: undefined }
    const title = 'Dry dock'
    const corner = { x: 80, y: 40 }
    const blockIn = (mono: boolean) => ({ x: corner.x + 4, y: corner.y + 3, ...nameBlock([painter.measureName(title, NAME_FLOOR, true, false, mono ? 'mono' : undefined)], NAME_FLOOR) })
    const inFont = tabSeen(zone, corner, 0.5, blockIn(true), NAME_FLOOR)
    const usual = tabSeen(zone, corner, 0.5, blockIn(false), NAME_FLOOR)
    if (!inFont || !usual) throw new Error('no tab')
    expect(blockIn(true).width).toBe(Math.ceil(8 * MONO_ADVANCE * NAME_FLOOR + NAME_PAD * 2))
    // The tab ends as far past the words in the font as it ends past the words in the usual font.
    expect(inFont.right - blockIn(true).width).toBe(usual.right - blockIn(false).width)
    expect(inFont.right).toBeGreaterThan(usual.right)
    expect([inFont.left, inFont.top, inFont.bottom]).toEqual([usual.left, usual.top, usual.bottom])
  })

  it('hands a drawing in which no shape says the font what it was handed before, call for call', () => {
    for (const name of USUAL) drawn(painter, calls, name, false)
    expect(calls).toEqual(AS_BEFORE)
  })

  it('leaves a name with one letter that the font lacks, and a name over such a line, in the usual font', () => {
    // U+4E2D: a letter that the font does not draw.
    const outside = `Wharf ${String.fromCodePoint(0x4e2d)}`
    expect(nameInMono('mono', true, 'Wharf nine', null)).toBe(true)
    expect(nameInMono('mono', true, 'Wharf nine', 'Slipway')).toBe(true)
    expect(nameInMono('mono', true, outside, null)).toBe(false)
    expect(nameInMono('mono', true, 'Wharf nine', outside)).toBe(false)
    expect(nameInMono(undefined, true, 'Wharf nine', null)).toBe(false)
    const name: Asked = { text: outside, wrapAt: 9, drawnAt: 0.5, size: 11, bold: false, italic: false, align: 'center', under: null }
    drawn(painter, calls, name, nameInMono('mono', true, outside, null))
    expect(calls).toEqual(['lines ' + outside, `page font 500 11px ${USUAL_FACE}`, `page measure ${outside}`, `plate font 500 11px ${USUAL_FACE}`, `plate rim center ${outside} at 22.5,13.23`, `plate words center ${outside} at 22.5,13.23`, 'block 41 by 16'])
  })

  it('hands the measure no more letters for a name of 10,000 letters with no blank than the usual font does', () => {
    const long = 'k'.repeat(10_000)
    const handed = (mono: boolean): { letters: number; lines: number } => {
      const measure = breakMeasure(mono, 0.5, fontVariant(false, false))
      let letters = 0
      const lines = wrapLines(long, 6, (text) => {
        letters += text.length
        return measure(text)
      })
      return { letters, lines: lines.length }
    }
    const inFont = handed(true)
    const usual = handed(false)
    expect(inFont.letters).toBeLessThanOrEqual(usual.letters)
    expect(inFont.lines).toBeGreaterThan(usual.lines)
    // And the page's canvas is handed no letter of a line in the font.
    painter.paintName(notingPlate(calls), { lines: [long], size: 11, bold: false, italic: false, ink: INK, rim: GROUND, align: 'center', resolution: 1, mono: true })
    expect(calls.filter((call) => call.startsWith('page'))).toHaveLength(0)
  }, 20_000)
})

describe('the cuts of the monospace font that the page is asked for', () => {
  afterEach(() => vi.unstubAllGlobals())

  /** A painter of its own on a page that answers as told, with every font that the page was asked to load. */
  async function on(faces: 'declared' | 'none' | 'fails' | 'no fonts'): Promise<{ painter: Painter; loads: string[] }> {
    const loads: string[] = []
    vi.resetModules()
    vi.stubGlobal('document', faces === 'no fonts' ? { createElement: () => ({ getContext: () => null }) } : page([], faces, loads))
    return { painter: await import('./namePaint'), loads }
  }

  it('are none for 2,000 names of which none says the font, and the regular and the bold cut once where one does', async () => {
    const { painter, loads } = await on('declared')
    const names = Array.from({ length: 2000 }, () => ({ saysMono: false }))
    expect(painter.monoFontsFor(names)).toBeNull()
    await painter.loadNameFonts()
    expect(loads).toHaveLength(4)
    expect(loads.some((font) => font.includes('DejaVu'))).toBe(false)
    expect(painter.pageHasMonoFace()).toBe(false)
    const asked = painter.monoFontsFor([...names, { saysMono: true }])
    expect(asked).not.toBeNull()
    await asked
    expect(loads.slice(4)).toEqual([`400 16px ${MONO_FACE}`, `700 16px ${MONO_FACE}`])
    expect(painter.pageHasMonoFace()).toBe(true)
    // Asked once: a second drawing with such a name asks for nothing more.
    expect(painter.monoFontsFor([{ saysMono: true }])).toBeNull()
    expect(loads).toHaveLength(6)
  })

  it('leave every name in the usual font on a page that declares no such face, that fails, or that has no fonts at all', async () => {
    for (const faces of ['none', 'fails', 'no fonts'] as const) {
      const { painter } = await on(faces)
      await painter.monoFontsFor([{ saysMono: true }])
      expect(painter.pageHasMonoFace(), faces).toBe(false)
      expect(nameInMono('mono', painter.pageHasMonoFace(), 'Wharf nine', null), faces).toBe(false)
    }
  })
})
