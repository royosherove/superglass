import { readFileSync } from 'node:fs'
import { resolve } from 'node:path'
import { fileURLToPath } from 'node:url'
import { describe, expect, it } from 'vitest'
import { createEdge } from '../../model/defaults'
import { hoverColor, inkFor, mix, selectionColor } from '../../model/colors'
import { edgeLookForRole } from '../../model/factory'
import { connectorTextSize } from '../../model/textSize'
import { sourcesOf } from '../../testing/imports'
import {
  arrowSize,
  dashPattern,
  dotRadius,
  drawnDashes,
  edgeLook,
  estimateLabel,
  headThickness,
  leastLinePx,
  MIN_LINE_PX,
  ownWidth,
  strokeWidth,
  THIN_LINE_PX,
  TWO_LINES,
  twoLines,
  twoLinesNow,
} from './look'

const DARK = '#0f2440'
/** The size of the text on a connector while neither it nor its drawing says one. */
const USUAL = connectorTextSize(undefined, {})
const LIGHT = '#f3f5f9'
const IDLE = { selected: false, hovered: false }

describe('edgeLook', () => {
  it('draws an automatic colour in ink that reads on the background', () => {
    const edge = createEdge({ source: 'a', target: 'b' })
    expect(edgeLook(edge, DARK, IDLE).line).toBe(inkFor(DARK))
    expect(edgeLook(edge, LIGHT, IDLE).line).toBe(inkFor(LIGHT))
    expect(edgeLook(edge, DARK, IDLE).width).toBe(2.5)
  })

  it('keeps an explicit colour', () => {
    const edge = createEdge({ source: 'a', target: 'b', style: { color: '#e5383b' } })
    expect(edgeLook(edge, DARK, IDLE)).toEqual({ line: '#e5383b', label: '#e5383b', width: 2.5 })
  })

  it('shows the selection colour, a little thicker, and leaves the label in its own colour', () => {
    const edge = createEdge({ source: 'a', target: 'b', style: { color: '#e5383b' } })
    const look = edgeLook(edge, DARK, { ...IDLE, selected: true })
    expect(look.line).toBe(selectionColor(DARK))
    expect(look.label).toBe('#e5383b')
    expect(look.width).toBeGreaterThan(2.5)
    expect(look.width).toBeLessThanOrEqual(4)
    expect(edgeLook(edge, LIGHT, { ...IDLE, selected: true }).line).toBe(selectionColor(LIGHT))
  })

  it('shows the hover colour at the usual width, and selection wins over hover', () => {
    const edge = createEdge({ source: 'a', target: 'b' })
    expect(edgeLook(edge, DARK, { ...IDLE, hovered: true })).toMatchObject({ line: hoverColor(DARK), width: 2.5 })
    expect(edgeLook(edge, DARK, { selected: true, hovered: true }).line).toBe(selectionColor(DARK))
  })

  it('fades toward the background for the opacity of its style, line and label alike', () => {
    const half = createEdge({ source: 'a', target: 'b', style: { color: '#ffffff', opacity: 0.5 } })
    expect(edgeLook(half, DARK, IDLE).line).toBe(mix(DARK, '#ffffff', 0.5))
    expect(edgeLook(half, DARK, IDLE).label).toBe(mix(DARK, '#ffffff', 0.5))
    expect(edgeLook(half, DARK, { ...IDLE, selected: true }).label).toBe(mix(DARK, '#ffffff', 0.5))
    const none = createEdge({ source: 'a', target: 'b', style: { color: '#ffffff', opacity: -3 } })
    expect(edgeLook(none, DARK, IDLE).line).toBe(mix(DARK, '#ffffff', 0))
  })

  it('never draws a line with no width', () => {
    const edge = createEdge({ source: 'a', target: 'b', style: { width: 0 } })
    expect(edgeLook(edge, DARK, IDLE).width).toBeGreaterThan(0)
  })
})

describe('the least width of a line on the screen', () => {
  const handOff = createEdge({ source: 'a', target: 'b', style: edgeLookForRole('flow') }).style.width
  const call = createEdge({ source: 'a', target: 'b', style: edgeLookForRole('call') }).style.width

  it('in Basic is one figure for every line, whatever its width', () => {
    for (const width of [0.1, 1, call, handOff, 3.25, 4, 12, 100]) expect(leastLinePx(width, false)).toBe(MIN_LINE_PX)
  })

  it('in AI factory lets a call keep its share of a hand-off\'s: seven tenths of it', () => {
    expect(handOff).toBe(2.5)
    expect(call).toBe(1.75)
    expect(leastLinePx(handOff, true)).toBe(MIN_LINE_PX)
    expect(leastLinePx(call, true)).toBeCloseTo(MIN_LINE_PX * 0.7, 12)
    expect(leastLinePx(call, true)).toBeLessThan(leastLinePx(handOff, true))
  })

  it('draws the thinner of two thin lines thinner, down to a floor that still draws', () => {
    expect(leastLinePx(2, true)).toBeLessThan(leastLinePx(2.4, true))
    expect(leastLinePx(1.75, true)).toBeLessThan(leastLinePx(2, true))
    expect(leastLinePx(1.75, true)).toBeGreaterThan(THIN_LINE_PX)
    for (const width of [1.5, 1, 0.5, 0.1, 0]) expect(leastLinePx(width, true)).toBe(THIN_LINE_PX)
    expect(THIN_LINE_PX).toBeLessThan(MIN_LINE_PX)
  })

  it('goes by the connector\'s own width, which the mark of a selection does not change', () => {
    const edge = createEdge({ source: 'a', target: 'b', style: edgeLookForRole('call') })
    expect(ownWidth(edge)).toBe(1.75)
    // Selected, the line is drawn heavier than a hand-off; its own width, and so its least width, is a call's.
    expect(edgeLook(edge, DARK, { ...IDLE, selected: true }).width).toBeGreaterThan(2.5)
    expect(leastLinePx(strokeWidth(edge.style.dash, ownWidth(edge)), true)).toBeCloseTo(MIN_LINE_PX * 0.7, 12)
    expect(ownWidth(createEdge({ source: 'a', target: 'b', style: { width: 0 } }))).toBeGreaterThan(0)
  })

  it('holds the usual width and every heavier line to what it always was: a hand-off, a dotted relation, a heavy line', () => {
    for (const width of [2.5, 2.75, 3.25, 3.5, 6, 100]) expect(leastLinePx(width, true)).toBe(MIN_LINE_PX)
    // A width that is not a number is no thinner than anything.
    expect(leastLinePx(Number.NaN, true)).toBe(MIN_LINE_PX)
  })
})

describe('heads', () => {
  it('sizes an arrowhead so it reads next to its line', () => {
    const normal = arrowSize(2.5)
    expect(normal.length).toBeCloseTo(15, 6)
    expect(normal.width).toBeGreaterThan(2.5 * 4)
    expect(normal.width).toBeLessThan(normal.length)
    expect(normal.thickness).toBeLessThan(normal.width / 2)
  })

  it('keeps a readable head on a hairline and a modest one on a heavy line', () => {
    expect(arrowSize(0.5).length).toBeGreaterThanOrEqual(11)
    expect(arrowSize(10).length).toBeLessThan(10 * 5)
    expect(arrowSize(6).length).toBeGreaterThan(arrowSize(2).length)
  })

  it('is flat lying down and round standing on end', () => {
    expect(headThickness(12, 0)).toBeLessThan(6)
    expect(headThickness(12, 1)).toBe(12)
    expect(headThickness(12, 0.5)).toBeGreaterThan(headThickness(12, 0))
  })

  it('makes the dot at the end of a line clearly wider than the line', () => {
    expect(dotRadius(2.5) * 2).toBeGreaterThan(2.5 * 2)
    expect(dotRadius(4)).toBeGreaterThan(4)
    expect(dotRadius(0.2)).toBeGreaterThanOrEqual(3.5)
  })
})

describe('dashPattern', () => {
  it('is null for a solid line', () => {
    expect(dashPattern('solid', 2.5, 200)).toBeNull()
  })

  it('makes dashes about four widths long with gaps of about three', () => {
    const pattern = dashPattern('dashed', 2.5, 500)!
    expect(pattern.round).toBe(false)
    expect(pattern.dash / 2.5).toBeGreaterThan(3.5)
    expect(pattern.dash / 2.5).toBeLessThan(4.5)
    expect(pattern.gap / 2.5).toBeGreaterThan(2.6)
    expect(pattern.gap / 2.5).toBeLessThan(3.4)
  })

  it('fits a whole number of dashes, so the line begins and ends on one', () => {
    for (const length of [37, 80, 123.4, 500, 1217]) {
      const { dash, gap } = dashPattern('dashed', 2.5, length)!
      const count = (length + gap) / (dash + gap)
      expect(Math.abs(count - Math.round(count))).toBeLessThan(1e-9)
      expect(Math.round(count)).toBeGreaterThanOrEqual(2)
    }
  })

  it('keeps dots the same size and only stretches their spacing', () => {
    for (const length of [41, 90, 333]) {
      const pattern = dashPattern('dotted', 2.5, length)!
      expect(pattern.round).toBe(true)
      expect(pattern.dash).toBe(strokeWidth('dotted', 2.5))
      const count = (length + pattern.gap) / (pattern.dash + pattern.gap)
      expect(Math.abs(count - Math.round(count))).toBeLessThan(1e-9)
      expect(pattern.gap).toBeGreaterThan(pattern.dash * 0.8)
    }
  })

  it('copes with a line shorter than one dash', () => {
    const pattern = dashPattern('dashed', 2.5, 4)!
    expect(pattern.dash).toBe(4)
    expect(Number.isFinite(pattern.gap)).toBe(true)
    expect(dashPattern('dotted', 2.5, 0)!.dash).toBeGreaterThan(0)
  })
})

describe('drawnDashes', () => {
  const dashed = dashPattern('dashed', 2.5, 400) as NonNullable<ReturnType<typeof dashPattern>>
  const dotted = dashPattern('dotted', 2.5, 400) as NonNullable<ReturnType<typeof dashPattern>>

  it('draws dashes as they were laid out, whatever the width of the line', () => {
    expect(drawnDashes(dashed, 2.5, 2.5)).toEqual({ dash: dashed.dash, gap: dashed.gap })
    expect(drawnDashes(dashed, 9, 14.4)).toEqual({ dash: dashed.dash, gap: dashed.gap })
  })

  it('draws dots as wide as the line and as far apart as laid out, exactly as before there was a glow', () => {
    // What the line drew before a glow existed: a dot of the line's width, the gap whatever is left of the period.
    for (const width of [3.25, 3.2213, 1.15 * 5, 1.15 * 11.7]) {
      const period = dotted.dash + dotted.gap
      const drawn = drawnDashes(dotted, width, width)
      expect(drawn.dash).toBe(width)
      expect(drawn.gap).toBe(Math.max(period, width * 1.6) - width)
    }
  })

  it('keeps the dots where they stand while the line glows: heavier, never further apart or closer', () => {
    const period = dotted.dash + dotted.gap
    for (const resting of [3.25, 1.15 * 5, 1.15 * 11.7]) {
      const rest = drawnDashes(dotted, resting, resting)
      for (const glow of [0.25, 0.5, 1]) {
        const lit = drawnDashes(dotted, resting, resting * (1 + 0.6 * glow))
        // The same distance from one dot to the next …
        expect(lit.dash + lit.gap).toBeCloseTo(rest.dash + rest.gap, 9)
        expect(lit.dash + lit.gap).toBeGreaterThanOrEqual(period - 1e-9)
        // … a heavier dot, and still room between two of them.
        expect(lit.dash).toBeGreaterThan(rest.dash)
        expect(lit.gap).toBeGreaterThan(0)
      }
    }
  })

  it('lets a dot grow with the line as far as its room allows and no further', () => {
    // At its own size there is room: the dot is as wide as the glowing line.
    expect(drawnDashes(dotted, 3.25, 5.2).dash).toBe(5.2)
    // Zoomed far out the dots already stand close: they fill four fifths of their room at most.
    const far = drawnDashes(dotted, 10, 16)
    expect(far.dash).toBeCloseTo(12.8, 9)
    expect(far.gap).toBeCloseTo(3.2, 9)
  })
})

describe('labels', () => {
  it('estimates a text block from its longest line', () => {
    const one = estimateLabel('approve', USUAL)
    const two = estimateLabel('approve\nor not at all', USUAL)
    expect(two.width).toBeGreaterThan(one.width)
    expect(two.height).toBeCloseTo(one.height * 2, 9)
    expect(estimateLabel('', USUAL).width).toBeGreaterThan(0)
  })

  it('estimates a text block twice as wide and twice as high at twice the size of the text', () => {
    const usual = estimateLabel('approve\nor not at all', USUAL)
    const twice = estimateLabel('approve\nor not at all', USUAL * 2)
    expect([twice.width, twice.height]).toEqual([usual.width * 2, usual.height * 2])
  })
})

describe('the sources and the plate under the text of a line', () => {
  const ROOT = fileURLToPath(new URL('../../..', import.meta.url))
  /** Every source file under `src` that is no test, with its text. */
  const SOURCES: ReadonlyArray<readonly [file: string, text: string]> = sourcesOf('src').map((file) => [file, readFileSync(resolve(ROOT, file), 'utf8')])
  const THE_TABLE = 'src/scene/edges/look.ts'
  /** The rough box of a label in a finding of the check: nothing that is drawn, and `src/api` reads no file of the scene (src/layering.test.ts). */
  const THE_ROUGH_BOX = 'src/geometry/connectorText.ts'
  /** Plates of other texts, each with room of its own: the caption of a story slide, a name typed in a narrow place, the name of a shape, a text of a run. */
  const OTHER_PLATES = ['src/export/story/slides.ts', 'src/scene/overlay/labelPlacement.ts', 'src/scene/nodes/NodeLabel.tsx', 'src/scene/factory/stageText.ts']

  /** Each plate that a source makes for the label of a line, as written: the `plate` of a flat label, the `plateShape` of the 3D model. */
  const platesMadeIn = (text: string) => [...text.matchAll(/\bplate(?:Shape)?\s*[:=]\s*\{([^{}]*\bpadX\s*:[^{}]*)\}/g)]
  /** Whether every field of a plate but its colour is read from the table: no number and no other name. */
  const filledFromTheTable = (fields: string) =>
    fields
      .split(',')
      .map((field) => field.trim().split(/\s*:\s*/))
      .filter(([key]) => key && key !== 'color')
      .every(([, value]) => /^EDGE_LABEL\.\w+$/.test(value ?? ''))
  const readsTheTable = (text: string) => /import \{[^}]*\bEDGE_LABEL\b[^}]*\} from '(?:\.\.\/)+scene\/edges\/look'/.test(text)
  /** The function that a plate is made in, from its head down to the plate. */
  const makerOf = (text: string, at: number) => text.slice(text.lastIndexOf('\nfunction ', at), at)

  it('every maker of the plate of a flat label and of the 3D model fills it from the one table of scene/edges/look.ts', () => {
    const makers = SOURCES.filter(([, text]) => platesMadeIn(text).length > 0)
    expect(makers.map(([file]) => file)).toEqual(expect.arrayContaining(['src/export/flat/build.ts', 'src/export/glb.ts']))
    expect(makers.filter(([, text]) => !readsTheTable(text) || !platesMadeIn(text).every(([, fields]) => filledFromTheTable(fields))).map(([file]) => file)).toEqual([])
  })

  it('a maker of the plate of a flat label takes the line height of its text from the table too', () => {
    const flat = SOURCES.flatMap(([file, text]) => platesMadeIn(text).filter(([plate]) => plate.startsWith('plate:')).map((plate) => [file, makerOf(text, plate.index)] as const))
    expect(flat.length).toBeGreaterThan(0)
    expect(flat.filter(([, maker]) => !/\blineHeight = [^\n]*\bEDGE_LABEL\.lineHeight\b/.test(maker) || /\bLINE_HEIGHT\b/.test(maker)).map(([file]) => file)).toEqual([])
  })

  it('every file of the stage that measures the text of a line takes the room of its plate from the table', () => {
    const measure = SOURCES.filter(([file, text]) => file.startsWith('src/scene/') && file !== THE_TABLE && text.includes('estimateLabel('))
    expect(measure.length).toBeGreaterThan(3)
    expect(measure.filter(([, text]) => !text.includes('EDGE_LABEL.padX') || !text.includes('EDGE_LABEL.padY')).map(([file]) => file)).toEqual([])
  })

  it('the table is declared once, and once more for the rough box of a label that the check reads', () => {
    expect(SOURCES.filter(([, text]) => /\bEDGE_LABEL\s*=/.test(text)).map(([file]) => file)).toEqual([THE_ROUGH_BOX, THE_TABLE])
  })

  it('the plates of other texts keep room of their own: they make no plate of a line and read nothing of the table', () => {
    const others = SOURCES.filter(([file]) => OTHER_PLATES.includes(file))
    expect(others.map(([file]) => file).sort()).toEqual([...OTHER_PLATES].sort())
    expect(others.filter(([, text]) => platesMadeIn(text).length > 0 || text.includes('EDGE_LABEL') || text.includes('estimateLabel(')).map(([file]) => file)).toEqual([])
  })
})

describe('the label of a connector that says colours for its text', () => {
  it('is in the colour of the text at rest, selected and under the pointer, and in the ink of its plate where only the plate says a colour', () => {
    const own = createEdge({ id: 'e', source: 'a', target: 'b', style: { color: '#e5383b', textColor: '#ffe066' } })
    for (const state of [IDLE, { ...IDLE, selected: true }, { ...IDLE, hovered: true }]) expect(edgeLook(own, DARK, state).label).toBe('#ffe066')
    const plated = createEdge({ id: 'e', source: 'a', target: 'b', style: { color: '#e5383b', textBackground: '#ffe066' } })
    expect(edgeLook(plated, DARK, IDLE)).toMatchObject({ label: inkFor('#ffe066'), line: '#e5383b' })
  })
})

describe('a connector that is drawn as two lines', () => {
  const says = { means: 'trusts' as const }

  it('is one that means trusts and no other: the word alone decides', () => {
    expect(twoLines({}, 2.5)).toBeNull()
    expect(twoLines({ means: 'TRUSTS' as never }, 2.5)).toBeNull()
    expect(twoLines(says, 2.5)).not.toBeNull()
    // A role or a look beside the word changes nothing: only the word is asked.
    expect(twoLines({ ...createEdge({ source: 'a', target: 'b', style: { dash: 'dotted' } }), means: 'trusts' }, 2.5)).toEqual(twoLines(says, 2.5))
  })

  it('is two lines of half its width with a gap of four fifths of it between them', () => {
    expect(twoLines(says, 2.5)).toEqual({ whole: 4.5, gap: 2 })
    expect(twoLines(says, 6)).toEqual({ whole: 10.8, gap: 6 * TWO_LINES.gap })
  })

  it('keeps a line and a gap that read on a hairline, and a gap inside the pair at every width', () => {
    expect(twoLines(says, 0.1)).toEqual({ whole: TWO_LINES.leastGap + 2 * TWO_LINES.leastLine, gap: TWO_LINES.leastGap })
    for (const width of [0.1, 1, 1.75, 2.5, 3.5, 6, 20, 40]) {
      const pair = twoLines(says, width)!
      expect(pair.gap).toBeGreaterThan(0)
      expect(pair.gap).toBeLessThan(pair.whole)
      // The head of today is never narrower than the pair, at rest or lit.
      expect(arrowSize(width).width).toBeGreaterThan(pair.whole * 1.6)
    }
  })

  it('keeps a width on the screen that reads as two down to a third of the size, is one line under a quarter as a connector that says nothing, and closes its gap between the two', () => {
    const { heldPx, heldDownTo, oneUnder } = TWO_LINES
    for (const width of [2.5, 1]) {
      const pair = twoLines(says, width)!
      const share = pair.gap / pair.whole
      /** What the pair is at a zoom, in pixels of the screen; its one line is never under the least of every line. */
      const at = (zoom: number) => {
        const now = twoLinesNow(pair, Math.max(width, MIN_LINE_PX / zoom), 1 / zoom)
        return { px: now.width * zoom, gap: now.gap }
      }
      // At its own size and larger: the pair as the table says it.
      expect(at(1)).toEqual({ px: pair.whole, gap: share })
      expect(at(2).px).toBeCloseTo(2 * pair.whole, 9)
      // At a half and at a third: held at the pixels that read as two, the gap its whole share.
      for (const zoom of [0.5, heldDownTo]) {
        expect(at(zoom).px).toBeCloseTo(heldPx, 9)
        expect(at(zoom).gap).toBeCloseTo(share, 9)
      }
      // At a quarter and under: one line, as wide as a connector that says nothing is there.
      for (const zoom of [oneUnder, 0.2, 0.05]) {
        expect(at(zoom).px).toBeCloseTo(MIN_LINE_PX, 9)
        expect(at(zoom).gap).toBe(0)
      }
      // Between the two nothing jumps: the width and the gap go from one to the other.
      let last = at(oneUnder)
      for (let step = 1; step <= 20; step++) {
        const now = at(oneUnder + ((heldDownTo - oneUnder) * step) / 20)
        expect(now.px).toBeGreaterThan(last.px)
        expect(now.px - last.px).toBeLessThan(0.2)
        expect(now.gap).toBeGreaterThan(last.gap)
        expect(now.gap - last.gap).toBeLessThan(0.05)
        last = now
      }
      expect(last.px).toBeCloseTo(heldPx, 9)
    }
  })
})
