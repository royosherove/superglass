// @vitest-environment jsdom
import { act } from 'react'
import { createRoot } from 'react-dom/client'
import type { Root } from 'react-dom/client'
import { afterEach, beforeEach, describe, expect, it } from 'vitest'
import { REMOVE_GRADIENT } from '../../commands/defs/gradientWords'
import { createDocument, createNode, PALETTE } from '../../model/defaults'
import { FILL_DIRECTIONS, FILL_RUN_WORDS, shapeFillRun, withFillRun } from '../../model/fillRun'
import type { FillDirection, FillRunSaid } from '../../model/fillRun'
import type { ArchDocument, ID, ShapeKind } from '../../model/types'
import { serializeDocument } from '../../model/validate'
import { useDoc } from '../../store/docStore'
import { startStoreSync } from '../../store/sync'
import { useUI } from '../../store/uiStore'
import { Inspector } from '../Inspector'
import { layDrawingLook } from '../look/drawingLook'
import { FIRST_COLOUR, GRADIENT_DIRECTION, SECOND_COLOUR } from './FillRunRow'

const FRUIT: Readonly<Record<string, string>> = { pear: '#2f855a', plum: '#6b21a8', fig: '#B4530A', lime: '#9c3', quince: '#0369a1' }
const SEAL = '<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 24 24"><circle fill="#0369a1" cx="12" cy="12" r="9"/></svg>'

/** An orchard of one layer: five boxes (one fill written in capitals, one with three digits), a can, a text and a picture. */
function orchard(): ArchDocument {
  const drawing = createDocument('Orchard')
  const layerId = drawing.layers[0].id
  const shape = (id: ID, kind: ShapeKind, fill: string, at: number) => createNode({ id, layerId, kind, x: at * 220, z: 0, label: id, style: { fill } })
  const shapes = [
    ...Object.entries(FRUIT).map(([id, fill], at) => shape(id, 'box', fill, at)),
    shape('cask', 'cylinder', '#57534e', 5),
    createNode({ id: 'sign', layerId, kind: 'text', x: 6 * 220, z: 0, label: 'sign' }),
    createNode({ id: 'seal', layerId, x: 7 * 220, z: 0, label: 'seal', artSvg: SEAL }),
    shape('paddock', 'zone', '#dcfce7', 8),
  ]
  for (const made of shapes) drawing.nodes[made.id] = made
  return drawing
}

let host: HTMLDivElement
let root: Root
let stopSync: () => void

const select = (nodeIds: ID[]) => act(() => useUI.getState().select({ nodeIds }))
const click = (element: Element | null | undefined) => act(() => element?.dispatchEvent(new MouseEvent('click', { bubbles: true })))
/** The row Fill of the panel. */
const fillRow = () => [...host.querySelectorAll('.k-field')].find((field) => field.querySelector('.k-field__label')?.textContent === 'Fill')
/** The markup of the row Fill, with the ids that React makes for a label and a hint left out: they follow the place of the row in the panel. */
const markup = () => fillRow()?.outerHTML.replace(/ (id|aria-labelledby|aria-describedby)="[^"]*"/g, '')

beforeEach(() => {
  ;(globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }).IS_REACT_ACT_ENVIRONMENT = true
  ;(globalThis as { ResizeObserver?: unknown }).ResizeObserver ??= class {
    observe() {}
    unobserve() {}
    disconnect() {}
  }
  Element.prototype.scrollIntoView ??= () => {}
  useDoc.getState().setDocument(orchard())
  useUI.setState({ appMode: 'basic', selection: { nodeIds: [], edgeIds: [] }, activeLayerId: useDoc.getState().doc.layers[0].id, editing: null, diagramTransition: null })
  stopSync = startStoreSync()
  host = document.createElement('div')
  document.body.append(host)
  root = createRoot(host)
  act(() => root.render(<Inspector />))
})

afterEach(() => {
  act(() => root.unmount())
  host.remove()
  stopSync()
})

/** The row Fill as it stood before it showed a gradient, for five selections of which none has one: its markup to the letter. */
const AS_BEFORE: ReadonlyArray<[string, ID[], string]> = [
  ['a box', ['pear'], '<div class="k-field"><span class="k-field__label">Fill</span><div class="k-field__control"><button type="button" class="k-colorfield k-colorfield--value" aria-label="Fill: #2F855A" data-k-control="" aria-haspopup="dialog" aria-expanded="false"><span class="k-chip" style="--k-swatch: #2f855a;" aria-hidden="true"></span><span class="k-colorfield__text">#2F855A</span></button></div></div>'],
  ['a can', ['cask'], '<div class="k-field"><span class="k-field__label">Fill</span><div class="k-field__control"><button type="button" class="k-colorfield k-colorfield--value" aria-label="Fill: #57534E" data-k-control="" aria-haspopup="dialog" aria-expanded="false"><span class="k-chip" style="--k-swatch: #57534e;" aria-hidden="true"></span><span class="k-colorfield__text">#57534E</span></button></div></div>'],
  ['a text beside a box', ['sign', 'plum'], '<div class="k-field"><span class="k-field__label">Fill</span><div class="k-field__control"><button type="button" class="k-colorfield k-colorfield--value insp-mixed" aria-label="Fill: Mixed" data-k-control="" aria-haspopup="dialog" aria-expanded="false"><span class="k-chip" style="--k-swatch: Mixed;" aria-hidden="true"></span><span class="k-colorfield__text">Mixed</span></button></div></div>'],
  ['a picture alone', ['seal'], '<div class="k-field"><span class="k-field__label">Fill</span><div class="k-field__control"><button type="button" class="k-colorfield k-colorfield--value" aria-label="Colour of the artwork\'s body: #0369A1" data-k-control="" aria-haspopup="dialog" aria-expanded="false"><span class="k-chip" style="--k-swatch: #0369a1;" aria-hidden="true"></span><span class="k-colorfield__text">#0369A1</span></button></div></div>'],
  ['two boxes of unlike fills', ['pear', 'quince'], '<div class="k-field"><span class="k-field__label">Fill</span><div class="k-field__control"><button type="button" class="k-colorfield k-colorfield--value insp-mixed" aria-label="Fill: Mixed" data-k-control="" aria-haspopup="dialog" aria-expanded="false"><span class="k-chip" style="--k-swatch: Mixed;" aria-hidden="true"></span><span class="k-colorfield__text">Mixed</span></button></div></div>'],
]

/** A gradient of the orchard: from blossom into bark, toward the left. */
const BLOOM: FillRunSaid = { from: '#fbcfe8', to: '#44403c', direction: 'left' }
/** Two colours of the palette of the fills that a person chooses in these rows. */
const [, , , , , AMBER, , , TEAL] = PALETTE
const RUN_WORDS = Object.values(FILL_RUN_WORDS)

const node = (id: ID) => useDoc.getState().doc.nodes[id]
const text = () => serializeDocument(useDoc.getState().doc)
const steps = () => useDoc.getState().past.length
const run = (id: ID) => shapeFillRun(node(id))
const wordsOf = (id: ID) => RUN_WORDS.filter((word) => word in node(id).style)
/** Lays a gradient on shapes as the one writer lays it, with the first colour as it is handed in. */
const lay = (ids: ID[], said: (id: ID) => FillRunSaid) =>
  act(() =>
    useDoc.getState().apply((draft) => {
      for (const id of ids) draft.nodes[id].style = withFillRun(draft.nodes[id].style, said(id))
    }),
  )
const field = (label: string) => fillRow()?.querySelector<HTMLButtonElement>(`button[aria-label^="${label}"]`)
/** Chooses a colour of the palette in a colour field of the row: the palette stays open after a choice. */
function choose(label: string, swatch: { name: string }): void {
  if (field(label)?.getAttribute('aria-expanded') !== 'true') click(field(label))
  click(document.querySelector(`[role="radiogroup"][aria-label="${label}"] [role="radio"][aria-label="${swatch.name}"]`))
}
const arrows = () => [...(fillRow()?.querySelectorAll<HTMLButtonElement>(`[role="radiogroup"][aria-label="${GRADIENT_DIRECTION}"] [role="radio"]`) ?? [])]
const arrow = (direction: FillDirection) => arrows()[FILL_DIRECTIONS.indexOf(direction)]
const marked = () => FILL_DIRECTIONS.filter((_direction, at) => arrows()[at]?.getAttribute('aria-checked') === 'true')
const remove = () => fillRow()?.querySelector<HTMLButtonElement>(`button[aria-label="${REMOVE_GRADIENT}"]`)
const said = (control: Element | null | undefined) => control?.getAttribute('aria-label') ?? ''
const hint = () => fillRow()?.querySelector('.k-field__hint')?.textContent

describe('the row Fill where no selected shape has a gradient', () => {
  it.each(AS_BEFORE)('is the row as it stood, to the letter of its markup: %s', (_selected, ids, before) => {
    select(ids)
    expect(markup()).toBe(before)
  })

  it('is that row too for a box that has a gradient selected with one that has none', () => {
    lay(['pear'], () => BLOOM)
    select(['pear', 'quince'])
    expect([fillRow()?.querySelectorAll('button').length, said(fillRow()?.querySelector('button')), arrows().length]).toEqual([1, 'Fill: Mixed', 0])
  })
})

describe('the row Fill while the fill of every selected shape has a gradient', () => {
  it('shows two colours, four arrows of which the one that stands is marked, and Remove: seven controls, each said by a name of its own', () => {
    lay(['pear'], () => BLOOM)
    select(['pear'])
    const names = [said(field(FIRST_COLOUR)), said(field(SECOND_COLOUR)), ...arrows().map(said), said(remove())]
    expect(names).toEqual([`${FIRST_COLOUR}: #FBCFE8`, `${SECOND_COLOUR}: #44403C`, 'Top to bottom', 'Left to right', 'Bottom to top', 'Right to left', REMOVE_GRADIENT])
    expect(new Set(names).size).toBe(7)
    expect([fillRow()?.querySelectorAll('button').length, marked(), remove()?.textContent, hint()]).toEqual([7, ['left'], 'Remove', undefined])
    // The colour between the two, which is the fill of the shape, is shown nowhere in the row.
    expect(fillRow()?.outerHTML.toLowerCase()).not.toContain(node('pear').style.fill.toLowerCase())
  })

  it('shows the two colours, the four arrows and Remove on a zone that has a gradient, and Remove gives its first colour back', () => {
    const before = text()
    lay(['paddock'], (id) => ({ from: node(id).style.fill, to: '#166534' }))
    select(['paddock'])
    expect([said(field(FIRST_COLOUR)), said(field(SECOND_COLOUR)), marked(), arrows().length]).toEqual([`${FIRST_COLOUR}: #DCFCE7`, `${SECOND_COLOUR}: #166534`, ['down'], 4])
    click(remove())
    expect(text()).toBe(before)
    expect([fillRow()?.querySelectorAll('button').length, said(fillRow()?.querySelector('button'))]).toEqual([1, 'Fill: #DCFCE7'])
  })

  it('writes a colour chosen in the first field, then in the second, each in one step: both ends and the middle, the other end as it is written', () => {
    lay(['fig'], (id) => ({ from: FRUIT[id], to: BLOOM.to, direction: 'up' }))
    select(['fig'])
    const before = text()
    const stepsBefore = steps()
    choose(SECOND_COLOUR, TEAL)
    expect([node('fig').style.fillFrom, node('fig').style.fillTo, node('fig').style.fillDirection, steps()]).toEqual([FRUIT.fig, TEAL.color, 'up', stepsBefore + 1])
    expect(run('fig')?.stops.map((stop) => stop.color)).toEqual([FRUIT.fig.toLowerCase(), TEAL.color])
    const afterSecond = text()
    choose(FIRST_COLOUR, AMBER)
    expect([node('fig').style.fillFrom, node('fig').style.fillTo, node('fig').style.fillDirection, steps()]).toEqual([AMBER.color, TEAL.color, 'up', stepsBefore + 2])
    expect(node('fig').style.fill).toBe(withFillRun(node('fig').style, { from: AMBER.color, to: TEAL.color }).fill)
    expect(said(field(FIRST_COLOUR))).toBe(`${FIRST_COLOUR}: ${AMBER.name}`)
    act(() => useDoc.getState().undo())
    expect(text()).toBe(afterSecond)
    act(() => useDoc.getState().undo())
    expect(text()).toBe(before)
  })

  it('writes one choice to five shapes in one step, and one Undo gives the drawing before to the byte', () => {
    const boxes = Object.keys(FRUIT)
    lay(boxes, (id) => ({ ...BLOOM, from: FRUIT[id] }))
    select(boxes)
    const before = text()
    const stepsBefore = steps()
    expect(said(field(FIRST_COLOUR))).toBe(`${FIRST_COLOUR}: Mixed`)
    choose(SECOND_COLOUR, AMBER)
    expect(steps()).toBe(stepsBefore + 1)
    expect(boxes.map((id) => [node(id).style.fillFrom, node(id).style.fillTo])).toEqual(boxes.map((id) => [FRUIT[id], AMBER.color]))
    act(() => useDoc.getState().undo())
    expect(text()).toBe(before)
  })

  it.each<[FillDirection, string | undefined]>([
    ['down', undefined],
    ['right', 'right'],
    ['up', 'up'],
    ['left', 'left'],
  ])('turns the gradient by the arrow %s: the word of the direction as a file writes it, the two ends and the fill to the byte', (direction, word) => {
    const from: FillDirection = direction === 'left' ? 'right' : 'left'
    lay(['lime'], (id) => ({ from: FRUIT[id], to: BLOOM.to, direction: from }))
    select(['lime'])
    const { fillDirection: _stood, ...rest } = node('lime').style
    const stepsBefore = steps()
    click(arrow(direction))
    expect([node('lime').style.fillDirection, 'fillDirection' in node('lime').style, steps()]).toEqual([word, word !== undefined, stepsBefore + 1])
    const { fillDirection: _stands, ...restNow } = node('lime').style
    expect(JSON.stringify(restNow)).toBe(JSON.stringify(rest))
    expect([marked(), run('lime')?.direction]).toEqual([[direction], direction])
  })

  it.each(['fig', 'lime'])('gives the first colour back as it was written by Remove, and is the row as it stood again: %s', (id) => {
    const before = text()
    lay([id], () => ({ from: FRUIT[id], to: BLOOM.to, direction: 'right' }))
    select([id])
    const stepsBefore = steps()
    click(remove())
    expect([node(id).style.fill, wordsOf(id), steps()]).toEqual([FRUIT[id], [], stepsBefore + 1])
    expect(text()).toBe(before)
    expect([fillRow()?.querySelectorAll('button').length, said(fillRow()?.querySelector('button'))]).toEqual([1, `Fill: ${FRUIT[id].length === 4 ? '#99CC33' : FRUIT[id]}`])
  })

  it('says Mixed in the field of the end that differs, marks no arrow where the directions differ, and one arrow turns both shapes and leaves each its colours', () => {
    lay(['pear'], () => ({ from: BLOOM.from, to: AMBER.color, direction: 'up' }))
    lay(['plum'], () => ({ from: BLOOM.from.toUpperCase(), to: TEAL.color, direction: 'left' }))
    select(['pear', 'plum'])
    expect([said(field(FIRST_COLOUR)), said(field(SECOND_COLOUR)), marked()]).toEqual([`${FIRST_COLOUR}: #FBCFE8`, `${SECOND_COLOUR}: Mixed`, []])
    const stepsBefore = steps()
    click(arrow('right'))
    expect(steps()).toBe(stepsBefore + 1)
    expect(['pear', 'plum'].map((id) => [node(id).style.fillFrom, node(id).style.fillTo, node(id).style.fillDirection])).toEqual([
      [BLOOM.from, AMBER.color, 'right'],
      [BLOOM.from.toUpperCase(), TEAL.color, 'right'],
    ])
    expect(marked()).toEqual(['right'])
  })
})

describe('the row Fill under a look of the drawing', () => {
  it('waits with its two colours and Remove over a gradient between two ends of the colour that the look wrote, says why, and writes nothing', () => {
    const fresh = createNode({ id: 'fresh', layerId: useDoc.getState().doc.layers[0].id, kind: 'box', x: 9 * 220, z: 0, label: 'fresh' })
    act(() => useDoc.getState().apply((draft) => void (draft.nodes.fresh = fresh)))
    act(() => layDrawingLook('dark'))
    const dark = node('fresh').style.fill
    expect(dark).not.toBe(fresh.style.fill)
    lay(['fresh'], () => ({ from: dark, to: dark }))
    select(['fresh'])
    expect([field(FIRST_COLOUR)?.disabled, field(SECOND_COLOUR)?.disabled, remove()?.disabled, arrows().map((one) => one.disabled)]).toEqual([true, true, true, [false, false, false, false]])
    expect(hint()).toBe('The look Dark coloured this fill: choose "Drawing look: As drawn" first, then add the gradient')
    const before = text()
    click(field(FIRST_COLOUR))
    click(remove())
    expect(text()).toBe(before)
    // An arrow writes the direction and no colour: As drawn gives the shape the fill that it was drawn in.
    click(arrow('up'))
    expect([node('fresh').style.fill, node('fresh').style.fillDirection]).toEqual([dark, 'up'])
    act(() => layDrawingLook('none'))
    expect(node('fresh').style.fill).toBe(fresh.style.fill)
  })

  it('is live over a gradient on a fill that the look left, and As drawn leaves the gradient as the row wrote it', () => {
    lay(['pear'], () => BLOOM)
    const middle = node('pear').style.fill
    act(() => layDrawingLook('dark'))
    expect([node('pear').style.fill, run('pear') !== undefined]).toEqual([middle, true])
    select(['pear'])
    expect([field(FIRST_COLOUR)?.disabled, field(SECOND_COLOUR)?.disabled, remove()?.disabled, hint()]).toEqual([false, false, false, undefined])
    choose(SECOND_COLOUR, TEAL)
    click(arrow('right'))
    const written = JSON.stringify(node('pear').style)
    expect([node('pear').style.fillTo, node('pear').style.fillDirection, run('pear') !== undefined]).toEqual([TEAL.color, 'right', true])
    act(() => layDrawingLook('none'))
    expect(run('pear')?.stops.map((stop) => stop.color)).toEqual([BLOOM.from, TEAL.color])
    expect(JSON.stringify(node('pear').style)).toBe(written)
  })
})
