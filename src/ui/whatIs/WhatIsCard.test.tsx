// @vitest-environment jsdom
import { flushGlobalEffects } from '@react-three/fiber'
import type { RootState } from '@react-three/fiber'
import { act } from 'react'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { createEdge, createNode } from '../../model/defaults'
import { newSubDiagram } from '../../model/diagrams'
import { kindSentence } from '../../model/shapeWords'
import { NOTE_TYPED_ON_ONE_LINE, NOTE_WORDS, stickyNote } from '../../model/testing/documentNote'
import type { NodeItem } from '../../model/types'
import { sayViewOut } from '../../peek/peeked'
import { bridge, pointerRay, worldToScreen } from '../../scene/bridge'
import { setTextBoxes } from '../../scene/factory/stageText'
import { noteWaitCardBox, readWaitsFrom } from '../../scene/factory/waitSource'
import { pickNode } from '../../scene/interaction/pick'
import { useVisuals } from '../../scene/interaction/visuals'
import { mountFakeStage } from '../../scene/overlay/testing/fakeStage'
import { useDoc } from '../../store/docStore'
import { useUI } from '../../store/uiStore'
import type { UIState } from '../../store/uiStore'
import type { Box } from '../kit/placement'
import { HOVER_DELAY } from '../kit/Tooltip'
import { headOf } from './facts'
import { USUAL_STAY_MS } from './staysFor'
import { leastOf } from './onStage'
import { audienceSizes } from './sizes'
import { AGENT, BOX, card, explain, now, onWindow, pointAt, rest, says, sceneSays, theCardOnAPage, wait, walk, words } from './testing/cardOnPage'

/** Where the sign that says the layer in hand stands, as its own folder answers it: none until a test says one. */
const layerSign = vi.hoisted(() => ({ box: null as Box | null }))
vi.mock('../layerSign/box', () => ({ layerSignBox: () => layerSign.box }))

// The maker of the small picture is src/ui/diagramPicture's own to test: here a row draws its empty plate.
vi.mock('../diagramPicture/usePicture', () => ({ loadPictureMaker: async () => () => null, usePicture: () => null }))

/*
 * The card that says what a shape is, in a DOM without layout and with the clock in hand: when it comes and
 * goes, what it says, and how large its words are while someone presents. Where it stands is `cardPlace`
 * (place.test.ts); the card of a shape with a diagram inside is WhatIsCard.inside.test.tsx; how it looks is
 * seen in the running app.
 */

theCardOnAPage()

describe('the card on pointing', () => {
  it('comes when the pointer has rested on a shape for as long as a tooltip waits, with the shape’s name and the sentence of its kind', () => {
    pointAt('agent')
    wait(HOVER_DELAY - 1)
    expect(says()).toBeNull()

    wait(1)

    expect(says()).toEqual(AGENT)
    expect(card()?.dataset.by).toBe('pointer')
  })

  it('goes when the pointer leaves the shape, where it has nothing to press, and comes for the next shape after the same rest', () => {
    pointAt('agent')
    rest()

    pointAt('box')
    expect(says()).toBeNull()
    rest()
    expect(says()).toEqual(BOX)

    pointAt(null)
    expect(says()).toBeNull()
  })

  it.each(['keydown', 'pointerdown', 'wheel'])('goes at a %s and stays away until the hand has taken the pointer off the shape', (type) => {
    pointAt('agent')
    rest()

    onWindow(new Event(type))
    expect(says()).toBeNull()
    wait(HOVER_DELAY * 3)
    expect(says()).toBeNull()

    pointAt(null)
    pointAt('agent')
    rest()
    expect(says()).toEqual(AGENT)
  })

  it('does not come back on the shape that was just clicked, while the pointer rests there', () => {
    pointAt('agent')
    rest()

    onWindow(new Event('pointerdown'))
    // A press takes the hover for a moment and gives it back, with the pointer where it was.
    sceneSays(null)
    sceneSays('agent')
    onWindow(new Event('pointerup'))
    wait(HOVER_DELAY * 3)

    expect(says()).toBeNull()
  })

  it('does not come for a shape that the drawing brings under a pointer at rest', () => {
    pointAt('agent')
    rest()

    onWindow(new Event('wheel'))
    sceneSays('box')
    rest()

    expect(says()).toBeNull()
  })

  it.each<[string, Partial<UIState>]>([
    ['a drag begins', { gesture: 'move' }],
    ['a name is typed', { editing: { type: 'node', id: 'agent' } }],
    ['a shape is armed', { tool: 'place' }],
    ['the list of commands is open', { dialog: 'palette' }],
    ['a picture is made', { exporting: true }],
  ])('goes when %s, and does not come while that lasts', (_what, busy) => {
    pointAt('agent')
    rest()

    now(busy)
    expect(says()).toBeNull()

    pointAt('box')
    rest()
    expect(says()).toBeNull()
  })

  it('comes while a field of the page merely holds the keyboard, and goes at a key typed there', () => {
    const field = document.createElement('input')
    document.body.append(field)
    field.focus()

    pointAt('agent')
    rest()
    expect(says()).toEqual(AGENT)

    onWindow(new Event('keydown'))
    expect(says()).toBeNull()
    field.remove()
  })

  it('says nothing for a text that shows no explanation', () => {
    pointAt('words')
    rest()

    expect(says()).toBeNull()
  })

  it('says a person’s own words for a text that shows an explanation, under the text’s own name', () => {
    explain(['words'])

    pointAt('words')
    rest()

    expect(says()).toEqual(['Some words', ''])
    expect(words()).toBe('Never merges. The runbook (wiki.example.com)')
  })

  it('stands off at a shape that wears the sign of a wait, whose own card speaks there', () => {
    readWaitsFrom({ sign: (id) => (id === 'agent' ? ({} as never) : undefined) })

    pointAt('agent')
    rest()
    expect(says()).toBeNull()

    pointAt('box')
    rest()
    expect(says()).toEqual(BOX)
  })

  it('goes when the card of a wait comes: one pointer has one card', () => {
    pointAt('box')
    rest()

    now({ waitCard: { edge: 'e' } })

    expect(says()).toBeNull()
  })

  it('is in Basic for a shape that shows no explanation and holds no diagram inside: its name over the sentence of its kind', () => {
    now({ appMode: 'basic' })

    pointAt('agent')
    rest()

    expect(says()).toEqual(AGENT)
  })

  it('is in Basic for a shape that shows an explanation: under its name and the sentence of its kind, the person’s own words', () => {
    now({ appMode: 'basic' })
    explain(['agent'])

    pointAt('agent')
    rest()

    expect(says()).toEqual(AGENT)
    expect(words()).toBe('Never merges. The runbook (wiki.example.com)')
  })
})

describe('the card for a person with keys alone', () => {
  it('comes for the shape a walk arrived at, after the same rest, and goes at the next key', () => {
    walk()
    wait(HOVER_DELAY - 1)
    expect(says()).toBeNull()

    wait(1)
    expect(says()).toEqual(BOX)
    expect(card()?.dataset.by).toBe('keys')

    onWindow(new Event('keydown'))
    expect(says()).toBeNull()
  })

  it('goes when the pointer moves', () => {
    walk()
    rest()

    onWindow(new MouseEvent('pointermove', { clientX: 30, clientY: 300 }))

    expect(says()).toBeNull()
  })

  it('takes the place of the pointer’s card: the last thing the person did was to press a key', () => {
    pointAt('agent')
    rest()

    onWindow(new Event('keydown'))
    walk()
    rest()

    expect(says()).toEqual(BOX)
  })
})

describe('the card on a stage the scene has drawn', () => {
  /** The stage as a camera right above it sees it: 1000 px by 600 at the window’s corner, a unit of the drawing a pixel. */
  const STAGE = { left: 0, top: 0, width: 1000, height: 600 }
  /** The last pointer event the scene heard: the one it looks at again when it is asked to. */
  const lastEvent: { current: MouseEvent | null } = { current: null }
  /** How often the scene was asked to look again where the pointer rests. */
  let asked = 0

  /**
   * The scene says what is under the pointer, by the drawing’s own pick: the shape in front, and a shape before
   * a zone. (The real scene takes a zone by its border and its title alone: that is seen in the running app.)
   */
  const sceneLooks = () => {
    const ray = pointerRay(bridge.pointer.clientX, bridge.pointer.clientY)
    const under = ray && pickNode(useDoc.getState().doc, ray, () => true)
    useUI.getState().setHovered({ nodeId: under?.id ?? null })
  }
  /** The hand takes the pointer to a place of the window: the page and the scene hear the one move. */
  const handTo = (clientX: number, clientY: number) => {
    const move = new MouseEvent('pointermove', { clientX, clientY })
    bridge.pointer = { clientX, clientY, overStage: true }
    lastEvent.current = move
    act(() => {
      window.dispatchEvent(move)
      sceneLooks()
    })
  }
  const onScreen = (x: number, z = 0) => worldToScreen({ x, y: 0, z }) ?? { x: 0, y: 0 }
  /** The hand brings the pointer to rest on the middle of a shape. */
  const restOn = (nodeId: string) => {
    const { position } = useDoc.getState().doc.nodes[nodeId]
    const middle = onScreen(position.x, position.z)
    handTo(middle.x, middle.y)
  }
  /** The hand moves the pointer by one pixel. */
  const nudge = () => handTo(bridge.pointer.clientX + 1, bridge.pointer.clientY)
  /** The app’s own camera goes `by` units along the drawing; the scene draws that frame and the next. */
  const cameraGoes = (by: number) => {
    const eye = (bridge.root as RootState).camera
    eye.position.x += by
    eye.updateMatrixWorld()
    act(() => {
      flushGlobalEffects('after', 0)
      vi.advanceTimersToNextFrame()
    })
  }
  const draw = (...shapes: NodeItem[]) => act(() => useDoc.setState(({ doc }) => ({ doc: { ...doc, nodes: Object.fromEntries(shapes.map((shape) => [shape.id, shape])) } })))
  const pointedAt = () => useUI.getState().hoveredNodeId

  beforeEach(() => {
    mountFakeStage({ box: STAGE })
    // The scene’s own look for a pointer at rest, which its handles ask for too (src/scene/handles/hover.ts):
    // react-three-fiber looks again at the last pointer event it heard.
    const scene = bridge.root as unknown as { events: { update: () => void }; internal: object }
    scene.events = {
      update: () => {
        asked += 1
        sceneLooks()
      },
    }
    Object.assign(scene.internal, { lastEvent })
    asked = 0
    const layerId = useDoc.getState().doc.layers[0].id
    draw(createNode({ id: 'agent', layerId, concept: 'ephemeral-agent', label: 'Coding agent' }), createNode({ id: 'box', layerId, kind: 'box', label: 'A box', x: 300 }))
  })

  afterEach(() => {
    bridge.store = null
    bridge.pointer = { clientX: 0, clientY: 0, overStage: false }
    lastEvent.current = null
    setTextBoxes('caption', [])
    useVisuals.setState({ onWork: false })
    layerSign.box = null
    noteWaitCardBox(null)
  })

  it('goes once the camera has carried its shape from under a pointer at rest: the scene, asked to look again, finds no shape there', () => {
    restOn('agent')
    rest()
    expect(says()).toEqual(AGENT)

    cameraGoes(400)

    expect(pointedAt()).toBeNull()
    expect(says()).toBeNull()
  })

  it('goes in Basic too once the camera has carried its shape from under a pointer at rest', () => {
    now({ appMode: 'basic' })
    restOn('agent')
    rest()
    expect(says()).toEqual(AGENT)

    cameraGoes(400)

    expect(pointedAt()).toBeNull()
    expect(says()).toBeNull()
  })

  it('does not come back while the hand is still, though the camera brings the shape back; the hand brings it back', () => {
    restOn('agent')
    rest()
    cameraGoes(400)

    cameraGoes(-400)
    wait(HOVER_DELAY * 3)
    expect(says()).toBeNull()

    handTo(5, 5)
    restOn('agent')
    rest()
    expect(says()).toEqual(AGENT)
  })

  it('stays where the camera leaves the pointer on its shape', () => {
    restOn('agent')
    rest()

    cameraGoes(10)

    expect(says()).toEqual(AGENT)
  })

  it.each(['factory', 'basic'] as const)('a card the pointer has gone onto goes when the camera carries its shape away from it, in %s', (appMode) => {
    now({ appMode })
    act(() => useDoc.setState(({ doc }) => ({ doc: { ...doc, nodes: { ...doc.nodes, agent: { ...doc.nodes.agent, explodesTo: 'inside' } }, diagrams: { inside: newSubDiagram('Inside', 'inside') } } })))
    restOn('agent')
    rest()
    // The pointer goes onto the card: the scene no longer has it.
    sceneSays(null)
    act(() => void card()?.dispatchEvent(new Event('pointerenter')))
    wait(USUAL_STAY_MS * 3)
    expect(card()?.hasAttribute('data-pressable')).toBe(true)

    cameraGoes(400)

    expect(says()).toBeNull()
  })

  it('a card the pointer has gone onto stays while the small map has the view out, and goes as before once the view is the person’s and its shape is elsewhere', () => {
    now({ appMode: 'factory' })
    act(() => useDoc.setState(({ doc }) => ({ doc: { ...doc, nodes: { ...doc.nodes, agent: { ...doc.nodes.agent, explodesTo: 'inside' } }, diagrams: { inside: newSubDiagram('Inside', 'inside') } } })))
    restOn('agent')
    rest()
    sceneSays(null)
    act(() => void card()?.dispatchEvent(new Event('pointerenter')))
    wait(USUAL_STAY_MS * 3)

    sayViewOut(true)
    cameraGoes(400)
    const whileOut = says()
    sayViewOut(false)
    cameraGoes(10)

    expect(whileOut).toEqual(AGENT)
    expect(says()).toBeNull()
  })

  it('never comes for a shape that the camera carried away while the pointer rested on it', () => {
    restOn('agent')
    wait(HOVER_DELAY - 50)

    cameraGoes(400)
    wait(HOVER_DELAY * 3)

    expect(says()).toBeNull()
  })

  it('comes for the shape that was carried away once the hand has gone to where it stands now', () => {
    restOn('box')
    rest()
    cameraGoes(300)
    expect(says()).toBeNull()

    restOn('box')
    rest()

    expect(says()).toEqual(BOX)
  })

  it('does not come for a shape the camera brings under a pointer at rest, though the scene says the pointer is on it; one pixel of the hand brings it', () => {
    restOn('agent')
    rest()

    cameraGoes(300)
    wait(HOVER_DELAY * 3)
    expect(pointedAt()).toBe('box')
    expect(says()).toBeNull()

    nudge()
    rest()
    expect(says()).toEqual(BOX)
  })

  it('does not come back for a shape the camera carried away while the card of a wait was up, when that card goes', () => {
    restOn('agent')
    rest()
    expect(says()).toEqual(AGENT)
    now({ waitCard: { edge: 'e' } })
    expect(says()).toBeNull()

    cameraGoes(400)
    now({ waitCard: null })
    wait(HOVER_DELAY * 3)

    expect(says()).toBeNull()
  })

  it('does not come for a shape the camera carried away while it wore a wait’s sign, when the sign goes', () => {
    readWaitsFrom({ sign: (id) => (id === 'agent' ? ({} as never) : undefined) })
    restOn('agent')
    rest()
    expect(says()).toBeNull()

    cameraGoes(400)
    readWaitsFrom(null)
    // Any change of the store makes the card ask again.
    now({ waitCard: null })
    wait(HOVER_DELAY * 3)

    expect(says()).toBeNull()
  })

  it('does not come when a wait that spoke for a shape ends long after the camera carried the shape away, under a pointer at rest', () => {
    let waits = true
    readWaitsFrom({ sign: (id) => (waits && id === 'box' ? ({} as never) : undefined) })
    restOn('box')
    rest()

    cameraGoes(300)
    wait(2000)
    waits = false
    now({ waitCard: null })
    rest()

    expect(says()).toBeNull()
  })

  it('a zone’s card goes when the camera leaves the pointer on a shape inside the zone: the scene finds the shape in front, which the hand did not point at', () => {
    const layerId = useDoc.getState().doc.layers[0].id
    draw(
      createNode({ id: 'zone', layerId, concept: 'sandbox', label: 'Sandbox', size: { width: 400, depth: 300 } }),
      createNode({ id: 'inner', layerId, concept: 'ephemeral-agent', label: 'Coding agent', x: 100 }),
    )
    const border = onScreen(-198)
    handTo(border.x, border.y)
    rest()
    expect(says()?.[0]).toBe('Sandbox')

    cameraGoes(298)
    wait(HOVER_DELAY * 3)
    expect(pointedAt()).toBe('inner')
    expect(says()).toBeNull()

    nudge()
    rest()
    expect(says()).toEqual(AGENT)
  })

  it('does not come for a shape that was carried away while a picture was made, where the scene is not asked: it is asked as soon as the card is wanted', () => {
    now({ exporting: true })
    restOn('agent')
    cameraGoes(400)
    expect(asked).toBe(0)
    expect(pointedAt()).toBe('agent')

    now({ exporting: false })
    wait(HOVER_DELAY * 3)

    expect(pointedAt()).toBeNull()
    expect(says()).toBeNull()
  })

  it('asks the scene once as the card becomes wanted, and not again for the frames in which nothing moved', () => {
    restOn('agent')
    rest()
    expect(asked).toBe(1)

    cameraGoes(0)
    cameraGoes(0)

    expect(asked).toBe(1)
    expect(says()).toEqual(AGENT)
  })

  it('has the scene look again when the camera moves the two shapes of the connector the pointer rests on', () => {
    act(() => useDoc.setState(({ doc }) => ({ doc: { ...doc, edges: { wire: createEdge({ id: 'wire', source: 'agent', target: 'box' }) } } })))
    explain([], ['wire'])
    handTo(150, 300)
    act(() => useUI.getState().setHovered({ nodeId: null, edgeId: 'wire' }))
    rest()
    expect(says()?.[0]).toBe('Coding agent to A box')
    const before = asked

    cameraGoes(400)

    expect(asked).toBe(before + 1)
  })

  it('leaves the card of a walk by keys with its shape', () => {
    walk()
    rest()
    expect(says()).toEqual(BOX)

    cameraGoes(400)

    expect(says()).toEqual(BOX)
  })

  /** Where the card's top left corner stands in the window. */
  const corner = () => ({ left: Number.parseFloat(card()?.style.left ?? ''), top: Number.parseFloat(card()?.style.top ?? '') })

  it('leaves the sign that says the layer in hand, when the page shows one where the card stands', () => {
    walk()
    rest()
    const first = corner()
    layerSign.box = { left: first.left - 60, top: first.top - 20, width: 120, height: 40 }

    cameraGoes(0)

    const second = corner()
    expect(second).not.toEqual(first)
    expect(second.left > first.left - 60 && second.left < first.left + 60 && second.top > first.top - 20 && second.top < first.top + 20).toBe(false)
  })

  it('stands under the pointer while a piece of work is under it: the scene stands that work’s card over the pointer, and neither card lies on the other', () => {
    restOn('agent')
    // Words of the scene right under the pointer: the card stands over the pointer, where nothing is.
    setTextBoxes('caption', [{ x: bridge.pointer.clientX - 40, y: bridge.pointer.clientY + 4, width: 80, height: 20 }])
    rest()
    expect(corner().top).toBeLessThan(bridge.pointer.clientY)

    act(() => useVisuals.setState({ onWork: true }))
    cameraGoes(0)

    expect(corner().top).toBeGreaterThan(bridge.pointer.clientY)
  })

  it('leaves the card of a wait, when the scene draws one where the card stands: neither card lies on the other', () => {
    walk()
    rest()
    const first = corner()
    noteWaitCardBox({ x: first.left - 60, y: first.top - 20, width: 120, height: 40 })

    cameraGoes(0)

    const second = corner()
    expect(second).not.toEqual(first)
    expect(second.left > first.left - 60 && second.left < first.left + 60 && second.top > first.top - 20 && second.top < first.top + 20).toBe(false)
  })
})

describe('how high a card is at the least (never below the head, two lines of words and the row)', () => {
  /** A card as a page lays it out: 340 px high, its words `words` px of that, a line of them 16 px, with 7 px of air and hairline over them. */
  const laidOut = (words: number | null, more: boolean): HTMLElement => {
    const made = document.createElement('div')
    made.innerHTML = `<strong class="whatis__name">Coding agent</strong>${words === null ? '' : '<div class="whatis__words"></div>'}${more ? '<button class="whatis__more">More</button>' : ''}`
    const heights = new Map<Element, number>([[made, 340]])
    const said = made.querySelector('.whatis__words')
    if (said && words !== null) heights.set(said, words)
    vi.spyOn(HTMLElement.prototype, 'offsetHeight', 'get').mockImplementation(function (this: HTMLElement) {
      return heights.get(this) ?? 0
    })
    vi.spyOn(window, 'getComputedStyle').mockReturnValue({ lineHeight: '16px', paddingTop: '6px', borderTopWidth: '1px' } as CSSStyleDeclaration)
    return made
  }

  afterEach(() => vi.restoreAllMocks())

  it('its parts as they stand, and of its words two lines, with “More” under them', () => {
    expect(leastOf(laidOut(216, true))).toBe(340 - 216 + 39)
  })

  it('a line more where the card shows no “More” yet: it comes when the words are cut', () => {
    expect(leastOf(laidOut(216, false))).toBe(340 - 216 + 39 + 16)
  })

  it('its map at the one line it folds to, taken as two lines under its hairline; a folded map gives nothing', () => {
    const withMap = (folded: boolean): HTMLElement => {
      const made = laidOut(null, false)
      const map = document.createElement('div')
      map.className = 'neighbours'
      map.toggleAttribute('data-folded', folded)
      made.append(map)
      vi.spyOn(HTMLElement.prototype, 'offsetHeight', 'get').mockImplementation(function (this: HTMLElement) {
        return this === made ? 340 : this === map ? 180 : 0
      })
      return made
    }

    expect(leastOf(withMap(false))).toBe(340 - 180 + 39)
    expect(leastOf(withMap(true))).toBe(340)
  })

  it('as high as it is where it has no words, or words of two lines at the most: it has nothing to give', () => {
    expect(leastOf(laidOut(null, false))).toBe(340)
    expect(leastOf(laidOut(39, false))).toBe(340)
  })
})

describe('the card while someone presents', () => {
  it('is as large as a caption: the name as its words, the sentence as its title', () => {
    Object.defineProperty(window, 'innerHeight', { value: 1080, configurable: true })
    now({ presenting: true })

    pointAt('agent')
    rest()

    expect(says()).toEqual(AGENT)
    expect(card()?.style.getPropertyValue('--whatis-name')).toBe('30px')
    expect(card()?.style.getPropertyValue('--whatis-sentence')).toBe('24px')
  })

  it('follows the height of the stage', () => {
    expect(audienceSizes(720)).toEqual({ '--whatis-name': '20px', '--whatis-sentence': '16px' })
    expect(audienceSizes(1080)).toEqual({ '--whatis-name': '30px', '--whatis-sentence': '24px' })
  })

  it('has the interface’s own sizes at rest: the sheet’s, with none set on the card', () => {
    pointAt('agent')
    rest()

    expect(card()?.style.getPropertyValue('--whatis-name')).toBe('')
    expect(card()?.style.getPropertyValue('--whatis-sentence')).toBe('')
  })
})

describe('how the card of a shape is headed', () => {
  const shaped = (from: Partial<NodeItem>) => createNode({ id: 'shape', layerId: 'l', ...from })
  const sentenceOf = (concept: string) => kindSentence({ concept, kind: 'box' })

  it.each([
    ['a shape of the Library with a name of its own', { concept: 'gateway', label: 'Load balancer' }, { name: 'Load balancer', kind: 'API gateway', sentence: 'The front door for requests.' }],
    ['a shape that still carries the name of its kind, capitals aside', { concept: 'webhook', label: 'webhook' }, { name: 'webhook', kind: '', sentence: sentenceOf('webhook') }],
    ['a shape that wears the shorter name the Library laid it under', { concept: 'azure-front-door', label: 'Front Door' }, { name: 'Front Door', kind: 'Azure Front Door', sentence: sentenceOf('azure-front-door') }],
    ['a shape of the Library with no name', { concept: 'gateway', label: '' }, { name: 'API gateway', kind: '', sentence: 'The front door for requests.' }],
    ['a named product with a name of its own', { concept: 'openclaw', label: 'Our helper' }, { name: 'Our helper', kind: 'OpenClaw', sentence: sentenceOf('openclaw') }],
    ['a plain box with a name', { kind: 'box', label: 'A box' }, { name: 'A box', kind: '', sentence: '' }],
    ['a plain box with no name', { kind: 'box', label: '' }, { name: 'Box', kind: '', sentence: '' }],
    ['a plain box named by the word of its outline', { kind: 'box', label: 'Box' }, { name: 'Box', kind: '', sentence: '' }],
    ['a text', { kind: 'text', label: 'Some words' }, { name: 'Some words', kind: '', sentence: '' }],
    ['a shape whose concept the catalogue does not have', { concept: 'not-in-the-catalogue', kind: 'cylinder', label: 'Mine' }, { name: 'Mine', kind: '', sentence: '' }],
  ] as const)('%s', (_shape, from, head) => {
    expect(headOf(shaped(from))).toEqual(head)
  })

  it('says a name on one line, without a mark that turns the direction or a mark of no width, cut where it is long; a name of blanks alone gives the kind', () => {
    const turnsDirection = String.fromCodePoint(0x202e)
    const noWidth = String.fromCodePoint(0x200b)
    const headed = (label: string) => headOf(shaped({ kind: 'box', label })).name

    expect(headed('Two\nlines')).toBe('Two lines')
    expect(headed(`A${turnsDirection}b${noWidth}c`)).toBe('Abc')
    expect(headed('x'.repeat(10_000))).toBe(`${'x'.repeat(79)}…`)
    expect(headed(' \n\t ')).toBe('Box')
  })

  it('says a sticky note that is a small document by its words, and a plain note of the same text as typed', () => {
    expect(headOf(stickyNote('l')).name).toBe(NOTE_WORDS)
    expect(headOf(stickyNote('l', 'plain')).name).toBe(NOTE_TYPED_ON_ONE_LINE)
  })

  it('draws the kind right under the name, and no kind and no sentence for a plain box', () => {
    pointAt('agent')
    rest()
    const kind = card()?.querySelector('.whatis__name')?.nextElementSibling

    expect([kind?.className, kind?.textContent]).toEqual(['whatis__kind', 'Ephemeral agent'])

    pointAt('box')
    rest()

    expect(card()?.querySelectorAll('.whatis__kind, .whatis__sentence')).toHaveLength(0)
  })
})
