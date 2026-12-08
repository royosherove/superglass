// @vitest-environment jsdom
import { act, createElement } from 'react'
import { createRoot } from 'react-dom/client'
import type { Root } from 'react-dom/client'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { createDocument, createNode } from '../../model/defaults'
import { newSubDiagram } from '../../model/diagrams'
import { wire } from '../../model/testing/drawing'
import type { ArchDocument } from '../../model/types'
import { useDoc } from '../../store/docStore'
import { useUI } from '../../store/uiStore'
import { useOpenCard, closeCard } from '../whatIs/open'
import { LineEnds } from './LineEnds'
import { theLine } from './testing/line'
import { ENDS_LABEL } from './words'

const doors = vi.hoisted(() => ({ select: vi.fn(), reveal: vi.fn(), show: vi.fn(() => true) }))
vi.mock('../../commands/context', async (original) => ({ ...(await original<typeof import('../../commands/context')>()), selectFromKeyboard: doors.select, revealNodes: doors.reveal }))
vi.mock('./shows', () => ({ showShape: doors.show, wouldShow: () => true }))

/*
 * The two ends of a connector as tiles, on a page without layout and on made drawings: which shape stands
 * first, what each tile says and is called in every state of an end, and what a press does. That a press goes
 * by the map's own road is ./hop.test.ts's; what the row looks like is seen in the running app.
 */

let host: HTMLDivElement
let root: Root

const part = () => host.querySelector<HTMLElement>('.line-ends')
const tiles = () => [...(part()?.querySelectorAll<HTMLElement>('.neighbours__tile') ?? [])]
const names = () => tiles().map((tile) => tile.querySelector('.neighbours__name')?.textContent)
const labels = () => tiles().map((tile) => tile.getAttribute('aria-label'))
/** What is seen under each tile's name: what it says, or where it is. */
const under = () => tiles().map((tile) => tile.querySelector('.neighbours__says, .neighbours__where')?.textContent ?? '')
const press = (target: Element | null | undefined) => act(() => void target?.dispatchEvent(new MouseEvent('click', { bubbles: true, cancelable: true })))
const show = (connector: string, by: 'pointer' | 'keys' = 'pointer') => act(() => root.render(createElement('div', { className: 'whatis' }, createElement(LineEnds, { connector, by }))))
const draw = (change: (doc: ArchDocument) => void) =>
  act(() => {
    const doc = theLine()
    change(doc)
    useDoc.setState({ doc })
  })
/** Reviewer, on the layer "People", is joined to the line: Coding agent hands over to Reviewer. */
const withReviewer = (doc: ArchDocument) => void (doc.edges.ask = wire('ask', 'agent', 'reviewer'))
const people = (patch: { visible?: boolean; locked?: boolean }) => act(() => useDoc.setState(({ doc }) => ({ doc: { ...doc, layers: doc.layers.map((layer) => (layer.id === 'people' ? { ...layer, ...patch } : layer)) } })))

beforeEach(() => {
  ;(globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }).IS_REACT_ACT_ENVIRONMENT = true
  useDoc.setState({ doc: theLine() })
  useUI.setState({ appMode: 'factory', presenting: false, focusLayerIds: [], ghostLayerIds: [], shownNodeIds: null, dialog: null, selection: { nodeIds: [], edgeIds: [] } })
  host = document.createElement('div')
  document.body.append(host)
  root = createRoot(host)
  for (const door of Object.values(doors)) door.mockClear()
})

afterEach(() => {
  act(() => closeCard())
  act(() => root.unmount())
  host.remove()
  useUI.setState({ presenting: false, appMode: 'factory' })
  useDoc.setState({ doc: createDocument() })
})

describe('the two ends of a connector', () => {
  it('are the shape it leaves, a stroke, the shape it arrives at: in one part that is called for a screen reader', () => {
    show('ship')

    expect(names()).toEqual(['Coding agent', 'Pull request'])
    expect([...part()!.children].map((child) => child.classList[0])).toEqual(['neighbours__tile', 'neighbours__stroke', 'neighbours__tile'])
    expect([part()?.getAttribute('role'), part()?.getAttribute('aria-label')]).toEqual(['group', ENDS_LABEL])
  })

  it('never wear the map’s class: the card counts a map as height that gives way, and would cut the row', () => {
    show('ship')

    expect(part()?.classList.contains('neighbours')).toBe(false)
    expect(part()?.parentElement?.querySelector(':scope > .neighbours')).toBeNull()
  })

  it('each tile is a button that says where it goes, and says nothing of the connector under its name: the card’s head has said it', () => {
    draw((doc) => void (doc.edges.ship.label = 'ships'))
    show('ship')

    expect(tiles().map((tile) => tile.tagName)).toEqual(['BUTTON', 'BUTTON'])
    expect(labels()).toEqual(['Coding agent. Go to it.', 'Pull request. Go to it.'])
    expect(under()).toEqual(['', ''])
  })

  it('the stroke is drawn as the connector is: its dashes and its colour', () => {
    draw((doc) => void (doc.edges.ship.style = { ...doc.edges.ship.style, dash: 'dashed', color: '#2f5fd0' }))
    show('ship')
    const stroke = part()?.querySelector<SVGElement>('.neighbours__stroke')

    expect([stroke?.dataset.dash, stroke?.style.color]).toEqual(['dashed', 'rgb(47, 95, 208)'])
  })

  it('a connector from a shape to itself shows its shape once', () => {
    draw((doc) => void (doc.edges.loop = wire('loop', 'agent', 'agent')))
    show('loop')

    expect(names()).toEqual(['Coding agent'])
  })

  it('draw nothing for a connector whose shape at an end is gone, and nothing in Basic', () => {
    draw((doc) => void delete doc.nodes.pr)
    show('ship')
    expect(part()).toBeNull()

    act(() => useDoc.setState({ doc: theLine() }))
    act(() => useUI.setState({ appMode: 'basic' }))
    show('ship')
    expect(part()).toBeNull()
  })
})

describe('an end on another layer', () => {
  beforeEach(() => draw(withReviewer))

  it('both tiles wear their layer’s name under the shape’s, and its colour', () => {
    show('ask')

    expect(under()).toEqual(['The line', 'People'])
    expect(tiles().map((tile) => tile.hasAttribute('data-layer'))).toEqual([true, true])
  })

  it('a screen reader hears the layer once', () => {
    show('ask')

    expect(labels()).toEqual(['Coding agent, on the layer “The line”. Go to it.', 'Reviewer, on the layer “People”. Go to it.'])
  })

  it('on a locked layer the tile says so with its layer’s name, and a press looks at the shape and selects nothing', () => {
    people({ locked: true })
    show('ask')

    expect(labels()[1]).toBe('Reviewer is on the locked layer “People”. Look at it.')
    expect(under()[1]).toBe('People')
    press(tiles()[1])
    expect(doors.select).not.toHaveBeenCalled()
    expect(doors.reveal).toHaveBeenCalledWith(['reviewer'])
    expect(useOpenCard.getState().item).toEqual({ node: 'reviewer' })
  })

  it('on a layer the zoom has faded the tile says so, and a press looks at the shape', () => {
    act(() => useUI.setState({ ghostLayerIds: ['people'] }))
    show('ask')

    expect(labels()[1]).toBe('Reviewer is on “People”, a layer the zoom has faded. Look at it.')
    press(tiles()[1])
    expect(doors.select).not.toHaveBeenCalled()
    expect(doors.reveal).toHaveBeenCalledWith(['reviewer'])
  })

  it('follows the interface while the card stands: the zoom fades the layer after the tile was drawn', () => {
    show('ask')

    act(() => useUI.setState({ ghostLayerIds: ['people'] }))

    expect(labels()[1]).toBe('Reviewer is on “People”, a layer the zoom has faded. Look at it.')
  })

  it('on a hidden layer the tile says its layer, and a press shows it first and then goes there', () => {
    people({ visible: false })
    show('ask')

    expect(labels()[1]).toBe('Reviewer is on the hidden layer “People”. Show its layer and go to it.')
    expect(tiles()[1].hasAttribute('data-not-shown')).toBe(true)
    press(tiles()[1])
    expect(doors.show).toHaveBeenCalledWith('reviewer')
    expect(useOpenCard.getState().item).toEqual({ node: 'reviewer' })
  })

  it('in front of a room an end that is not shown is to read, and one that is shown is brought into view and not selected', () => {
    people({ visible: false })
    act(() => useUI.setState({ presenting: true }))
    show('ask')

    expect(tiles().map((tile) => tile.tagName)).toEqual(['BUTTON', 'SPAN'])
    press(tiles()[0])
    expect(doors.select).not.toHaveBeenCalled()
    expect(doors.reveal).toHaveBeenCalledWith(['agent'])
  })
})

describe('an end that names a shape inside its diagram', () => {
  it('says which under the shape’s name: “Goes in at PR event”; a screen reader hears it with the name', () => {
    draw((doc) => {
      const inside = newSubDiagram('Inside CI', 'inside')
      inside.nodes.event = createNode({ id: 'event', layerId: inside.layers[0].id, kind: 'box', label: 'PR event' })
      doc.nodes.ci.explodesTo = 'inside'
      doc.diagrams = { inside }
      doc.edges.check.target.inside = 'event'
    })
    show('check')

    expect(under()).toEqual(['', 'Goes in at PR event'])
    expect(labels()[1]).toBe('CI pipeline, Goes in at PR event. Go to it.')
  })
})

describe('where the keyboard starts', () => {
  it('in a card that keys opened: on the tile of the shape the connector arrives at', () => {
    show('ship', 'keys')

    expect(document.activeElement).toBe(tiles()[1])
  })

  it('in a card the pointer brought the keyboard is left where it was', () => {
    show('ship', 'pointer')

    expect(part()?.contains(document.activeElement)).toBe(false)
  })
})
