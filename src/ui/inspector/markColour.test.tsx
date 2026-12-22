// @vitest-environment jsdom
import { act } from 'react'
import { createRoot } from 'react-dom/client'
import type { Root } from 'react-dom/client'
import { afterEach, beforeEach, describe, expect, it } from 'vitest'
import { createDocument, createNode } from '../../model/defaults'
import type { ArchDocument, ID, NodeStyle } from '../../model/types'
import { useDoc } from '../../store/docStore'
import { startStoreSync } from '../../store/sync'
import { useUI } from '../../store/uiStore'
import { Inspector } from '../Inspector'
import { ARTWORK_FILL } from './options'

/**
 * The panel's field "Mark colour": offered where every selected shape has a mark on its picture, it writes the
 * mark's colour and nothing else, and "As drawn" gives the picture its own colours back.
 */

/** A Model and an AI agent (tiles with a mark), AWS Lambda (AWS's icon), "Traces" (a tile with no mark), a box, and "Notation"'s Agent (a tile with no sign). */
function sample(): ArchDocument {
  const doc = createDocument('Mark colour')
  doc.settings.shapeTheme = 'tiles'
  const layerId = doc.layers[0].id
  doc.nodes.model = createNode({ id: 'model', layerId, concept: 'model', theme: 'tiles' })
  doc.nodes.agent = createNode({ id: 'agent', layerId, concept: 'agent', theme: 'tiles', x: 200 })
  doc.nodes.lambda = createNode({ id: 'lambda', layerId, concept: 'aws-lambda', theme: 'tiles', x: 400 })
  doc.nodes.traces = createNode({ id: 'traces', layerId, art: 'tiles/traces', x: 600 })
  doc.nodes.box = createNode({ id: 'box', layerId, kind: 'box', x: 800, label: 'Box' })
  doc.nodes.plain = createNode({ id: 'plain', layerId, concept: 'agent', theme: 'notation', x: 1000 })
  return doc
}

let host: HTMLDivElement
let root: Root
let stopSync: () => void

const select = (nodeIds: ID[]) => act(() => useUI.getState().select({ nodeIds }))
const styleOf = (id: ID): NodeStyle => useDoc.getState().doc.nodes[id].style
const field = () => host.querySelector<HTMLButtonElement>('button[aria-label^="Mark colour"]')
const asDrawn = () => [...host.querySelectorAll<HTMLButtonElement>('button')].find((button) => button.textContent === 'As drawn')
const click = (element: Element | null | undefined) => act(() => element?.dispatchEvent(new MouseEvent('click', { bubbles: true })))
/** Chooses a colour of the palette in the panel's field for a picture's fill. */
function chooseFill(name: string): void {
  click(host.querySelector(`button[aria-label^="${ARTWORK_FILL}"]`))
  click(document.querySelector(`[role="radiogroup"][aria-label="${ARTWORK_FILL}"] [role="radio"][aria-label="${name}"]`))
}

beforeEach(() => {
  ;(globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }).IS_REACT_ACT_ENVIRONMENT = true
  ;(globalThis as { ResizeObserver?: unknown }).ResizeObserver ??= class {
    observe() {}
    unobserve() {}
    disconnect() {}
  }
  Element.prototype.scrollIntoView ??= () => {}
  useDoc.getState().setDocument(sample())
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

describe('the panel\'s "Mark colour"', () => {
  it('is offered for a tile with a mark and shows the colour the picture was drawn in; no "As drawn" while none is chosen', () => {
    select(['model'])
    expect(field()?.getAttribute('aria-label')).toBe('Mark colour: #141B2D')
    expect(asDrawn()).toBeUndefined()
  })

  it('is not offered for a tile with no mark, a box, or a selection that holds one of them', () => {
    for (const ids of [['traces'], ['box'], ['model', 'box'], ['lambda', 'traces']]) {
      select(ids)
      expect(field(), ids.join(' and ')).toBeNull()
    }
  })

  it("is offered for AWS's own icon and shows the white AWS drew its sign in; with a tile beside it, for both", () => {
    select(['lambda'])
    expect(field()?.getAttribute('aria-label')).toBe('Mark colour: White, #FFFFFF')
    expect(asDrawn()).toBeUndefined()
    select(['model', 'lambda'])
    expect(field()?.querySelector('.k-colorfield__text')?.textContent).toBe('Mixed')
  })

  it("AWS's icon saved with a fill that was never painted: its first mark colour is written with the colour its square is drawn in", () => {
    act(() => useDoc.getState().updateNodes(['lambda'], { style: { fill: '#2563eb' } }))
    select(['lambda', 'model'])
    const before = useDoc.getState().doc
    click(field())
    click(document.querySelector('[role="radiogroup"][aria-label="Mark colour"] [role="radio"][aria-label="Ink"]'))
    const ink = styleOf('model').markColor
    expect(styleOf('lambda')).toEqual({ ...before.nodes.lambda.style, fill: '#ed7100', markColor: ink })
    expect(styleOf('model')).toEqual({ ...before.nodes.model.style, markColor: ink })
    act(() => useDoc.getState().undo())
    expect(useDoc.getState().doc.nodes).toEqual(before.nodes)
  })

  it('"As drawn" over AWS\'s icon says whose colours come back, and takes the mark colour away', () => {
    act(() => useDoc.getState().updateNodes(['lambda'], { style: { fill: '#2563eb', markColor: '#ffffff' } }))
    select(['lambda'])
    click(asDrawn())
    expect(styleOf('lambda')).toMatchObject({ fill: '#ed7100', markColor: undefined })
    expect(asDrawn()).toBeUndefined()
  })

  it('"As drawn" over two repainted pictures gives each ITS OWN background back, as one undo step', () => {
    const own = (['lambda', 'model'] as const).map((id) => styleOf(id).fill)
    act(() => useDoc.getState().updateNodes(['lambda', 'model'], { style: { fill: '#2563eb', markColor: '#ffffff' } }))
    select(['lambda', 'model'])
    const steps = useDoc.getState().past.length
    click(asDrawn())
    expect((['lambda', 'model'] as const).map((id) => styleOf(id).fill)).toEqual(own)
    expect(own[0]).not.toBe(own[1])
    expect(useDoc.getState().past.length - steps).toBe(1)
  })

  it('writes the mark\'s colour of every selected tile and nothing else, in one Undo step', () => {
    select(['model', 'agent'])
    const before = useDoc.getState().doc
    click(field())
    click(document.querySelector('[role="radiogroup"][aria-label="Mark colour"] [role="radio"][aria-label="White"]'))
    expect(styleOf('model')).toEqual({ ...before.nodes.model.style, markColor: '#ffffff' })
    expect(styleOf('agent')).toEqual({ ...before.nodes.agent.style, markColor: '#ffffff' })
    expect(field()?.getAttribute('aria-label')).toBe('Mark colour: White, #FFFFFF')
    act(() => useDoc.getState().undo())
    expect(useDoc.getState().doc.nodes).toEqual(before.nodes)
  })

  it('the colour the field shows while none is chosen can be chosen: White pressed over a white sign is written, and a fill after it leaves it white', () => {
    select(['lambda'])
    expect(field()?.getAttribute('aria-label')).toBe('Mark colour: White, #FFFFFF')
    click(field())
    expect(document.querySelectorAll('[role="radiogroup"][aria-label="Mark colour"] [aria-checked="true"]')).toHaveLength(0)
    click(document.querySelector('[role="radiogroup"][aria-label="Mark colour"] [role="radio"][aria-label="White"]'))
    expect(styleOf('lambda').markColor).toBe('#ffffff')
    expect(asDrawn()).toBeDefined()
    chooseFill('Yellow')
    expect(styleOf('lambda').markColor).toBe('#ffffff')
    expect(styleOf('lambda').fill).not.toBe(sample().nodes.lambda.style.fill)
  })

  it('"Notation"\'s Agent, a tile with no sign: no "Mark colour"; a fill makes it one tile of that colour, and "As drawn" stands alone to give the plate back', () => {
    select(['plain'])
    expect(field()).toBeNull()
    expect(asDrawn()).toBeUndefined()
    chooseFill('Yellow')
    expect(styleOf('plain').markColor).toBe('auto')
    expect(field()).toBeNull()
    click(asDrawn())
    expect(styleOf('plain').markColor).toBeUndefined()
  })

  it('"Auto" is offered and shows the ink that reads on the fill', () => {
    act(() => useDoc.getState().updateNodes(['model'], { style: { fill: '#0b1f4d', markColor: 'auto' } }))
    select(['model'])
    expect(field()?.getAttribute('aria-label')).toBe('Mark colour: Auto')
    expect(field()?.querySelector('.k-colorfield__text')?.textContent).toBe('Auto')
  })

  it('while none is chosen the chip beside "Auto" shows the ink "Auto" would give on the fill, not the drawn colour', () => {
    act(() => useDoc.getState().updateNodes(['model'], { style: { fill: '#0b1f4d' } }))
    select(['model'])
    expect(field()?.getAttribute('aria-label')).toBe('Mark colour: #141B2D')
    click(field())
    const chip = document.querySelector<HTMLElement>('.k-colorpop__auto .k-chip')
    expect(chip?.style.getPropertyValue('--k-swatch')).toBe('#f5f7fb')
  })

  it('a picture that draws no mark, made blue: no "Mark colour", and "As drawn" gives its own colour back, alone and among others', () => {
    const own = styleOf('traces').fill
    act(() => useDoc.getState().updateNodes(['traces', 'model'], { style: { fill: '#2563eb' } }))
    select(['traces'])
    expect([field(), asDrawn()?.textContent]).toEqual([null, 'As drawn'])
    select(['traces', 'model'])
    click(asDrawn())
    expect(styleOf('traces').fill).toBe(own)
    expect(asDrawn()).toBeUndefined()
  })

  it('"As drawn" stands beside a chosen colour and takes it away: the picture is as it was', () => {
    act(() => useDoc.getState().updateNodes(['model'], { style: { markColor: '#ffffff' } }))
    select(['model'])
    click(asDrawn())
    expect(styleOf('model').markColor).toBeUndefined()
    expect(field()?.getAttribute('aria-label')).toBe('Mark colour: #141B2D')
    expect(asDrawn()).toBeUndefined()
    act(() => useDoc.getState().undo())
    expect(styleOf('model').markColor).toBe('#ffffff')
  })

  it('tiles whose marks differ read "Mixed"', () => {
    act(() => useDoc.getState().updateNodes(['model'], { style: { markColor: '#ffffff' } }))
    select(['model', 'agent'])
    expect(field()?.querySelector('.k-colorfield__text')?.textContent).toBe('Mixed')
    expect(asDrawn()).toBeDefined()
  })
})

describe('the panel\'s field of a fill begins with "Default"', () => {
  const palette = (label: string) => document.querySelector<HTMLElement>(`[role="radiogroup"][aria-label="${label}"]`)
  const first = (label: string) => palette(label)?.querySelector<HTMLElement>('[role="radio"]')

  it('a box painted orange, then Default: the box is as it was laid and Default is ticked', () => {
    const laid = { ...styleOf('box') }
    select(['box'])
    click(host.querySelector('button[aria-label^="Fill:"]'))
    expect(first('Fill')?.textContent).toBe('Default')
    click(palette('Fill')?.querySelector('[role="radio"][aria-label="Orange"]'))
    expect(styleOf('box').fill).not.toBe(laid.fill)
    expect(first('Fill')?.getAttribute('aria-checked')).toBe('false')
    click(first('Fill'))
    expect(styleOf('box')).toEqual(laid)
    expect(first('Fill')?.getAttribute('aria-checked')).toBe('true')
  })

  it('a picture painted orange, then Default: what "As drawn" gives, and "As drawn" has nothing left to give', () => {
    const laid = { ...styleOf('model') }
    select(['model'])
    chooseFill('Orange')
    expect(asDrawn()).toBeDefined()
    click(first(ARTWORK_FILL))
    expect(styleOf('model')).toEqual(laid)
    expect(asDrawn()).toBeUndefined()
  })
})
