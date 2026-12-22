// @vitest-environment jsdom
import { act, useMemo } from 'react'
import { createRoot } from 'react-dom/client'
import type { Root } from 'react-dom/client'
import { afterEach, beforeEach, describe, expect, it } from 'vitest'
import { hasOfficialArt } from '../../art'
import { createDocument, createEdge, createNode, PALETTE } from '../../model/defaults'
import type { ArchDocument, ID, NodeStyle } from '../../model/types'
import { useDoc } from '../../store/docStore'
import { useSelectedEdges, useSelectedNodes } from '../../store/selectors'
import { startStoreSync } from '../../store/sync'
import { useUI } from '../../store/uiStore'
import { chooserDoor } from './door'
import { MixedTools } from '../inspector/toolbar/MixedTools'
import { ShapeTools } from '../inspector/toolbar/ShapeTools'
import { Toolbar } from '../kit'

/**
 * The chip of a shape's two colours and its chooser on the bar over a selection, wired to the real stores in a
 * DOM without layout: where the chip stands, which rows the chooser has, what a press in a row writes and to
 * which shapes, and how many undo steps that is. Where the chooser stands on the screen is measured in the app.
 */

const colour = (id: string) => PALETTE.find((s) => s.id === id)!.color.toLowerCase()

/** A new drawing's shape theme, with one of each sort the table of the two colours tells apart. */
function sample(): ArchDocument {
  const doc = createDocument('Two colours')
  doc.settings.shapeTheme = 'tiles'
  const layerId = doc.layers[0].id
  const box = (id: string, x: number) => createNode({ id, layerId, kind: 'roundedBox', x, label: id })
  doc.nodes.box = box('box', 0)
  doc.nodes.box2 = box('box2', 200)
  doc.nodes.note = createNode({ id: 'note', layerId, kind: 'note', x: 400, label: 'Note' })
  doc.nodes.tile = createNode({ id: 'tile', layerId, concept: 'model', theme: 'tiles', x: 600 })
  doc.nodes.lambda = createNode({ id: 'lambda', layerId, concept: 'aws-lambda', theme: 'tiles', x: 800 })
  doc.nodes.lambda2 = createNode({ id: 'lambda2', layerId, concept: 'aws-lambda', theme: 'tiles', x: 1000 })
  for (const id of ['t1', 't2', 't3']) doc.nodes[id] = createNode({ id, layerId, kind: 'text', z: 300, label: id })
  doc.nodes.photo = createNode({ id: 'photo', layerId, kind: 'image', z: 600 })
  doc.edges.line = createEdge({ id: 'line', source: 'box', target: 'box2' })
  doc.edges.words = createEdge({ id: 'words', source: 't1', target: 't2' })
  return doc
}

function Bar() {
  const nodes = useSelectedNodes()
  const edges = useSelectedEdges()
  const nodeIds = useMemo(() => nodes.map((n) => n.id), [nodes])
  const edgeIds = useMemo(() => edges.map((e) => e.id), [edges])
  if (nodes.length === 0) return null
  return (
    <Toolbar aria-label="Selection">
      {edges.length === 0 ? <ShapeTools nodes={nodes} ids={nodeIds} away="top" /> : <MixedTools nodes={nodes} edges={edges} edgeIds={edgeIds} away="top" />}
    </Toolbar>
  )
}

let host: HTMLDivElement
let root: Root
let stopSync: () => void

const doc = () => useDoc.getState().doc
const style = (id: ID): NodeStyle => doc().nodes[id].style
const steps = () => useDoc.getState().past.length
const select = (nodeIds: ID[], edgeIds: ID[] = []) => act(() => useUI.getState().select({ nodeIds, edgeIds }))
const chip = () => host.querySelector<HTMLButtonElement>('[data-shape-colours-chip]')!
const group = (el: Element) => el.closest('[role="group"]')?.getAttribute('aria-label')
const barNames = () => [...host.querySelectorAll<HTMLButtonElement>('button')].map((b) => b.getAttribute('aria-label') ?? '')
const chooser = () => document.querySelector<HTMLElement>('[role="dialog"].shapecol')
const openChooser = () => act(() => chip().click())
const rows = () => [...chooser()!.querySelectorAll<HTMLElement>('.shapecol__row')]
const rowWords = () => rows().map((row) => row.querySelector('.shapecol__name')!.textContent)
const row = (word: string) => rows().find((r) => r.querySelector('.shapecol__name')!.textContent === word)!
const says = (word: string) => row(word).querySelector('.shapecol__says')?.textContent
const foot = () => [...(chooser()?.querySelectorAll('.shapecol__foot > p') ?? [])].map((line) => line.textContent)
const asDrawn = () => [...chooser()!.querySelectorAll('button')].find((button) => button.textContent === 'As drawn')
const cell = (word: string, name: string) =>
  [...row(word).querySelectorAll<HTMLElement>('[role="radio"]')].find((c) => (c.getAttribute('aria-label') ?? c.textContent?.trim().replace(/^A/, '')) === name)!
const press = (word: string, name: string) => act(() => cell(word, name).click())
const key = (el: HTMLElement, name: string) => act(() => void el.dispatchEvent(new KeyboardEvent('keydown', { key: name, bubbles: true, cancelable: true })))

/** What the system's picker sends: `input` for every colour a drag passes, `change` when it is let go. */
function drag(word: string, colours: string[]): void {
  const picker = row(word).querySelector<HTMLInputElement>('input[type="color"]')!
  const set = Object.getOwnPropertyDescriptor(HTMLInputElement.prototype, 'value')!.set!
  for (const next of colours) {
    act(() => {
      set.call(picker, next)
      picker.dispatchEvent(new Event('input', { bubbles: true }))
    })
  }
  act(() => void picker.dispatchEvent(new Event('change', { bubbles: true })))
}

beforeEach(() => {
  ;(globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }).IS_REACT_ACT_ENVIRONMENT = true
  useDoc.getState().setDocument(sample())
  useUI.setState({ selection: { nodeIds: [], edgeIds: [] }, activeLayerId: doc().layers[0].id, diagramTransition: null })
  stopSync = startStoreSync()
  host = document.createElement('div')
  document.body.append(host)
  root = createRoot(host)
  act(() => root.render(<Bar />))
})

afterEach(() => {
  act(() => root.unmount())
  host.remove()
  stopSync()
})

describe('where the chip stands', () => {
  const oldButton = () => barNames().some((name) => name.startsWith('Text colour') || name.startsWith('Colour of the name'))

  it('after the eight quick fills over a shape that has them, and the old button "Text colour" is gone', () => {
    for (const id of ['box', 'note', 'tile']) {
      select([id])
      expect(chip().className, id).toContain('shapecol-chip--fills')
      expect(oldButton(), id).toBe(false)
    }
    select(['box'])
    expect(group(chip())).toBe('Fill')
    expect(barNames().slice(0, 9)).toEqual(['White', 'Ink', 'Red', 'Orange', 'Yellow', 'Green', 'Blue', 'Violet', 'Background and text colours: White, Auto'])
  })

  it("over AWS's own icon as over any tile: after the eight quick fills, none of them ticked while the icon wears AWS's colours", () => {
    select(['lambda'])
    expect(chip().className).toContain('shapecol-chip--fills')
    expect(host.querySelectorAll('.seltool__quick')).toHaveLength(8)
    expect(host.querySelector('.seltool__quick.is-selected')).toBeNull()
  })

  it('in the box "Text colour" had over one shape with no quick fills: a free text, an image', () => {
    for (const id of ['t1', 'photo']) {
      select([id])
      expect(group(chip()), id).toBe('Colours')
      expect(chip().className, id).not.toContain('shapecol-chip--fills')
      expect(oldButton(), id).toBe(false)
    }
  })

  it('alone in a group "Colours" over several shapes of which none has quick fills', () => {
    select(['t1', 't2', 't3'])
    expect(group(chip())).toBe('Colours')
    expect(chip().closest('[role="group"]')!.querySelectorAll('button')).toHaveLength(1)
    select(['t1', 'photo'])
    expect(group(chip())).toBe('Colours')
  })

  it('first on the bar over shapes with their connectors, of whatever sort the shapes are', () => {
    select(['box', 'box2'], ['line'])
    expect(barNames().slice(0, 2)).toEqual(['Background and text colours: White, Auto', 'Line colour of the connectors: Auto'])
    select(['t1', 't2'], ['words'])
    expect(barNames()[0]).toBe('Background and text colours: none, Auto')
  })

  it('never wears a name that begins with "Fill"', () => {
    for (const id of ['tile', 'lambda', 'box']) {
      select([id])
      expect(chip().getAttribute('aria-label'), id).toMatch(/^Background and text colours: /)
    }
  })

  it('shows a letter only where something is written or drawn on a selected shape', () => {
    const letter = () => chip().querySelector('.shapecol-chip__letter')
    select(['box'])
    expect(letter()).not.toBeNull()
    // The mark on a tile and the sign on AWS's icon are what is drawn on them.
    select(['tile'])
    expect(letter()).not.toBeNull()
    select(['lambda'])
    expect(letter()).not.toBeNull()
    select(['photo'])
    expect(letter()).toBeNull()
    select(['t1'])
    expect(letter()).not.toBeNull()
    expect(chip().querySelector('.shapecol-chip__sample')!.hasAttribute('data-sample')).toBe(false)
  })
})

describe('the chooser', () => {
  it('has a row for each thing that takes a colour, each a group of radios named by its word', () => {
    select(['box'])
    openChooser()
    expect(chooser()!.getAttribute('aria-label')).toBe('Background and text colours')
    expect(rowWords()).toEqual(['Background', 'Text'])
    expect([...chooser()!.querySelectorAll('[role="radiogroup"]')].map((g) => g.getAttribute('aria-label'))).toEqual(['Background', 'Text'])
    expect(says('Text')).toBe('The name on the shape')
    // "Auto" is for a name alone: a background is always a colour, and the word before its colours is "Default".
    expect(row('Background').querySelector('.k-colorpop__auto')?.textContent).toBe('Default')
    expect(row('Text').querySelector('.k-colorpop__auto')?.textContent).toBe('AAuto')
  })

  it('over a tile: "Background", "Text" for the mark on it, and "Name under the shape" third', () => {
    select(['tile'])
    openChooser()
    expect(rowWords()).toEqual(['Background', 'Text', 'Name under the shape'])
    expect(says('Text')).toBe('The mark on the shape')
    // Nobody chose the mark's colour yet: nothing is ticked, and there is nothing for "As drawn" to give back.
    expect(row('Text').querySelector('[aria-checked="true"]')).toBeNull()
    expect(asDrawn()).toBeUndefined()
  })

  it('over an image, which draws no mark: "Text" rests between "Background" and "Name under the shape" and says why, in place of a palette', () => {
    select(['photo'])
    openChooser()
    expect(rowWords()).toEqual(['Background', 'Text', 'Name under the shape'])
    expect(row('Text').getAttribute('aria-disabled')).toBe('true')
    expect(row('Text').getAttribute('aria-label')).toBe('Text')
    expect(row('Text').querySelector('[role="radio"]')).toBeNull()
    expect(row('Text').querySelector('.shapecol__why')!.textContent).toBe('Nothing is written here and no mark is drawn. The name stands under the shape.')
    expect([...chooser()!.querySelectorAll('[role="radiogroup"]')].map((g) => g.getAttribute('aria-label'))).toEqual(['Background', 'Name under the shape'])
  })

  it('over a box, a note and a tile: three rows, and "Mixed" where the shapes differ', () => {
    select(['box', 'note', 'tile'])
    expect(chip().getAttribute('aria-label')).toBe('Background and text colours: Mixed, Mixed')
    openChooser()
    expect(rowWords()).toEqual(['Background', 'Text', 'Name under the shape'])
    expect(says('Background')).toBe('Mixed')
    expect(says('Text')).toBe('Mixed')
    select(['box', 'note'])
    expect(says('Text')).toBe('The name on the shape')
  })

  it('over free texts: "Background" rests and says why; "Text" paints the words', () => {
    select(['t1', 't2', 't3'])
    openChooser()
    expect(rowWords()).toEqual(['Background', 'Text'])
    expect(row('Background').getAttribute('aria-disabled')).toBe('true')
    expect(row('Background').getAttribute('aria-label')).toBe('Background')
    expect(row('Background').querySelector('[role="radio"]')).toBeNull()
    expect(row('Background').querySelector('.shapecol__why')!.textContent).toBe('A text has no body.')
    expect(says('Text')).toBe('The words')
    expect(foot()).toEqual([])
  })

  it("over AWS's own icon: a palette for each of its colours, AWS's own shown and none ticked, and what is said of the icon", () => {
    expect(hasOfficialArt(doc().nodes.lambda)).toBe(true)
    select(['lambda'])
    expect(chip().getAttribute('aria-label')).toBe('Background and text colours: #ED7100, White')
    openChooser()
    expect(rowWords()).toEqual(['Background', 'Text', 'Name under the shape'])
    expect([...chooser()!.querySelectorAll('[role="radiogroup"]')].map((g) => g.getAttribute('aria-label'))).toEqual(['Background', 'Text', 'Name under the shape'])
    expect(says('Text')).toBe('The mark on the shape')
    expect(row('Text').querySelector('[aria-checked="true"]')).toBeNull()
    expect(foot()).toEqual(["This is AWS's own icon. It takes your colours; “As drawn” then gives AWS's colours back.", 'Shift and a colour on the bar: the text'])
  })

  it("the owner's own case: AWS Lambda orange with a white lambda, two presses each, and \"As drawn\" gives AWS's colours back", () => {
    select(['lambda'])
    const from = steps()
    openChooser()
    press('Background', 'Orange')
    expect(style('lambda').fill).toBe(colour('orange'))
    expect(style('lambda').markColor).toBe('auto')
    press('Text', 'White')
    expect(style('lambda')).toMatchObject({ fill: colour('orange'), markColor: '#ffffff', textColor: 'auto' })
    expect(steps() - from).toBe(2)
    expect(chip().getAttribute('aria-label')).toBe('Background and text colours: Orange, White')
    expect(cell('Text', 'White').getAttribute('aria-checked')).toBe('true')
    act(() => asDrawn()!.click())
    expect(style('lambda').markColor).toBeUndefined()
    // The button is gone with what it took back, and the keyboard is still in the chooser: Esc closes it.
    expect(chooser()!.contains(document.activeElement)).toBe(true)
    expect(chip().getAttribute('aria-label')).toBe('Background and text colours: #ED7100, White')
    expect(asDrawn()).toBeUndefined()
  })

  it("white pressed over AWS's white sign is a choice: the sign then keeps it through a fill", () => {
    select(['lambda'])
    openChooser()
    press('Text', 'White')
    expect(style('lambda').markColor).toBe('#ffffff')
    press('Background', 'Blue')
    expect(style('lambda')).toMatchObject({ fill: colour('blue'), markColor: '#ffffff' })
  })

  it('over several of AWS\'s icons says the same of them all', () => {
    select(['lambda', 'lambda2'])
    openChooser()
    expect(foot()[0]).toBe("These are AWS's own icons. They take your colours; “As drawn” then gives AWS's colours back.")
  })

  it('"As drawn" stands under "Text", says what it will give back, and is one undo step for every repainted picture', () => {
    select(['tile', 'lambda', 'box'])
    openChooser()
    press('Background', 'Orange')
    const from = steps()
    expect(asDrawn()!.closest('.shapecol__row')).toBe(row('Text'))
    act(() => asDrawn()!.click())
    expect(steps() - from).toBe(1)
    expect([style('tile').markColor, style('lambda').markColor]).toEqual([undefined, undefined])
    expect(style('box').fill).toBe(colour('orange'))
  })

  it('"As drawn" is the last stop of Tab in its row, after the row\'s colours, its code and its picker', () => {
    select(['tile', 'lambda', 'box'])
    openChooser()
    press('Background', 'Orange')
    const stops = [...row('Text').querySelectorAll<HTMLElement>('button, input')]
    expect(stops.length).toBeGreaterThan(3)
    expect(stops.indexOf(asDrawn()!)).toBe(stops.length - 1)
  })

  it('says the quick way to the text once, where the bar has the quick fills and something to colour', () => {
    select(['box'])
    openChooser()
    expect(foot()).toEqual(['Shift and a colour on the bar: the text'])
    select(['photo'])
    openChooser()
    expect(foot()).toEqual([])
  })
})

describe('what a choice writes', () => {
  it('a press tries the colour and the chooser stays open; the chip shows the pair', () => {
    select(['box'])
    openChooser()
    press('Background', 'Orange')
    press('Text', 'White')
    expect(style('box').fill).toBe(colour('orange'))
    expect(style('box').textColor).toBe('#ffffff')
    expect(chooser()).not.toBeNull()
    expect(chip().getAttribute('aria-label')).toBe('Background and text colours: Orange, White')
    expect(cell('Text', 'White').getAttribute('aria-checked')).toBe('true')
    press('Text', 'Auto')
    expect(style('box').textColor).toBe('auto')
  })

  it('a row writes to the shapes that have it, each by the rule, and to no other, as one undo step', () => {
    select(['box', 'note', 'tile', 'lambda', 'photo'])
    const before = { tile: { ...style('tile') }, photo: { ...style('photo') } }
    openChooser()
    const from = steps()
    press('Text', 'White')
    expect(steps() - from).toBe(1)
    expect([style('box').textColor, style('note').textColor]).toEqual(['#ffffff', '#ffffff'])
    // On a picture "Text" is the mark: the name under it keeps its colour. A shape with nothing on it is left as it is.
    expect([style('tile').markColor, style('lambda').markColor]).toEqual(['#ffffff', '#ffffff'])
    expect([style('tile').textColor, style('lambda').textColor]).toEqual(['auto', 'auto'])
    expect(style('photo')).toEqual(before.photo)
    press('Background', 'Red')
    expect(steps() - from).toBe(2)
    expect(['box', 'note', 'tile', 'lambda', 'photo'].map((id) => style(id).fill)).toEqual(Array(5).fill(colour('red')))
    press('Name under the shape', 'Yellow')
    expect(['tile', 'lambda', 'photo'].map((id) => style(id).textColor)).toEqual(Array(3).fill(colour('yellow')))
    expect([style('box').textColor, style('note').textColor]).toEqual(['#ffffff', '#ffffff'])
    act(() => useDoc.getState().undo())
    act(() => useDoc.getState().undo())
    act(() => useDoc.getState().undo())
    expect(style('box').textColor).toBe('auto')
    expect(style('tile')).toEqual(before.tile)
  })

  it('a whole drag in the system\'s picker is one undo step', () => {
    select(['box', 'box2'])
    openChooser()
    const from = steps()
    drag('Background', ['#111111', '#222222', '#333333'])
    expect(steps() - from).toBe(1)
    expect([style('box').fill, style('box2').fill]).toEqual(['#333333', '#333333'])
  })

  it('over shapes with a connector the shapes take both colours and the connector neither', () => {
    select(['box', 'box2'], ['line'])
    const line = JSON.stringify(doc().edges.line)
    openChooser()
    press('Background', 'Red')
    press('Text', 'Yellow')
    expect([style('box').fill, style('box2').fill]).toEqual([colour('red'), colour('red')])
    expect([style('box').textColor, style('box2').textColor]).toEqual([colour('yellow'), colour('yellow')])
    expect(JSON.stringify(doc().edges.line)).toBe(line)
  })
})

describe('the keys', () => {
  it('Enter on a colour keeps it and closes; Esc closes and changes nothing', () => {
    select(['box'])
    openChooser()
    key(cell('Background', 'Green'), 'Enter')
    expect(style('box').fill).toBe(colour('green'))
    expect(chooser()).toBeNull()
    expect(chip().getAttribute('aria-expanded')).toBe('false')
    openChooser()
    expect(chip().getAttribute('aria-expanded')).toBe('true')
    const from = steps()
    key(cell('Text', 'Red'), 'Escape')
    expect(chooser()).toBeNull()
    expect(steps()).toBe(from)
  })

  it('opened from the keyboard, Esc gives the keyboard back to the chip', () => {
    select(['box'])
    chip().focus()
    openChooser()
    expect(chooser()!.contains(document.activeElement)).toBe(true)
    key(document.activeElement as HTMLElement, 'Escape')
    expect(document.activeElement).toBe(chip())
  })

  it('opened by a press of the pointer, Esc gives the keyboard back to the stage, as after every palette of the bar', () => {
    select(['box'])
    openChooser()
    press('Text', 'White')
    key(cell('Text', 'White'), 'Escape')
    expect(chooser()).toBeNull()
    expect(document.activeElement).toBe(document.body)
  })

  it('Enter on a colour closes, and the keyboard is the stage\'s again', () => {
    select(['box'])
    openChooser()
    key(cell('Background', 'Green'), 'Enter')
    expect(chooser()).toBeNull()
    expect(document.activeElement).toBe(document.body)
  })

  it('the door of the command "Background and text colours…" opens the chooser with the keyboard in it, and is gone with the chip', () => {
    select(['box'])
    act(() => chooserDoor()!())
    expect(chooser()!.contains(document.activeElement)).toBe(true)
    key(document.activeElement as HTMLElement, 'Escape')
    expect(document.activeElement).toBe(document.body)
    select([])
    expect(chooserDoor()).toBeNull()
  })

  it('a second press on the chip closes the chooser', () => {
    select(['box'])
    openChooser()
    openChooser()
    expect(chooser()).toBeNull()
  })
})

describe('"Default", the first choice of a background', () => {
  const first = () => row('Background').querySelector<HTMLElement>('[role="radio"]')!
  const ticked = (word: string) => [...row(word).querySelectorAll('[aria-checked="true"]')].map((c) => c.getAttribute('aria-label') ?? c.textContent)
  const laidStyles = (ids: ID[]) => Object.fromEntries(ids.map((id) => [id, { ...style(id) }]))

  it('stands first in the row and is ticked on a shape as it was laid, with no colour of the palette ticked beside it', () => {
    select(['box'])
    openChooser()
    expect(first().textContent).toBe('Default')
    expect(first().querySelector<HTMLElement>('.k-chip')?.style.getPropertyValue('--k-swatch')).toBe(style('box').fill.toLowerCase())
    expect(ticked('Background')).toEqual(['Default'])
  })

  it('after a colour the colour is ticked; Default then gives the shape the style it was laid with, as one undo step', () => {
    const laid = laidStyles(['box'])
    select(['box'])
    openChooser()
    press('Background', 'Orange')
    expect(ticked('Background')).toEqual(['Orange'])
    const before = steps()
    act(() => first().click())
    expect(steps()).toBe(before + 1)
    expect(style('box')).toEqual(laid.box)
    expect(ticked('Background')).toEqual(['Default'])
    act(() => first().click())
    expect(steps()).toBe(before + 1)
  })

  it('shapes of unlike kinds with a text among them: each wears the colour of its own kind again, in ONE undo step', () => {
    const ids = ['box', 'note', 'tile', 'lambda', 'photo', 't1']
    const laid = laidStyles(ids)
    select(ids)
    openChooser()
    expect(first().querySelector('.k-chip--none')).not.toBeNull()
    press('Background', 'Orange')
    for (const id of ids.slice(0, 5)) expect(style(id).fill, id).toBe(colour('orange'))
    const before = steps()
    act(() => first().click())
    expect(steps()).toBe(before + 1)
    for (const id of ids) expect(style(id), id).toEqual(laid[id])
    act(() => useDoc.getState().undo())
    for (const id of ids.slice(0, 5)) expect(style(id).fill, id).toBe(colour('orange'))
  })

  it('a picture: ticked exactly while "As drawn" has nothing to give back, and a press gives what "As drawn" gives', () => {
    const laid = laidStyles(['lambda'])
    select(['lambda'])
    openChooser()
    expect(ticked('Background')).toEqual(['Default'])
    expect(asDrawn()).toBeUndefined()
    press('Text', 'White')
    expect(asDrawn()).toBeDefined()
    expect(ticked('Background')).not.toContain('Default')
    act(() => first().click())
    expect(asDrawn()).toBeUndefined()
    expect(style('lambda')).toEqual(laid.lambda)
    expect(ticked('Background')).toEqual(['Default'])
  })
})
