// @vitest-environment jsdom
import { act } from 'react'
import { createRoot } from 'react-dom/client'
import type { Root } from 'react-dom/client'
import { afterEach, beforeEach, describe, expect, it } from 'vitest'
import { cornerRadius } from '../../geometry/outline'
import { bodyOutlines } from '../../geometry/shapes3d'
import { becomeOutline } from '../../model/become'
import { CONCEPTS, createDocument, createNode, KINDS } from '../../model/defaults'
import { answersRadius, RADIUS_BOUNDS, radiusDrawn } from '../../model/radiusWord'
import { fromLibrary } from '../../model/shapeWords'
import type { ID, NodeStyle, ShapeKind } from '../../model/types'
import { useRemote } from '../../remote/status'
import { useDoc } from '../../store/docStore'
import { ROW_WORDS } from '../shapeColours/words'
import { CornerRadiusRow } from './CornerRadiusRow'
import ROW_SOURCE from './CornerRadiusRow.tsx?raw'
import { CORNER_RADIUS, CORNER_RADIUS_OF_SHAPES, CUT_NEEDS_RADIUS, drawnLessSays, MIXED_CORNERS, REMOVE_CORNER_RADIUS, SQUARE_ZONE_SAYS, squareCornersSay } from './cornerRadiusWords'
import WORDS_SOURCE from './cornerRadiusWords.ts?raw'
import { ShapeColours } from './shapeBodies'

/** The row "Corner radius" of the Design tab: there only while a shown shape is of a kind whose corners follow the word. */

/**
 * A shape of the lighthouse: its kind (`crest`: artwork), its footprint and the radius that its style says; the
 * ready-made shape of the Library that it was made from and whether it is locked, where a row asks that.
 */
interface Made {
  kind: ShapeKind | 'crest'
  width?: number
  depth?: number
  radius?: number
  concept?: string
  locked?: boolean
}

const CREST = '<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 24 24"><path fill="#7c3aed" d="M4 4h16v9l-8 7-8-7z"/></svg>'
const KEEPER: Made = { kind: 'box', width: 200, depth: 120 }
const LANTERN: Made = { kind: 'roundedBox', width: 200, depth: 120 }
/** The shapes whose kind does not answer the word, each keeping the word 9 in its file. */
const DEAF: Record<ID, Made> = {
  lens: { kind: 'ellipse', radius: 9 },
  plaque: { kind: 'text', radius: 9 },
  crest: { kind: 'crest', radius: 9 },
}
/** A zone of the lighthouse that says no radius. */
const REEF: Made = { kind: 'zone', width: 600, depth: 400 }
/** The labels of the body over each of them, as they stood before the row was mounted. */
const LABELS_WITHOUT: Record<ID, string[]> = {
  lens: ['Fill', 'Border', 'Text colour', 'Text size', 'Opacity'],
  plaque: ['Border', 'Text colour', 'Text size', 'Opacity'],
  crest: ['Fill', ROW_WORDS.nameUnder, 'Text size', 'Opacity'],
}

let host: HTMLDivElement
let root: Root
const style = (id: ID): NodeStyle => useDoc.getState().doc.nodes[id].style
const says = (id: ID): boolean => Object.keys(style(id)).includes('radius')
const steps = () => useDoc.getState().past.length
const written = () => JSON.stringify(useDoc.getState().doc.nodes)
const labels = () => [...host.querySelectorAll('.k-field__label')].map((label) => label.textContent)
const number = () => host.querySelector<HTMLInputElement>(`input[aria-label="${CORNER_RADIUS_OF_SHAPES}"]`)
const removeButton = () => host.querySelector<HTMLButtonElement>(`button[aria-label="${REMOVE_CORNER_RADIUS}"]`)
const hint = () => host.querySelector('.k-field__hint')?.textContent

/** The row over the shapes of these ids, as the panel hands them: read from the drawing at every change. */
function Shown({ ids, whole }: { ids: ID[]; whole: boolean }) {
  const all = useDoc((s) => s.doc.nodes)
  const nodes = ids.map((id) => all[id])
  return whole ? <ShapeColours nodes={nodes} ids={ids} /> : <CornerRadiusRow nodes={nodes} />
}

/** Opens a lighthouse of these shapes and draws the row over all of them (`whole`: all of Look's colours). */
function open(shapes: Record<ID, Made>, whole = false): void {
  const drawing = createDocument('Lighthouse')
  const layerId = drawing.layers[0].id
  const ids = Object.keys(shapes)
  ids.forEach((id, at) => {
    const { kind, width, depth, radius, concept, locked } = shapes[id]
    const place = { id, layerId, x: at * 260, z: 0, label: id, size: { width, depth }, style: radius === undefined ? {} : { radius } }
    drawing.nodes[id] = kind === 'crest' ? createNode({ ...place, artSvg: CREST }) : createNode({ ...place, kind, concept })
    if (locked) drawing.nodes[id].locked = true
  })
  useDoc.getState().setDocument(drawing)
  act(() => root.render(<Shown ids={ids} whole={whole} />))
}

/** Types a text over what the field says; Enter commits it. */
function type(text: string): void {
  const input = number()!
  act(() => {
    input.focus()
    Object.getOwnPropertyDescriptor(HTMLInputElement.prototype, 'value')!.set!.call(input, text)
    input.dispatchEvent(new Event('input', { bubbles: true }))
  })
  act(() => input.dispatchEvent(new KeyboardEvent('keydown', { key: 'Enter', bubbles: true })))
}

/** A step key pressed `times` before it is let go. */
function step(key: 'ArrowUp' | 'ArrowDown', times = 1, shiftKey = false): void {
  const input = number()!
  act(() => input.focus())
  for (let press = 0; press < times; press++) act(() => input.dispatchEvent(new KeyboardEvent('keydown', { key, shiftKey, bubbles: true })))
  act(() => input.dispatchEvent(new KeyboardEvent('keyup', { key, shiftKey, bubbles: true })))
}

beforeEach(() => {
  ;(globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }).IS_REACT_ACT_ENVIRONMENT = true
  useRemote.setState({ connected: false })
  host = document.createElement('div')
  document.body.append(host)
  root = createRoot(host)
})

afterEach(() => {
  act(() => root.unmount())
  host.remove()
})

describe('the row "Corner radius" of the Design tab', () => {
  it.each(Object.keys(DEAF))('is not there over the %s, which keeps the word in its file: the body shows the rows that it showed', (id) => {
    open({ [id]: DEAF[id] })
    expect(host.textContent).toBe('')
    open({ [id]: DEAF[id] }, true)
    expect(labels()).toEqual(LABELS_WITHOUT[id])
    expect(host.querySelectorAll('.k-field')).toHaveLength(LABELS_WITHOUT[id].length)
  })

  it('is not there over all three together', () => {
    open(DEAF)
    expect(host.textContent).toBe('')
    open(DEAF, true)
    expect(labels()).not.toContain(CORNER_RADIUS)
    expect(number()).toBeNull()
  })

  it('stands once, right after Border, over a plain shape with square corners: it says 0 and shows no Remove', () => {
    open({ keeper: KEEPER }, true)
    expect(labels().filter((label) => label === CORNER_RADIUS)).toHaveLength(1)
    expect(labels()[labels().indexOf('Border') + 1]).toBe(CORNER_RADIUS)
    expect(number()?.value).toBe('0')
    expect(removeButton()).toBeNull()
    expect(hint()).toBeUndefined()
  })

  it.each([
    [200, 120, '16'],
    [40, 40, '11.2'],
  ])('over a shape of the rounded kind, %d by %d, that says none it says the corner of the kind: %s', (width, depth, shown) => {
    open({ lantern: { ...LANTERN, width, depth } })
    expect(number()?.value).toBe(shown)
    expect(Number(shown)).toBeCloseTo(cornerRadius('roundedBox', width, depth), 2)
    expect(says('lantern')).toBe(false)
    expect(removeButton()).toBeNull()
  })

  it('24 typed and Enter: the style says 24 in one step, Remove stands, and Undo leaves a style without the word', () => {
    open({ keeper: KEEPER })
    const before = steps()
    type('24')
    expect(style('keeper').radius).toBe(24)
    expect(steps()).toBe(before + 1)
    expect(removeButton()?.textContent).toBe('Remove')
    act(() => useDoc.getState().undo())
    expect(says('keeper')).toBe(false)
    expect(number()?.value).toBe('0')
  })

  it('Arrow Up from 24 writes 25; three presses before the key is let go are one step; Shift steps by ten', () => {
    open({ keeper: { ...KEEPER, radius: 24 } })
    step('ArrowUp')
    expect(style('keeper').radius).toBe(25)
    const before = steps()
    step('ArrowUp', 3)
    expect(style('keeper').radius).toBe(28)
    expect(steps()).toBe(before + 1)
    step('ArrowDown', 1, true)
    expect(style('keeper').radius).toBe(18)
  })

  it('from 0, over a shape that says none, Arrow Down writes nothing and files no step, and Arrow Up writes 1', () => {
    open({ keeper: KEEPER })
    const [before, drawing] = [steps(), written()]
    step('ArrowDown')
    expect([steps(), written()]).toEqual([before, drawing])
    step('ArrowUp')
    expect(style('keeper').radius).toBe(1)
    expect(steps()).toBe(before + 1)
  })

  it.each([
    ['Remove', () => act(() => removeButton()!.click())],
    ['a typed 0', () => type('0')],
  ])('%s takes the word off every shown shape of the two kinds in one step, leaves no key, and Remove is gone', (_what, takeOff) => {
    open({ keeper: { ...KEEPER, radius: 12 }, lantern: { ...LANTERN, radius: 30 }, lens: DEAF.lens })
    const [before, lens] = [steps(), JSON.stringify(style('lens'))]
    takeOff()
    expect([says('keeper'), says('lantern')]).toEqual([false, false])
    expect(JSON.stringify(style('lens'))).toBe(lens)
    expect(steps()).toBe(before + 1)
    expect(removeButton()).toBeNull()
  })

  it('three shapes of 12, 12 and 30 read Mixed, and a typed 18 lands on all three in one step', () => {
    open({ keeper: { ...KEEPER, radius: 12 }, stair: { ...KEEPER, radius: 12 }, gallery: { ...KEEPER, radius: 30 } })
    expect([number()?.value, number()?.placeholder]).toEqual(['', 'Mixed'])
    const before = steps()
    type('18')
    expect(['keeper', 'stair', 'gallery'].map((id) => style(id).radius)).toEqual([18, 18, 18])
    expect(steps()).toBe(before + 1)
    expect(number()?.value).toBe('18')
  })

  it('three of 12 read 12, and a shape that says 16 beside one whose kind draws 16 reads 16', () => {
    open({ keeper: { ...KEEPER, radius: 12 }, stair: { ...KEEPER, radius: 12 }, gallery: { ...KEEPER, radius: 12 } })
    expect(number()?.value).toBe('12')
    open({ keeper: { ...KEEPER, radius: 16 }, lantern: LANTERN })
    expect(number()?.value).toBe('16')
    expect(says('lantern')).toBe(false)
  })

  it('beside an ellipse the row stands, 18 lands on the other shape alone and the style of the ellipse is unchanged to the byte', () => {
    open({ keeper: KEEPER, lens: DEAF.lens })
    const [before, lens] = [steps(), JSON.stringify(style('lens'))]
    type('18')
    expect(style('keeper').radius).toBe(18)
    expect(JSON.stringify(style('lens'))).toBe(lens)
    expect(steps()).toBe(before + 1)
  })

  it('80 on a short side of 60 reads 80, the hint says the 30 that is drawn, and Arrow Up writes 81', () => {
    const narrow: Made = { kind: 'box', width: 100, depth: 60, radius: 80 }
    open({ keeper: narrow })
    const keeper = useDoc.getState().doc.nodes.keeper
    expect(number()?.value).toBe('80')
    expect(radiusDrawn(keeper.kind, keeper.size, keeper.style)).toBe(30)
    expect(hint()).toBe(drawnLessSays(30))
    expect(hint()).toContain('30')
    step('ArrowUp')
    expect(style('keeper').radius).toBe(81)
    open({ keeper: { ...narrow, radius: 20 } })
    expect(hint()).toBeUndefined()
  })

  it('over several shapes the hint names no number, and stands while one of them is drawn less than it says', () => {
    open({ keeper: { kind: 'box', width: 100, depth: 60, radius: 80 }, stair: { ...KEEPER, radius: 12 } })
    expect(hint()).toBe(drawnLessSays())
  })

  it('each sentence of the hint has 48 letters at the most, also with the widest number', () => {
    expect(drawnLessSays(RADIUS_BOUNDS.most).length).toBeLessThanOrEqual(48)
    expect(drawnLessSays(RADIUS_BOUNDS.most)).toContain(String(RADIUS_BOUNDS.most))
    expect(drawnLessSays().length).toBeLessThanOrEqual(48)
    expect(squareCornersSay(KINDS.box.name).length).toBeLessThanOrEqual(48)
    expect(SQUARE_ZONE_SAYS.length).toBeLessThanOrEqual(48)
    expect(MIXED_CORNERS.length).toBeLessThanOrEqual(48)
    expect(CUT_NEEDS_RADIUS.length).toBeLessThanOrEqual(48)
  })

  it('60000 typed writes the most, minus 5 typed over 24 takes the word off, and letters are put back', () => {
    open({ keeper: { ...KEEPER, radius: 24 } })
    type('60000')
    expect(style('keeper').radius).toBe(RADIUS_BOUNDS.most)
    open({ keeper: { ...KEEPER, radius: 24 } })
    const before = steps()
    type('spiral')
    expect([number()?.value, style('keeper').radius, steps()]).toEqual(['24', 24, before])
    type('-5')
    expect(says('keeper')).toBe(false)
  })

  it.each<[what: string, shape: Made, reads: string | null]>([
    ['a radius of 7.123456', { ...KEEPER, radius: 7.123456 }, '7.12'],
    ['a radius of 0.004', { ...KEEPER, radius: 0.004 }, '0'],
    ['80 on a short side of 60', { kind: 'box', width: 100, depth: 60, radius: 80 }, '80'],
    ['the most', { ...KEEPER, radius: RADIUS_BOUNDS.most }, String(RADIUS_BOUNDS.most)],
    ['a shape of the rounded kind that says none', LANTERN, '16'],
    ['an ellipse that keeps the word 9', DEAF.lens, null],
  ])('mounting the row, focusing its field, Enter and leaving it write nothing over %s', (_what, shape, reads) => {
    useDoc.getState().setDocument(createDocument('Before'))
    const before = steps()
    open({ tower: shape }, true)
    const drawing = written()
    expect(number()?.value ?? null).toBe(reads)
    const input = number()
    if (input) {
      act(() => input.focus())
      act(() => input.dispatchEvent(new KeyboardEvent('keydown', { key: 'Enter', bubbles: true })))
      act(() => input.blur())
    }
    expect(written()).toBe(drawing)
    expect(steps()).toBe(before)
  })

  it.each([
    ['the row', ROW_SOURCE],
    ['its words', WORDS_SOURCE],
  ])('the source of %s lays the word by no line of its own and names no kind', (_what, source) => {
    // The word as a key of a style, as a name between marks, or assigned: the one writer of the model alone lays it.
    expect(source).not.toMatch(/\bradius\s*:|\.radius\s*=(?!=)|['"`]radius['"`]/)
    expect(source).not.toMatch(/\bbox\b|roundedBox/i)
  })
})

describe('the row "Corner radius" over a zone', () => {
  const hints = () => [...host.querySelectorAll('.k-field__hint')].map((line) => line.textContent)

  it('stands once, right after Dashes: it says the corner of 14 of the kind and shows no Remove', () => {
    open({ reef: REEF }, true)
    expect(labels()).toEqual(['Fill', 'Border', 'Dashes', CORNER_RADIUS, 'Text colour', 'Text size', 'Opacity'])
    expect(number()?.value).toBe('14')
    expect(removeButton()).toBeNull()
    expect(hints()).toEqual([])
  })

  it('60 typed over a zone and a box together lands on both in one step, and Undo takes it off both', () => {
    open({ reef: REEF, keeper: KEEPER })
    const before = steps()
    type('60')
    expect([style('reef').radius, style('keeper').radius]).toEqual([60, 60])
    expect(steps()).toBe(before + 1)
    act(() => useDoc.getState().undo())
    expect([says('reef'), says('keeper')]).toEqual([false, false])
  })

  it('Remove gives a zone that says 60 its usual corner in one step, and Arrow Up from 14 writes 15', () => {
    open({ reef: { ...REEF, radius: 60 } })
    const before = steps()
    act(() => removeButton()?.click())
    expect(says('reef')).toBe(false)
    expect(steps()).toBe(before + 1)
    expect(number()?.value).toBe('14')
    step('ArrowUp')
    expect(style('reef').radius).toBe(15)
  })

  it('250 on a short side of 400 reads 250 and the hint says the 200 that is drawn', () => {
    open({ reef: { ...REEF, radius: 250 } })
    expect(number()?.value).toBe('250')
    expect(hints()).toEqual([drawnLessSays(200)])
  })

  it('0 typed over a zone that says none writes nothing, reads 14 and brings the line of a zone, not the line that names a kind', () => {
    open({ reef: REEF })
    const [before, drawing] = [steps(), written()]
    type('0')
    expect([steps(), written()]).toEqual([before, drawing])
    expect(number()?.value).toBe('14')
    expect(hints()).toEqual(['For square corners on a zone, type 0.1'])
    expect(hints()).toEqual([SQUARE_ZONE_SAYS])
  })

  it('the line of a zone is true: 0.1 typed lands as 0.1 in one step, the line is gone and the corner of the zone is square to a tenth of a unit', () => {
    open({ reef: REEF })
    type('0')
    const before = steps()
    type('0.1')
    expect(style('reef').radius).toBe(0.1)
    expect(steps()).toBe(before + 1)
    expect(number()?.value).toBe('0.1')
    expect(hints()).toEqual([])
    const { kind, size } = useDoc.getState().doc.nodes.reef
    const [outline] = bodyOutlines(kind, size.width, size.depth, radiusDrawn(kind, size, style('reef')))
    expect(Math.max(...outline.map((p) => Math.hypot(p.x, p.z)))).toBeGreaterThan(Math.hypot(size.width / 2, size.depth / 2) - 0.1)
  })

  it('0 typed over a zone beside a plain rounded shape brings the line that names the kind; beside a shape with square corners the line of a zone', () => {
    open({ reef: REEF, lantern: LANTERN })
    type('0')
    expect(hints()).toEqual([squareCornersSay(KINDS.box.name)])
    open({ reef: REEF, keeper: KEEPER })
    type('0')
    expect(hints()).toEqual([SQUARE_ZONE_SAYS])
  })

  it('0 typed over a zone that says 60 takes the word off in one step and the line of a zone stands', () => {
    open({ reef: { ...REEF, radius: 60 } })
    const before = steps()
    type('0')
    expect(says('reef')).toBe(false)
    expect(steps()).toBe(before + 1)
    expect(hints()).toEqual([SQUARE_ZONE_SAYS])
  })
})

describe('the line under the row after a 0 that left a round corner round', () => {
  const BEACON: Made = { kind: 'roundedBox', width: 200, depth: 120 }
  const SQUARE = squareCornersSay(KINDS.box.name)
  /** A ready-made shape of the Library that is drawn as the rounded kind: the first of the catalogue, whatever it is called. */
  const READY: Made = { ...BEACON, concept: CONCEPTS.find((concept) => concept.kind === 'roundedBox')?.id }
  const hints = () => [...host.querySelectorAll('.k-field__hint')].map((line) => line.textContent)
  /** The row drawn over some shapes of the lighthouse that is open. */
  const over = (...ids: ID[]) => act(() => root.render(<Shown ids={ids} whole={false} />))

  it.each([
    ['the row alone', false],
    ['the whole body', true],
  ])('%s over a plain rounded shape that says none: no line before a try; 0 typed writes nothing, files no step, reads 16 and brings the sentence once; 24 typed lands in one step and the line is gone', (_what, whole) => {
    open({ beacon: BEACON }, whole)
    expect(hints()).toEqual([])
    const [before, drawing] = [steps(), written()]
    type('0')
    expect([steps(), written()]).toEqual([before, drawing])
    expect(number()?.value).toBe('16')
    expect(hints()).toEqual(['For square corners, change the shape to Box'])
    type('24')
    expect(style('beacon').radius).toBe(24)
    expect(steps()).toBe(before + 1)
    expect(hints()).toEqual([])
  })

  it('over one that says 30 a typed 0 takes the word off in one step, the field says the corner of the kind and the line stands; Undo brings 30 back and the line is gone', () => {
    open({ beacon: { ...BEACON, radius: 30 } })
    const before = steps()
    type('0')
    expect([says('beacon'), steps(), number()?.value]).toEqual([false, before + 1, '16'])
    expect(hints()).toEqual([SQUARE])
    act(() => useDoc.getState().undo())
    expect(style('beacon').radius).toBe(30)
    expect(hints()).toEqual([])
  })

  it.each<[what: string, radius: number, press: () => void]>([
    ['Arrow Down over one that says 1', 1, () => step('ArrowDown')],
    ['minus 5 typed over one that says 24', 24, () => type('-5')],
  ])('%s takes the word off in one step and the line stands', (_what, radius, press) => {
    open({ beacon: { ...BEACON, radius } })
    const before = steps()
    press()
    expect([says('beacon'), steps()]).toEqual([false, before + 1])
    expect(hints()).toEqual([SQUARE])
  })

  it('Remove over one that says 24 brings no line, and neither do focusing, Enter and leaving over one that says none', () => {
    open({ beacon: { ...BEACON, radius: 24 } })
    act(() => removeButton()!.click())
    expect([says('beacon'), hints()]).toEqual([false, []])
    open({ beacon: BEACON })
    const input = number()!
    act(() => input.focus())
    act(() => input.dispatchEvent(new KeyboardEvent('keydown', { key: 'Enter', bubbles: true })))
    act(() => input.blur())
    expect(hints()).toEqual([])
  })

  it('a try that an Undo took back is forgotten by Remove: the word comes off and no line stands', () => {
    open({ beacon: { ...BEACON, radius: 30 } })
    type('0')
    act(() => useDoc.getState().undo())
    act(() => removeButton()!.click())
    expect([says('beacon'), hints()]).toEqual([false, []])
  })

  it('0 typed over a shape with square corners that says 24 takes the word off and brings no line', () => {
    open({ keeper: { ...KEEPER, radius: 24 } })
    type('0')
    expect([says('keeper'), hints()]).toEqual([false, []])
  })

  it('0 typed over a ready-made shape that is drawn rounded brings no line; over a plain one beside it, and beside a square one of 12, the line stands', () => {
    open({ kit: READY })
    const kit = useDoc.getState().doc.nodes.kit
    expect([kit.kind, fromLibrary(kit), says('kit')]).toEqual(['roundedBox', true, false])
    type('0')
    expect(hints()).toEqual([])
    open({ beacon: BEACON, kit: READY })
    type('0')
    expect(hints()).toEqual([SQUARE])
    open({ beacon: BEACON, keeper: { ...KEEPER, radius: 12 } })
    type('0')
    expect([says('keeper'), hints()]).toEqual([false, [SQUARE]])
  })

  it('after a try the row over another shape shows no line, over the first again none, and a new try there brings it', () => {
    open({ beacon: BEACON, gull: BEACON })
    over('beacon')
    type('0')
    expect(hints()).toEqual([SQUARE])
    over('gull')
    expect(hints()).toEqual([])
    over('beacon')
    expect(hints()).toEqual([])
    type('0')
    expect(hints()).toEqual([SQUARE])
  })

  it('one that says 80 on a short side of 60 beside one that says none, after a try that an Undo took back: one hint, the one of half the short side', () => {
    open({ beacon: { ...BEACON, width: 100, depth: 60, radius: 80 }, gull: BEACON })
    type('0')
    expect(hints()).toEqual([SQUARE])
    act(() => useDoc.getState().undo())
    expect(style('beacon').radius).toBe(80)
    expect(hints()).toEqual([drawnLessSays()])
  })

  it('a locked plain rounded shape takes the line as a free one does, and a typed 24 lands in one step', () => {
    open({ beacon: { ...BEACON, locked: true } })
    expect(useDoc.getState().doc.nodes.beacon.locked).toBe(true)
    const before = steps()
    type('0')
    expect(hints()).toEqual([SQUARE])
    type('24')
    expect([style('beacon').radius, steps(), hints()]).toEqual([24, before + 1, []])
  })

  it('the sentence is true: it names the one kind that answers the word and draws no corner where it says none, and a plain rounded shape made that kind has square corners', () => {
    const SIZES = [
      [200, 120],
      [40, 40],
      [900, 31],
    ]
    const answering = Object.values(KINDS).filter((spec) => answersRadius(spec.kind))
    const square = answering.filter((spec) => SIZES.every(([width, depth]) => cornerRadius(spec.kind, width, depth) === 0))
    expect(square.map((spec) => spec.name)).toEqual([KINDS.box.name])
    for (const spec of answering.filter((other) => !square.includes(other))) {
      for (const [width, depth] of SIZES) expect(cornerRadius(spec.kind, width, depth)).toBeGreaterThan(0)
    }
    expect(SQUARE).toContain(KINDS.box.name)
    open({ beacon: BEACON })
    const made = structuredClone(useDoc.getState().doc.nodes.beacon)
    becomeOutline(made, square[0].kind)
    expect([made.kind, cornerRadius(made.kind, made.size.width, made.size.depth)]).toEqual([square[0].kind, 0])
    expect(radiusDrawn(made.kind, made.size, made.style)).toBeUndefined()
  })
})
