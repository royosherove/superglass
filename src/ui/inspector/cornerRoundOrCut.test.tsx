// @vitest-environment jsdom
import { act } from 'react'
import { createRoot } from 'react-dom/client'
import type { Root } from 'react-dom/client'
import { afterEach, beforeEach, describe, expect, it } from 'vitest'
import { applyOps } from '../../api/ops'
import { createDocument, createNode } from '../../model/defaults'
import { cornerHanded, CUT_CORNER } from '../../model/radiusWord'
import { LATER_WORDS } from '../../model/testing/cornerWords'
import type { ID, NodeStyle, ShapeKind } from '../../model/types'
import { serializeDocument } from '../../model/validate'
import { useRemote } from '../../remote/status'
import { useDoc } from '../../store/docStore'
import { CornerRadiusRow } from './CornerRadiusRow'
import { CORNER_RADIUS, CORNER_RADIUS_OF_SHAPES, cornersHeard, CUT_CORNERS, CUT_NEEDS_RADIUS, drawnLessSays, MIXED_CORNERS, ROUND_CORNERS, SQUARE_ZONE_SAYS } from './cornerRadiusWords'
import { ShapeColours } from './shapeBodies'

/** The pair of pictures in the row "Corner radius" of the Design tab: round corners or corners cut straight. */

/** A shape of the ferry: its kind (`flag`: artwork), its footprint, and what its style says of its radius and of its corners. */
interface Made {
  kind: ShapeKind | 'flag'
  width?: number
  depth?: number
  radius?: number
  corner?: string
  locked?: boolean
}

const FLAG = '<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 24 24"><path fill="#b4532a" d="M5 3h14l-4 5 4 5H5z"/></svg>'
const HULL: Made = { kind: 'box', width: 200, depth: 120 }
const CABIN: Made = { kind: 'roundedBox', width: 200, depth: 120 }
const HARBOUR: Made = { kind: 'zone', width: 600, depth: 400 }
/** The shapes whose kind does not answer the word, each keeping a radius and a cut in its file. */
const DEAF: Record<ID, Made> = {
  buoy: { kind: 'ellipse', radius: 9, corner: CUT_CORNER },
  sign: { kind: 'text', radius: 9, corner: CUT_CORNER },
  flag: { kind: 'flag', radius: 9, corner: CUT_CORNER },
}

let host: HTMLDivElement
let root: Root
const style = (id: ID): NodeStyle => useDoc.getState().doc.nodes[id].style
/** Whether the style of a shape holds the key of the word for its corners, whatever it says there. */
const says = (id: ID): boolean => Object.keys(style(id)).includes('corner')
const steps = () => useDoc.getState().past.length
const written = (id: ID) => JSON.stringify(useDoc.getState().doc.nodes[id])
const saved = () => serializeDocument(useDoc.getState().doc)
/** One shape as the save of the drawing writes it. */
const savedShape = (id: ID) => JSON.stringify((JSON.parse(saved()) as { nodes: Record<ID, unknown> }).nodes[id])
const labels = () => [...host.querySelectorAll('.k-field__label')].map((label) => label.textContent)
const pairs = () => [...host.querySelectorAll<HTMLElement>('[role="radiogroup"]')].filter((group) => group.getAttribute('aria-label')?.startsWith(cornersHeard(false)))
const picture = (word: string) => pairs()[0].querySelector<HTMLButtonElement>(`[role="radio"][aria-label="${word}"]`)!
const chosen = () => [...pairs()[0].querySelectorAll('[role="radio"][aria-checked="true"]')].map((radio) => radio.getAttribute('aria-label'))
const heard = () => pairs()[0].getAttribute('aria-label')
const hints = () => [...host.querySelectorAll('.k-field__hint')].map((line) => line.textContent)
const press = (word: string) => act(() => picture(word).click())
const undo = () => act(() => useDoc.getState().undo())

/** The row over the shapes of these ids, as the panel hands them: read from the drawing at every change. */
function Shown({ ids, whole }: { ids: ID[]; whole: boolean }) {
  const all = useDoc((s) => s.doc.nodes)
  const nodes = ids.map((id) => all[id])
  return whole ? <ShapeColours nodes={nodes} ids={ids} /> : <CornerRadiusRow nodes={nodes} />
}

/** Opens a ferry of these shapes and draws the row over all of them (`whole`: all of Look's colours). */
function open(shapes: Record<ID, Made>, whole = false): void {
  const drawing = createDocument('Ferry')
  const layerId = drawing.layers[0].id
  const ids = Object.keys(shapes)
  ids.forEach((id, at) => {
    const { kind, width, depth, radius, corner, locked } = shapes[id]
    const said: Partial<NodeStyle> = { ...(radius === undefined ? {} : { radius }), ...(corner === undefined ? {} : { corner }) }
    const place = { id, layerId, x: at * 700, z: 0, label: id, size: { width, depth }, style: said }
    drawing.nodes[id] = kind === 'flag' ? createNode({ ...place, artSvg: FLAG }) : createNode({ ...place, kind })
    if (locked) drawing.nodes[id].locked = true
  })
  useDoc.getState().setDocument(drawing)
  act(() => root.render(<Shown ids={ids} whole={whole} />))
}

/** Types a text over the number of the row; Enter commits it. */
function type(text: string): void {
  const input = host.querySelector<HTMLInputElement>(`input[aria-label="${CORNER_RADIUS_OF_SHAPES}"]`)!
  act(() => {
    input.focus()
    Object.getOwnPropertyDescriptor(HTMLInputElement.prototype, 'value')!.set!.call(input, text)
    input.dispatchEvent(new Event('input', { bubbles: true }))
  })
  act(() => input.dispatchEvent(new KeyboardEvent('keydown', { key: 'Enter', bubbles: true })))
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

describe('round or cut corners in the row "Corner radius"', () => {
  it.each(Object.keys(DEAF))('over the %s, which keeps a cut in its file, there is no pair and no row', (id) => {
    open({ [id]: DEAF[id] })
    expect(host.textContent).toBe('')
    open({ [id]: DEAF[id] }, true)
    expect(pairs()).toHaveLength(0)
    expect(labels()).not.toContain(CORNER_RADIUS)
  })

  it('over a box the body has the six fields with the labels that it had, and the one pair stands inside the row', () => {
    open({ hull: HULL }, true)
    expect(labels()).toEqual(['Fill', 'Border', CORNER_RADIUS, 'Text colour', 'Text size', 'Opacity'])
    expect(host.querySelectorAll('.k-field')).toHaveLength(6)
    expect(pairs()).toHaveLength(1)
    const row = pairs()[0].closest('.k-field')
    expect(row?.querySelector('.k-field__label')?.textContent).toBe(CORNER_RADIUS)
    expect([...pairs()[0].querySelectorAll('[role="radio"]')].map((radio) => radio.getAttribute('aria-label'))).toEqual([ROUND_CORNERS, CUT_CORNERS])
    expect(pairs()[0].querySelectorAll('svg')).toHaveLength(2)
  })

  it('over a box that says 24 a press of Cut lays the word in one step and keeps the radius; Undo leaves no key; Round takes it off in one step', () => {
    open({ hull: { ...HULL, radius: 24 } })
    expect(chosen()).toEqual([ROUND_CORNERS])
    const before = steps()
    press(CUT_CORNERS)
    expect([style('hull').corner, style('hull').radius, steps(), chosen()]).toEqual([CUT_CORNER, 24, before + 1, [CUT_CORNERS]])
    undo()
    expect([says('hull'), style('hull').radius, chosen()]).toEqual([false, 24, [ROUND_CORNERS]])
    press(CUT_CORNERS)
    const cut = steps()
    press(ROUND_CORNERS)
    expect([says('hull'), style('hull').radius, steps(), chosen()]).toEqual([false, 24, cut + 1, [ROUND_CORNERS]])
  })

  it.each([
    ['Round over round corners', undefined, ROUND_CORNERS],
    ['Cut over cut corners', CUT_CORNER, CUT_CORNERS],
  ])('a press of %s writes nothing and files no step', (_what, corner, word) => {
    open({ hull: { ...HULL, radius: 24, corner } })
    const [before, was] = [steps(), written('hull')]
    press(word)
    expect([steps(), written('hull')]).toEqual([before, was])
  })

  it('over three shapes of which two say cut neither is chosen and Mixed is heard and said; Cut lays the word on all in one step and Undo gives each what it had', () => {
    open({ hull: { ...HULL, radius: 24, corner: CUT_CORNER }, cabin: CABIN, harbour: { ...HARBOUR, corner: CUT_CORNER } })
    expect(chosen()).toEqual([])
    expect(heard()).toBe(cornersHeard(true))
    expect(heard()).toContain(MIXED_CORNERS)
    expect(hints()).toEqual([MIXED_CORNERS])
    const ids = ['hull', 'cabin', 'harbour']
    const [before, was] = [steps(), ids.map(written)]
    press(CUT_CORNERS)
    expect([ids.map((id) => style(id).corner), steps(), chosen(), heard(), hints()]).toEqual([[CUT_CORNER, CUT_CORNER, CUT_CORNER], before + 1, [CUT_CORNERS], cornersHeard(false), []])
    undo()
    expect(ids.map(written)).toEqual(was)
  })

  it('Mixed is heard with the pair also while another line stands under the row', () => {
    open({ hull: { kind: 'box', width: 100, depth: 60, radius: 80, corner: CUT_CORNER }, cabin: CABIN })
    expect([hints(), heard()]).toEqual([[drawnLessSays()], cornersHeard(true)])
  })

  it.each([CUT_CORNERS, ROUND_CORNERS])('beside an ellipse a press of %s writes the other shape alone: the ellipse is unchanged to the byte', (word) => {
    open({ hull: { ...HULL, radius: 24, corner: word === CUT_CORNERS ? undefined : CUT_CORNER }, buoy: { kind: 'ellipse', radius: 9, corner: LATER_WORDS[2] } })
    const [before, was] = [steps(), written('buoy')]
    press(word)
    expect([style('hull').corner, steps(), written('buoy')]).toEqual([word === CUT_CORNERS ? CUT_CORNER : undefined, before + 1, was])
  })

  it('a plain box with no radius: Cut lays the word, the line says why nothing shows, the stage is handed a cut with no size, and a typed 24 takes the line away', () => {
    open({ hull: HULL })
    expect(hints()).toEqual([])
    press(CUT_CORNERS)
    const hull = useDoc.getState().doc.nodes.hull
    expect([hull.style.corner, hints()]).toEqual([CUT_CORNER, [CUT_NEEDS_RADIUS]])
    expect(cornerHanded(hull.kind, hull.size, hull.style)).toEqual({ size: undefined, cut: true })
    type('24')
    expect([style('hull').radius, style('hull').corner, hints()]).toEqual([24, CUT_CORNER, []])
  })

  it.each<[what: string, shape: Made]>([
    ['a rounded box', CABIN],
    ['a zone', HARBOUR],
  ])('%s with no radius is cut by the corner of its kind and brings no line', (_what, shape) => {
    open({ it: shape })
    press(CUT_CORNERS)
    expect([style('it').corner, chosen(), hints()]).toEqual([CUT_CORNER, [CUT_CORNERS], []])
  })

  it.each(LATER_WORDS)('a shape that keeps the word %s of a later build reads Round; Round beside a cut shape takes the cut off and leaves that word and its save as they were; Cut lays cut on both in one step', (word) => {
    open({ later: { ...HULL, radius: 24, corner: word } })
    expect(chosen()).toEqual([ROUND_CORNERS])
    const alone = saved()
    press(ROUND_CORNERS)
    expect(saved()).toBe(alone)

    open({ later: { ...HULL, radius: 24, corner: word }, hull: { ...HULL, radius: 24, corner: CUT_CORNER } })
    expect(chosen()).toEqual([])
    const [before, was, file] = [steps(), written('later'), savedShape('later')]
    expect(file).toContain(`"corner":${JSON.stringify(word)}`)
    press(ROUND_CORNERS)
    expect([style('later').corner, written('later'), says('hull'), steps(), chosen()]).toEqual([word, was, false, before + 1, [ROUND_CORNERS]])
    expect(savedShape('later')).toBe(file)
    press(CUT_CORNERS)
    expect([style('later').corner, style('hull').corner, steps()]).toEqual([CUT_CORNER, CUT_CORNER, before + 2])
  })

  it('the word is laid on a locked box as a typed radius is, in one step', () => {
    open({ hull: { ...HULL, radius: 24, locked: true } })
    const before = steps()
    press(CUT_CORNERS)
    expect([useDoc.getState().doc.nodes.hull.locked, style('hull').corner, steps()]).toEqual([true, CUT_CORNER, before + 1])
  })

  it.each<[what: string, shapes: Record<ID, Made>, typed: string | undefined, says: string[]]>([
    ['a round box that says 24', { hull: { ...HULL, radius: 24 } }, undefined, []],
    ['a cut box that says 24', { hull: { ...HULL, radius: 24, corner: CUT_CORNER } }, undefined, []],
    ['a cut box with no radius', { hull: { ...HULL, corner: CUT_CORNER } }, undefined, [CUT_NEEDS_RADIUS]],
    ['a cut box drawn less than it says', { hull: { kind: 'box', width: 100, depth: 60, radius: 80, corner: CUT_CORNER } }, undefined, [drawnLessSays(30)]],
    ['a cut box with no radius beside a round one', { hull: { ...HULL, corner: CUT_CORNER }, cabin: CABIN }, undefined, [MIXED_CORNERS]],
    ['a cut box with no radius beside a cut zone', { hull: { ...HULL, corner: CUT_CORNER }, harbour: { ...HARBOUR, corner: CUT_CORNER } }, undefined, [CUT_NEEDS_RADIUS]],
    ['a cut zone after a typed 0 beside a round box', { harbour: { ...HARBOUR, corner: CUT_CORNER }, hull: { ...HULL, radius: 24 } }, '0', [SQUARE_ZONE_SAYS]],
    ['a cut box after a typed 0', { hull: { ...HULL, radius: 24, corner: CUT_CORNER } }, '0', [CUT_NEEDS_RADIUS]],
  ])('one line at the most under the row, 48 letters at the most: %s', (_what, shapes, typed, says) => {
    open(shapes)
    if (typed !== undefined) type(typed)
    expect(hints()).toEqual(says)
    for (const line of hints()) expect(line?.length).toBeLessThanOrEqual(48)
  })

  it('the pair is one stop of Tab, on the chosen picture or on the first where neither is, and the arrow keys press it', () => {
    const stops = () => [...pairs()[0].querySelectorAll<HTMLButtonElement>('[role="radio"]')].filter((radio) => radio.tabIndex === 0 && !radio.disabled).map((radio) => radio.getAttribute('aria-label'))
    open({ hull: { ...HULL, radius: 24 }, cabin: { ...CABIN, corner: CUT_CORNER } })
    expect(stops()).toEqual([ROUND_CORNERS])
    open({ hull: { ...HULL, radius: 24, corner: CUT_CORNER } })
    expect(stops()).toEqual([CUT_CORNERS])
    const before = steps()
    act(() => picture(CUT_CORNERS).focus())
    act(() => picture(CUT_CORNERS).dispatchEvent(new KeyboardEvent('keydown', { key: 'ArrowLeft', bubbles: true })))
    expect([says('hull'), steps(), stops(), document.activeElement?.getAttribute('aria-label')]).toEqual([false, before + 1, [ROUND_CORNERS], ROUND_CORNERS])
    act(() => picture(ROUND_CORNERS).dispatchEvent(new KeyboardEvent('keydown', { key: 'ArrowRight', bubbles: true })))
    expect([style('hull').corner, steps()]).toEqual([CUT_CORNER, before + 2])
  })
})

describe('what a press lays is what an operation lays', () => {
  const byOperation = (corner: string) => applyOps(useDoc.getState().doc, [{ op: 'updateShape', shape: 'it', style: { corner } }]).doc
  const keys = (doc: { nodes: Record<ID, { style: object }> }) => Object.entries(doc.nodes.it.style)

  it.each<[what: string, shape: Made]>([
    ['a box', HULL],
    ['a box that says 24', { ...HULL, radius: 24 }],
    ['a rounded box', CABIN],
    ['a rounded box that says 24', { ...CABIN, radius: 24 }],
    ['a zone', HARBOUR],
    ['a zone that says 24', { ...HARBOUR, radius: 24 }],
  ])('over %s the style after Cut and after Round is equal, key for key, to the style after the operation, and both drawings save to the same bytes', (_what, shape) => {
    open({ it: shape })
    for (const [word, corner] of [
      [CUT_CORNERS, 'cut'],
      [ROUND_CORNERS, 'round'],
    ]) {
      const operated = byOperation(corner)
      press(word)
      expect(keys(useDoc.getState().doc)).toEqual(keys(operated))
      expect(saved()).toBe(serializeDocument(operated))
    }
    expect(says('it')).toBe(false)
  })
})
