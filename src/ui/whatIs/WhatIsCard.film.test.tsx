// @vitest-environment jsdom
import { act } from 'react'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { createEdge, createNode } from '../../model/defaults'
import { newSubDiagram } from '../../model/diagrams'
import { cardStandingNow } from '../../record/cardStanding'
import { bridge } from '../../scene/bridge'
import { DOT_SIDES } from '../../scene/interaction/dots'
import { sayHeldBack } from '../../scene/interaction/view/dotsHeldBack'
import { useVisuals } from '../../scene/interaction/visuals'
import { CUBE_CORNER } from '../../scene/stage/cubeShown'
import { useDoc } from '../../store/docStore'
import type { FilmCardLaid } from '../../store/filmCardLaid'
import { useUI } from '../../store/uiStore'
import type { Box } from '../kit/placement'
import { MORE } from '../explain/words'
import { chooseCardAppears } from '../settings/cardAppearsChoices'
import { handsNow } from './hands'
import { card, now, pointAt, rest, says, theCardOnAPage } from './testing/cardOnPage'

/** What the page says of the stage and of the shapes on it: a stage of 1000 by 600 at the window's corner, and each shape where a test puts it. */
const seen = vi.hoisted(() => ({ shapes: {} as Record<string, Box> }))
vi.mock('./onStage', async (original) => ({
  ...(await original<typeof import('./onStage')>()),
  stageOnScreen: (): Box => ({ left: 0, top: 0, width: 1000, height: 600 }),
  shapeOnScreen: (id: string): Box | null => seen.shapes[id] ?? null,
}))
vi.mock('../layerSign/box', () => ({ layerSignBox: (): Box | null => ({ left: 600, top: 0, width: 400, height: 60 }) }))
vi.mock('../diagramPicture/usePicture', () => ({ loadPictureMaker: async () => () => null, usePicture: () => null }))

/*
 * The card that a recording shows: laid in the store while a video is made, it stands on the page unseen, by what
 * the recording says of it alone. On a page without layout, with the card's size and the shapes' boxes said by the
 * test. How it looks in a video is seen in the browser (e2e/record-kinds.spec.ts).
 */

theCardOnAPage()

const SIZE = { width: 324, height: 100 }
const sizes = { offsetWidth: Object.getOwnPropertyDescriptor(HTMLElement.prototype, 'offsetWidth')!, offsetHeight: Object.getOwnPropertyDescriptor(HTMLElement.prototype, 'offsetHeight')! }
const LAID: FilmCardLaid = { item: { node: 'agent' }, came: 550, stands: 'corner', pointer: { x: 0.72, y: 0.3 }, neighbour: null, viewMayBeOut: false, arrow: null, theme: 'light', seen: false }
/** A video of a recording that shows the hover is made, and holds this card at the picture it draws. */
const film = (laid: Partial<FilmCardLaid> | null, more: object = {}) => now({ exporting: true, filmShowsHover: true, viewMode: '2d', filmCard: laid && { ...LAID, ...laid }, ...more })
const stands = () => ({ left: Number.parseFloat(card()!.style.left), top: Number.parseFloat(card()!.style.top) })

beforeEach(() => {
  Object.defineProperty(HTMLElement.prototype, 'offsetWidth', { configurable: true, get: () => SIZE.width })
  Object.defineProperty(HTMLElement.prototype, 'offsetHeight', { configurable: true, get: () => SIZE.height })
  seen.shapes = { agent: { left: 700, top: 150, width: 80, height: 60 }, box: { left: 100, top: 400, width: 80, height: 60 } }
})

afterEach(() => {
  Object.defineProperty(HTMLElement.prototype, 'offsetWidth', sizes.offsetWidth)
  Object.defineProperty(HTMLElement.prototype, 'offsetHeight', sizes.offsetHeight)
  for (const side of DOT_SIDES) sayHeldBack('agent', side, false)
  useVisuals.setState({ dotHostId: null })
  act(() => useUI.setState({ exporting: false, filmShowsHover: false, filmShowsTools: false, filmCard: null }))
})

describe('the card that a recording shows', () => {
  it('stands while it is laid, with what the card of its shape says, and goes with the last picture', () => {
    pointAt('agent')
    rest()
    const live = says()
    now({ hoveredNodeId: null })
    film({})
    expect(says()).toEqual(live)
    film(null)
    expect(card()).toBeNull()
  })

  it('is seen by nobody at the page: transparent by its sheet, out of reach of a pointer and of the keyboard and said to no screen reader', () => {
    film({})
    expect([card()!.dataset.filmed, card()!.hasAttribute('inert'), card()!.getAttribute('aria-hidden'), card()!.hasAttribute('data-pressable')]).toEqual(['unseen', true, 'true', false])
  })

  it('is said neither to the hands nor to a recording that notes which card stands', () => {
    film({})
    expect([handsNow().keptAt, cardStandingNow()]).toEqual([null, null])
  })

  it('wears the theme of the recording alone: the page keeps its own', () => {
    document.documentElement.dataset.theme = 'dark'
    film({ theme: 'light' })
    expect([card()!.dataset.theme, document.documentElement.dataset.theme]).toEqual(['light', 'dark'])
  })

  it('asks nothing of the person at the page: their pointer, their selection, where they have cards stand and the size of the words of their window change nothing of it', () => {
    film({})
    const before = card()!.outerHTML
    act(() => {
      Object.assign(bridge.pointer, { clientX: 20, clientY: 580 })
      window.dispatchEvent(new MouseEvent('pointermove', { clientX: 20, clientY: 580 }))
      chooseCardAppears('beside')
      useUI.getState().setHovered({ nodeId: 'box', edgeId: null })
      useUI.getState().select({ nodeIds: ['box'] })
      document.documentElement.style.setProperty('--text-md', '20px')
    })
    rest()
    expect(card()!.outerHTML).toBe(before)
    expect(card()!.style.getPropertyValue('--text-md')).toBe('13px')
    film({ came: 900 })
    expect(card()!.outerHTML).toBe(before)
    document.documentElement.style.removeProperty('--text-md')
  })

  it('stands in the nearest corner of the stage, 8 px from its edges, where the bars of the page are', () => {
    film({})
    expect(stands()).toEqual({ left: 668, top: 8 })
  })

  it('stands under the view cube where the video draws it, and in its place where it does not', () => {
    seen.shapes = { agent: { left: 700, top: 250, width: 80, height: 60 } }
    film({}, { viewMode: '3d', filmShowsTools: true })
    expect(stands()).toEqual({ left: 668, top: CUBE_CORNER + 8 })
    film({ came: 900 }, { viewMode: '3d', filmShowsTools: false })
    expect(stands()).toEqual({ left: 668, top: 8 })
  })

  it('stands beside where the pointer of the recording rested where it stood so, off the arrow that is drawn there', () => {
    film({ stands: 'beside', pointer: { x: 0.1, y: 0.2 } })
    const plain = stands()
    expect(plain).toEqual({ left: 112, top: 132 })
    film({ stands: 'beside', pointer: { x: 0.1, y: 0.2 }, came: 900, arrow: { left: -1.5, top: -1.5, width: 27, height: 27 } })
    const off = stands()
    expect(off).not.toEqual(plain)
    expect(off.left >= 125.5 || off.top >= 145.5 || off.top + SIZE.height <= 118.5 || off.left + SIZE.width <= 98.5).toBe(true)
  })

  it('has the tile of the neighbour lit that was pointed at in it, and stays where it stood', () => {
    act(() => useDoc.setState(({ doc }) => ({ doc: { ...doc, edges: { wire: createEdge({ id: 'wire', source: 'agent', target: 'box' }) } } })))
    film({})
    const before = stands()
    film({ neighbour: 'box', viewMayBeOut: true })
    expect([...card()!.querySelectorAll<HTMLElement>('[data-lit]')].map((one) => one.dataset.shape)).toEqual(['box'])
    // The view went to the neighbour, and the shape of the card is seen at the other side of the stage.
    seen.shapes = { agent: { left: 40, top: 480, width: 80, height: 60 } }
    film({ neighbour: null, viewMayBeOut: true })
    expect([card()!.querySelector('[data-lit]'), stands()]).toEqual([null, before])
  })

  it('stands where its pointer rested as it came where it is first drawn with the view out at a neighbour', () => {
    film({})
    const before = stands()
    film(null)
    seen.shapes = { agent: { left: 40, top: 480, width: 80, height: 60 } }
    film({ viewMayBeOut: true })
    expect(stands()).toEqual(before)
  })

  it('leaves out the line that tells a hand what to do with a dot', () => {
    act(() => useVisuals.setState({ dotHostId: 'agent' }))
    act(() => DOT_SIDES.forEach((side) => sayHeldBack('agent', side, true)))
    pointAt('agent')
    rest()
    expect(card()!.querySelector('.whatis__dots')).not.toBeNull()
    film({})
    expect(card()!.querySelector('.whatis__dots')).toBeNull()
  })

  it('names the diagram inside its shape and counts its shapes, and does not say how to open it', () => {
    act(() =>
      useDoc.setState(({ doc }) => {
        const inside = newSubDiagram('Inside the agent', 'inside')
        inside.nodes = { a: createNode({ id: 'a', layerId: inside.layers[0].id }), b: createNode({ id: 'b', layerId: inside.layers[0].id }) }
        return { doc: { ...doc, nodes: { ...doc.nodes, agent: { ...doc.nodes.agent, explodesTo: 'inside' } }, diagrams: { inside } } }
      }),
    )
    const row = () => [...card()!.querySelectorAll('.whatis__inside-words > *')].map((part) => part.textContent)
    pointAt('agent')
    rest()
    expect(row()).toEqual(['Inside the agent', '2 shapes', expect.stringMatching(/ to open/)])
    film({})
    expect(row()).toEqual(['Inside the agent', '2 shapes'])
  })

  it('says that words are cut by three dots, which nobody can press, where the card at work has "More"', () => {
    // A page without layout cuts nothing: here the box of the card's words holds more than it shows.
    const cut = vi.spyOn(HTMLElement.prototype, 'scrollHeight', 'get').mockImplementation(function (this: HTMLElement) {
      return this.classList.contains('explain-cut') ? 400 : 0
    })
    act(() =>
      useDoc.setState(({ doc }) => ({
        doc: { ...doc, nodes: { ...doc.nodes, agent: { ...doc.nodes.agent, explainedBy: 'why' } }, explanations: { why: { id: 'why', blocks: [{ block: 'text', runs: [{ text: 'It is wet.' }] }] } } },
      })),
    )
    const under = () => [card()!.querySelector('.whatis__more')?.tagName, card()!.querySelector('.whatis__more')?.textContent]
    pointAt('agent')
    rest()
    expect(under()).toEqual(['BUTTON', MORE])
    film({})
    expect(under()).toEqual(['SPAN', '…'])
    cut.mockRestore()
  })

  it.each([
    ['the row that stands for the neighbours with no row of their own', 768, '.neighbours__more', /^and \d+ more$/],
    ['the one line of a map in a low window', 120, '.neighbours__fold', /12/],
  ])('says in plain words what the card at work opens the whole card by: %s', (_, high, part, words) => {
    vi.stubGlobal('innerHeight', high)
    act(() =>
      useDoc.setState(({ doc }) => {
        const others = Array.from({ length: 12 }, (_, at) => createNode({ id: `other-${at}`, layerId: doc.layers[0].id }))
        return {
          doc: {
            ...doc,
            nodes: { ...doc.nodes, ...Object.fromEntries(others.map((one) => [one.id, one])) },
            edges: Object.fromEntries(others.map(({ id }) => [`to-${id}`, createEdge({ id: `to-${id}`, source: 'agent', target: id })])),
          },
        }
      }),
    )
    const said = () => [card()!.querySelector(part)?.tagName, card()!.querySelector(part)?.textContent]
    pointAt('agent')
    rest()
    const [button, live] = said()
    expect([button, live]).toEqual(['BUTTON', expect.stringMatching(words)])
    film({})
    expect(said()).toEqual(['SPAN', live])
    vi.unstubAllGlobals()
  })

  it('is the card of a connector with the words of a person on it', () => {
    act(() =>
      useDoc.setState(({ doc }) => ({
        doc: { ...doc, explanations: { why: { id: 'why', blocks: [{ block: 'text', runs: [{ text: 'It is wet.' }] }] } }, edges: { wire: { ...createEdge({ id: 'wire', source: 'agent', target: 'box' }), explainedBy: 'why' } } },
      })),
    )
    film({ item: { connector: 'wire' } })
    expect(card()!.querySelector('.whatis__words')?.textContent).toContain('It is wet.')
    expect(card()!.dataset.filmed).toBe('unseen')
  })
})
