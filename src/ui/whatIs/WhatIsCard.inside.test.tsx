// @vitest-environment jsdom
import { act } from 'react'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { splitDefs } from '../../commands/meta'
import { registerCommands, unregisterCommands } from '../../commands/registry'
import { createNode } from '../../model/defaults'
import { newSubDiagram } from '../../model/diagrams'
import { useRun } from '../../factory'
import { bridge } from '../../scene/bridge'
import { mountFakeStage } from '../../scene/overlay/testing/fakeStage'
import { useDoc } from '../../store/docStore'
import { HOVER_DELAY } from '../kit/Tooltip'
import { chooseCardStay, resetCardStay } from '../settings/cardStayChoices'
import { USUAL_STAY_MS } from './staysFor'
import { BOX, card, now, onWindow, pointAt, rest, says, sceneSays, theCardOnAPage, wait, walk } from './testing/cardOnPage'

/** The door into a diagram inside, the stage's answers to a right click and to a left press, and the maker of the small picture: watched, not run. */
const doors = vi.hoisted(() => ({ opened: vi.fn(async () => true), rightClicked: vi.fn(), leftPressed: vi.fn(), makerAsked: vi.fn(async () => () => null) }))
vi.mock('../../scene/diagramTransition', async (original) => ({ ...(await original<typeof import('../../scene/diagramTransition')>()), openDiagramOf: doors.opened }))
vi.mock('../../scene/overlay/rightClickAt', () => ({ rightClickAt: doors.rightClicked, leftPressAt: doors.leftPressed }))
vi.mock('../diagramPicture/usePicture', () => ({ loadPictureMaker: doors.makerAsked, usePicture: () => 'data:image/svg+xml,the-small-picture' }))

/*
 * The card of a shape that holds a diagram inside (a pointer at rest is shown a small picture of that
 * diagram, and a click on the picture goes into it): the row with the small
 * picture, the pointer that goes onto the card, the click that goes in, and the presses that are the stage's.
 * The picture itself is src/ui/diagramPicture's; how it all looks is seen in the running app.
 */

theCardOnAPage()

beforeEach(() => {
  for (const door of Object.values(doors)) door.mockClear()
})

describe('the card of a shape that holds a diagram inside: a card a person can go into', () => {
  const CI = ['Ephemeral agent', 'Spins up for one task, then goes away.']
  const row = () => card()?.querySelector<HTMLElement>('.whatis__inside') ?? null
  /** An event of the pointer on a part of the card, as the page sends it. */
  const fire = (target: Element | null, type: string, init: MouseEventInit = {}): MouseEvent => {
    const event = new MouseEvent(type, { bubbles: true, cancelable: true, ...init })
    act(() => void target?.dispatchEvent(event))
    return event
  }
  /** The pointer goes from the shape onto its card: the scene no longer has it. */
  const ontoCard = () => {
    sceneSays(null)
    act(() => void card()?.dispatchEvent(new Event('pointerenter')))
  }
  const offCard = () => act(() => void card()?.dispatchEvent(new Event('pointerleave')))
  /** The pointer rests on the shape with the diagram inside and then goes onto the card that came. */
  const goOntoTheCard = () => {
    pointAt('ci')
    rest()
    ontoCard()
  }

  beforeEach(() => {
    act(() =>
      useDoc.setState(({ doc }) => {
        const layerId = doc.layers[0].id
        const inside = newSubDiagram('Inside CI', 'inside')
        inside.nodes = { a: createNode({ id: 'a', layerId: inside.layers[0].id }), b: createNode({ id: 'b', layerId: inside.layers[0].id }) }
        const ci = { ...createNode({ id: 'ci', layerId, concept: 'ephemeral-agent', label: 'CI pipeline' }), explodesTo: 'inside' }
        const note = { ...createNode({ id: 'note', layerId, kind: 'text', label: 'Read me' }), explodesTo: 'inside' }
        return { doc: { ...doc, nodes: { ...doc.nodes, ci, note }, diagrams: { inside } } }
      }),
    )
  })

  it('shows the diagram inside as one row that is one button: its small picture, its name, how many shapes it holds and how to open it', () => {
    pointAt('ci')
    rest()

    expect(says()).toEqual(CI)
    expect(row()?.tagName).toBe('BUTTON')
    expect(row()?.textContent).toMatch(/^Inside CI2 shapesClick to open/)
    expect(row()?.querySelector('img')?.getAttribute('src')).toBe('data:image/svg+xml,the-small-picture')
    expect(row()?.querySelector('img')?.alt).toBe('The diagram inside CI pipeline: Inside CI')
    expect(row()?.getAttribute('aria-label')).toMatch(/^Open the diagram inside CI pipeline/)
  })

  it('is a group named after its shape, which takes the pointer', () => {
    pointAt('ci')
    rest()

    expect(card()?.getAttribute('role')).toBe('group')
    expect(card()?.getAttribute('aria-label')).toBe('What CI pipeline is')
    expect(card()?.hasAttribute('data-pressable')).toBe(true)
  })

  it('a card with nothing to press still lets the pointer through: a tooltip, as before', () => {
    pointAt('agent')
    rest()

    expect(card()?.getAttribute('role')).toBe('tooltip')
    expect(card()?.hasAttribute('data-pressable')).toBe(false)
    expect(card()?.hasAttribute('aria-label')).toBe(false)
    expect(row()).toBeNull()
  })

  it('comes for a text that holds a diagram inside, with the row under the text’s own name and no sentence', () => {
    pointAt('note')
    rest()

    expect(says()).toEqual(['Read me', ''])
    expect(card()?.querySelector('.whatis__sentence')).toBeNull()
    expect(row()?.tagName).toBe('BUTTON')
  })

  it('goes when the pointer has left the shape for a second, and not before', () => {
    pointAt('ci')
    rest()

    pointAt(null)
    wait(USUAL_STAY_MS - 1)
    expect(says()).toEqual(CI)

    wait(1)
    expect(says()).toBeNull()
  })

  it('stays for as long as the pointer is on it, and goes a second after the pointer has left it', () => {
    goOntoTheCard()
    wait(USUAL_STAY_MS * 20)
    expect(says()).toEqual(CI)

    offCard()
    wait(USUAL_STAY_MS - 1)
    expect(says()).toEqual(CI)
    wait(1)
    expect(says()).toBeNull()
  })

  it('stays for as long as the pointer is on its shape, and goes a second after the pointer, off the shape and the card, last came nearer to the card', () => {
    pointAt('ci')
    rest()
    wait(USUAL_STAY_MS * 20)
    expect(says()).toEqual(CI)

    sceneSays(null)
    // On a page without layout the card stands at the window's corner: toward it is up and to the left.
    for (const near of [20, 16, 12]) {
      wait(USUAL_STAY_MS / 4)
      onWindow(new MouseEvent('pointermove', { clientX: near, clientY: near }))
      expect(says()).toEqual(CI)
    }
    wait(USUAL_STAY_MS - 1)
    expect(says()).toEqual(CI)

    wait(1)
    expect(says()).toBeNull()
  })

  it('stays where the pointer comes back onto the shape before the second is over', () => {
    pointAt('ci')
    rest()

    sceneSays(null)
    wait(USUAL_STAY_MS - 100)
    sceneSays('ci')
    wait(USUAL_STAY_MS * 20)

    expect(says()).toEqual(CI)
  })

  it('with “Until I move on to something else” chosen in Settings it stays until a key', () => {
    chooseCardStay('untilMovedOn')
    pointAt('ci')
    rest()

    sceneSays(null)
    wait(USUAL_STAY_MS * 600)
    expect(says()).toEqual(CI)

    onWindow(new KeyboardEvent('keydown', { key: 'Shift' }))
    expect(says()).toBeNull()
    resetCardStay()
  })

  it('is the same card while the pointer crosses from the shape onto it: it does not go and come again', () => {
    pointAt('ci')
    rest()
    const came = card()

    ontoCard()
    wait(HOVER_DELAY * 2)

    expect(card()).toBe(came)
  })

  it('gives way to another shape’s card as soon as the pointer has rested on that shape, well inside the second: never two cards, and no wait for the first to go', () => {
    pointAt('ci')
    rest()

    pointAt('box')
    wait(HOVER_DELAY - 1)
    expect(says()).toEqual(CI)

    wait(1)
    expect(says()).toEqual(BOX)
    expect(document.querySelectorAll('.whatis')).toHaveLength(1)
  })

  it('does not give way to a shape that lies under it while the pointer is inside it', () => {
    goOntoTheCard()
    sceneSays('box')
    wait(HOVER_DELAY * 3)

    expect(says()).toEqual(CI)
    expect(document.querySelectorAll('.whatis')).toHaveLength(1)
  })

  describe('a card that took the place of a kept one is kept in its turn', () => {
    /** The card of the text is kept while the pointer rests on "CI pipeline", whose card then takes its place. */
    const takeThePlace = () => {
      pointAt('note')
      rest()
      pointAt('ci')
      rest()
    }

    it('stays where the hand leaves its shape at once and goes for it: the rest done while the other card was kept is not asked of it again', () => {
      takeThePlace()
      expect(says()).toEqual(CI)

      sceneSays(null)
      wait(HOVER_DELAY - 1)
      expect(says()).toEqual(CI)

      ontoCard()
      wait(USUAL_STAY_MS * 3)
      expect(says()).toEqual(CI)
      expect(document.querySelectorAll('.whatis')).toHaveLength(1)
    })

    it('goes a second after the pointer has left its shape and it, as any card does', () => {
      takeThePlace()

      pointAt(null)
      wait(USUAL_STAY_MS - 1)
      expect(says()).toEqual(CI)

      wait(1)
      expect(says()).toBeNull()
    })

    it('is kept as before where the hand stays on its shape for a rest more before it leaves', () => {
      takeThePlace()
      rest()

      sceneSays(null)
      wait(HOVER_DELAY)
      expect(says()).toEqual(CI)
    })
  })

  describe('a hand on its way to the card does not rest on what it crosses, nor on what lies under a pause on its way', () => {
    /** The hand takes the pointer to `far` px from the card: on a page without layout the card stands at the window's corner. */
    const moveTo = (far: number) => onWindow(new MouseEvent('pointermove', { clientX: far, clientY: 0 }))
    /** The card of "CI pipeline" has come, and the pointer has left the shape, 100 px from the card. */
    const leaveTheShape = () => {
      pointAt('ci')
      rest()
      moveTo(100)
      sceneSays(null)
    }

    it('arrives across another shape, however slowly: the shape it crosses for a second is not rested on while each move brings the pointer nearer', () => {
      leaveTheShape()

      sceneSays('box')
      for (let far = 96; far >= 20; far -= 4) {
        moveTo(far)
        wait(50)
      }
      expect(says()).toEqual(CI)

      ontoCard()
      wait(USUAL_STAY_MS * 3)
      expect(says()).toEqual(CI)
      expect(document.querySelectorAll('.whatis')).toHaveLength(1)
    })

    /** The hand goes nearer to the card over the shape "Box", which lies on its way, and stops on it, 70 px from the card. */
    const stopOnTheWay = () => {
      leaveTheShape()
      sceneSays('box')
      for (const far of [90, 80, 70]) {
        wait(200)
        moveTo(far)
      }
    }

    afterEach(() => resetCardStay())

    it.each([500, 900])('arrives after a pause of %i ms on what it crosses: what lies under the pause does not take the card’s place', (pause) => {
      stopOnTheWay()
      wait(pause)
      expect(says()).toEqual(CI)

      moveTo(40)
      ontoCard()
      wait(USUAL_STAY_MS * 3)
      expect(says()).toEqual(CI)
      expect(document.querySelectorAll('.whatis')).toHaveLength(1)
    })

    it('a pointer that stops there for longer than the card stays rests there: what it lies on takes the place a second after its last move nearer', () => {
      stopOnTheWay()
      wait(USUAL_STAY_MS - 1)
      expect(says()).toEqual(CI)

      wait(1)
      expect(says()).toEqual(BOX)
      wait(100)
      expect(says()).toEqual(BOX)
      expect(document.querySelectorAll('.whatis')).toHaveLength(1)
    })

    it('waits the time a person chose in Settings: two seconds', () => {
      chooseCardStay('two')
      stopOnTheWay()
      wait(2000 - 1)
      expect(says()).toEqual(CI)

      wait(1)
      expect(says()).toEqual(BOX)
    })

    it('“Until I move on to something else”: no pause on the way gives the card away; a hand that turns away from the card there has moved on, and rests where it lies', () => {
      chooseCardStay('untilMovedOn')
      stopOnTheWay()
      wait(600 * USUAL_STAY_MS)
      expect(says()).toEqual(CI)

      moveTo(75)
      rest()
      expect(says()).toEqual(BOX)
    })

    it('a hand that was on its way and turns away gets the card of the shape it lies on a rest after it arrived there, as before', () => {
      leaveTheShape()
      moveTo(90)

      sceneSays('box')
      moveTo(95)
      wait(HOVER_DELAY - 1)
      expect(says()).toEqual(CI)

      wait(1)
      expect(says()).toEqual(BOX)
    })

    it('along a row the times are as they were: the next shape’s card comes a rest after the pointer arrived on it, and not before', () => {
      pointAt('ci')
      rest()

      pointAt('box')
      wait(HOVER_DELAY - 1)
      expect(says()).toEqual(CI)

      wait(1)
      expect(says()).toEqual(BOX)
    })

    it('a hand that goes away from the card and rests on a shape gets that shape’s card a rest after it arrived there, as before', () => {
      leaveTheShape()

      sceneSays('box')
      for (const far of [110, 120, 130]) {
        wait(100)
        moveTo(far)
      }
      wait(HOVER_DELAY - 300 - 1)
      expect(says()).toEqual(CI)

      wait(1)
      expect(says()).toEqual(BOX)
    })

    it('with no card kept nothing changes: the next shape’s card comes a rest after the pointer arrived there, whichever way the hand moves meanwhile', () => {
      pointAt('agent')
      rest()
      moveTo(100)

      sceneSays('box')
      for (const far of [90, 80, 70]) {
        wait(100)
        moveTo(far)
      }
      wait(HOVER_DELAY - 300 - 1)
      expect(says()).toBeNull()

      wait(1)
      expect(says()).toEqual(BOX)
    })
  })

  it('a left press on the row is no "let go", and the click goes inside by the chip’s door, creating nothing', () => {
    goOntoTheCard()

    fire(row(), 'pointerdown')
    fire(row(), 'pointerup')
    expect(says()).toEqual(CI)

    fire(row(), 'click')
    expect(doors.opened).toHaveBeenCalledExactlyOnceWith('ci', { create: false, fromStart: true })
    expect(doors.rightClicked).not.toHaveBeenCalled()
    expect(doors.leftPressed).not.toHaveBeenCalled()
  })

  it('a click on the small picture goes inside: the picture is part of the row', () => {
    goOntoTheCard()

    fire(row()?.querySelector('img') ?? null, 'pointerdown')
    fire(row()?.querySelector('img') ?? null, 'click')

    expect(doors.opened).toHaveBeenCalledExactlyOnceWith('ci', { create: false, fromStart: true })
    expect(doors.leftPressed).not.toHaveBeenCalled()
  })

  describe('a left press on its plate is the stage’s', () => {
    const AT = { clientX: 321, clientY: 123 }

    it.each([
      ['the name at its head', () => card()?.querySelector('.whatis__name') ?? null],
      ['the sentence under the name', () => card()?.querySelector('.whatis__sentence') ?? null],
      ['its own edge, between its parts', () => card()],
    ])('a press on %s is handed to the stage as it came, once, and the card goes: the diagram inside is not opened', (_part, part) => {
      goOntoTheCard()

      const press = fire(part(), 'pointerdown', AT)

      expect(doors.leftPressed).toHaveBeenCalledExactlyOnceWith(press)
      expect(says()).toBeNull()
      expect(doors.opened).not.toHaveBeenCalled()
      expect(doors.rightClicked).not.toHaveBeenCalled()
    })

    it('a click that ends on the plate presses nothing of the card: the head is no way in', () => {
      goOntoTheCard()

      fire(card()?.querySelector('.whatis__name') ?? null, 'click', AT)

      expect(doors.opened).not.toHaveBeenCalled()
    })

    it('a press of the middle button on the plate is nobody’s: nothing is handed on and the card stays', () => {
      goOntoTheCard()

      fire(card()?.querySelector('.whatis__name') ?? null, 'pointerdown', { button: 1, ...AT })

      expect(doors.leftPressed).not.toHaveBeenCalled()
      expect(says()).toEqual(CI)
    })
  })

  it('goes as the move into the diagram begins', () => {
    goOntoTheCard()

    now({ diagramTransition: 'entering' })

    expect(says()).toBeNull()
  })

  it.each(['keydown', 'wheel', 'pointerdown'])('goes at a %s elsewhere while the pointer is on it', (type) => {
    goOntoTheCard()

    onWindow(new Event(type))

    expect(says()).toBeNull()
  })

  it('says "This is the diagram you are in", with no picture and nothing to press, for a shape that stands in its own diagram', () => {
    act(() => useDoc.setState(({ doc }) => ({ doc: { ...doc, openDiagramId: 'inside' } })))

    pointAt('ci')
    rest()

    expect(row()?.tagName).toBe('SPAN')
    expect(row()?.textContent).toBe('This is the diagram you are in')
    expect(card()?.querySelector('img, .whatis__picture')).toBeNull()
    expect(card()?.getAttribute('role')).toBe('tooltip')
    expect(card()?.hasAttribute('data-pressable')).toBe(false)
  })

  it('asks for the maker of the small picture as the pointer enters a shape with a diagram inside: not at the start, and not for another shape', () => {
    expect(doors.makerAsked).not.toHaveBeenCalled()
    pointAt('agent')
    rest()
    expect(doors.makerAsked).not.toHaveBeenCalled()

    pointAt('ci')

    expect(doors.makerAsked).toHaveBeenCalledTimes(1)
  })

  describe('the right button on it is the stage’s', () => {
    const AT = { clientX: 321, clientY: 123 }
    /** The stage is asked once the browser’s own event for the press has passed. */
    const passed = () => wait(1)

    it('a right click whose release comes before the browser’s event for its menu (Windows, Linux)', () => {
      goOntoTheCard()

      fire(row(), 'pointerdown', { button: 2, ...AT })
      fire(row(), 'pointerup', { button: 2, ...AT })
      const menu = fire(document.body, 'contextmenu', { button: 2, ...AT })
      passed()

      expect(doors.rightClicked).toHaveBeenCalledExactlyOnceWith({ x: 321, y: 123 })
      expect(says()).toBeNull()
      expect(doors.opened).not.toHaveBeenCalled()
      // By then the card has gone: the stage, on which the event falls, stops the browser's menu there.
      expect(menu.defaultPrevented).toBe(false)
    })

    it('a right click whose browser’s event comes at the press, before the release (macOS)', () => {
      goOntoTheCard()

      fire(row(), 'pointerdown', { button: 2, ...AT })
      const menu = fire(row(), 'contextmenu', { button: 2, ...AT })
      expect(doors.rightClicked).not.toHaveBeenCalled()
      fire(row(), 'pointerup', { button: 2, ...AT })
      passed()

      expect(menu.defaultPrevented).toBe(true)
      expect(doors.rightClicked).toHaveBeenCalledExactlyOnceWith({ x: 321, y: 123 })
      expect(says()).toBeNull()
      expect(doors.opened).not.toHaveBeenCalled()
    })

    it('Ctrl with the left button on a Mac: the browser’s event comes at the press, and the press presses nothing', () => {
      goOntoTheCard()
      const button = row()

      fire(button, 'pointerdown', { button: 0, ctrlKey: true, ...AT })
      const menu = fire(button, 'contextmenu', { button: 0, ctrlKey: true, ...AT })
      fire(button, 'pointerup', { button: 0, ctrlKey: true, ...AT })
      fire(button, 'click', { button: 0, ctrlKey: true, ...AT })
      passed()

      expect(menu.defaultPrevented).toBe(true)
      expect(doors.rightClicked).toHaveBeenCalledExactlyOnceWith({ x: 321, y: 123 })
      expect(says()).toBeNull()
      expect(doors.opened).not.toHaveBeenCalled()
    })

    it('a right press that travelled is a drag: nothing is asked of the stage, and the browser’s menu does not show', () => {
      goOntoTheCard()

      fire(row(), 'pointerdown', { button: 2, ...AT })
      fire(row(), 'pointermove', { button: 2, clientX: AT.clientX + 30, clientY: AT.clientY })
      fire(row(), 'pointerup', { button: 2, clientX: AT.clientX + 30, clientY: AT.clientY })
      const menu = fire(row(), 'contextmenu', { button: 2, clientX: AT.clientX + 30, clientY: AT.clientY })
      passed()

      expect(menu.defaultPrevented).toBe(true)
      expect(doors.rightClicked).not.toHaveBeenCalled()
      expect(doors.opened).not.toHaveBeenCalled()
    })

    it('a press of the middle button calls nothing and presses nothing', () => {
      goOntoTheCard()

      fire(row(), 'pointerdown', { button: 1, ...AT })
      fire(row(), 'pointerup', { button: 1, ...AT })
      fire(row(), 'auxclick', { button: 1, ...AT })
      passed()

      expect(doors.rightClicked).not.toHaveBeenCalled()
      expect(doors.opened).not.toHaveBeenCalled()
      expect(says()).toEqual(CI)
    })

    it('a menu asked for by a key is stopped and does nothing: the card has no menu', () => {
      goOntoTheCard()

      const menu = fire(row(), 'contextmenu', { button: 0, ...AT })
      passed()

      expect(menu.defaultPrevented).toBe(true)
      expect(doors.rightClicked).not.toHaveBeenCalled()
      expect(says()).toEqual(CI)
    })
  })

  describe('how it says the diagram is opened', () => {
    /** The command that opens the diagram inside the selected shape, as far as the card reads it: its key. */
    const OPEN = splitDefs([{ id: 'diagram.open', title: 'Open the diagram inside', group: 'View', keys: ['Mod+Enter'], run: () => {} }])

    beforeEach(() => {
      registerCommands(OPEN)
      // The box the tests' walk arrives at holds the diagram as well.
      act(() => useDoc.setState(({ doc }) => ({ doc: { ...doc, nodes: { ...doc.nodes, box: { ...doc.nodes.box, explodesTo: 'inside' } } } })))
    })

    afterEach(() => unregisterCommands(OPEN.map((command) => command.id)))

    it('says the click, with the key beside it, where the pointer brought the card', () => {
      pointAt('box')
      rest()

      expect(row()?.textContent).toMatch(/^Inside CI2 shapesClick to open \S+$/)
    })

    it('says the key and no click where keys brought the card: a move of the pointer toward the row would take that card away', () => {
      walk()
      rest()

      expect(card()?.dataset.by).toBe('keys')
      expect(row()?.textContent).toMatch(/^Inside CI2 shapesPress \S+ to open$/)
    })
  })

  describe('the wheel on it is the stage’s', () => {
    /** A turn with its notches in the browsers' older words, which the stage reads. */
    type Turn = WheelEventInit & { wheelDeltaY?: number }
    /**
     * The tests' turn of the wheel. jsdom under Vitest takes no window as an event's view (the page's `window` is
     * not jsdom's own there) and keeps none of the older words: this one leaves the view out and carries the
     * notches it was given, as a browser's does.
     */
    class WheelEventOfThePage extends WheelEvent {
      constructor(type: string, { wheelDeltaY, ...init }: Turn = {}) {
        super(type, { ...init, view: null })
        Object.assign(this, { wheelDeltaY })
      }
    }
    /** The turns the canvas under the card heard. */
    let turns: (WheelEvent & Turn)[] = []

    beforeEach(() => {
      vi.stubGlobal('WheelEvent', WheelEventOfThePage)
      mountFakeStage()
      // The tests' stage with an element of the page for its canvas, so that it hears a turn as the real one does.
      const canvas = document.body.appendChild(document.createElement('div'))
      canvas.getBoundingClientRect = () => ({ left: 0, top: 0, width: 800, height: 600 }) as DOMRect
      turns = []
      canvas.addEventListener('wheel', (turn) => turns.push(turn))
      const stage = bridge.root as unknown as { gl: { domElement: HTMLElement }; internal: object }
      stage.gl.domElement = canvas
      // The scene has heard no pointer yet: asked to look again, it has nothing to look at.
      Object.assign(stage.internal, { lastEvent: { current: null } })
    })

    afterEach(() => {
      bridge.root?.gl.domElement.remove()
      bridge.store = null
      vi.unstubAllGlobals()
    })

    it('a turn of the wheel on the card is handed to the canvas as it came, at the pointer’s place; the card goes, and the turn is not the page’s', () => {
      goOntoTheCard()

      const turn = new WheelEvent('wheel', { bubbles: true, cancelable: true, deltaY: -100, wheelDeltaY: 120, ctrlKey: true, clientX: 321, clientY: 123 } as Turn)
      act(() => void row()?.dispatchEvent(turn))

      expect(turns.map(({ deltaY, wheelDeltaY, ctrlKey, clientX, clientY }) => [deltaY, wheelDeltaY, ctrlKey, clientX, clientY])).toEqual([[-100, 120, true, 321, 123]])
      expect(turn.defaultPrevented).toBe(true)
      expect(says()).toBeNull()
    })
  })

  describe('in the 3D view, where the small 3D model shows the diagram inside', () => {
    const picture = () => card()?.querySelector('img, .whatis__picture') ?? null

    beforeEach(() => now({ viewMode: '3d' }))

    afterEach(() => {
      now({ viewMode: '2d' })
      act(() => useRun.setState({ playing: false }))
    })

    it('the row of the pointer’s card has no picture and no box for one: it is one button that says the diagram’s name, how many shapes it holds and how to open it, and a click on it goes inside', () => {
      goOntoTheCard()

      expect(picture()).toBeNull()
      expect(row()?.tagName).toBe('BUTTON')
      expect(row()?.textContent).toMatch(/^Inside CI2 shapesClick to open/)
      expect(row()?.getAttribute('aria-label')).toMatch(/^Open the diagram inside CI pipeline/)

      fire(row(), 'click')
      expect(doors.opened).toHaveBeenCalledExactlyOnceWith('ci', { create: false, fromStart: true })
    })

    it('the card that keys brought keeps the picture', () => {
      act(() => useDoc.setState(({ doc }) => ({ doc: { ...doc, nodes: { ...doc.nodes, box: { ...doc.nodes.box, explodesTo: 'inside' } } } })))

      walk()
      rest()

      expect(card()?.dataset.by).toBe('keys')
      expect(row()?.querySelector('img')?.getAttribute('src')).toBe('data:image/svg+xml,the-small-picture')
    })

    it('does not ask for the maker of the small picture as the pointer enters a shape with a diagram inside', () => {
      pointAt('ci')
      rest()

      expect(says()).toEqual(CI)
      expect(doors.makerAsked).not.toHaveBeenCalled()
    })

    it.each([
      ['someone presents', () => now({ presenting: true })],
      ['a run plays', () => act(() => useRun.setState({ playing: true }))],
    ])('while %s the pointer’s card keeps the picture and asks for its maker: no small 3D model comes then', (_when, begin) => {
      begin()

      pointAt('ci')
      rest()

      expect(row()?.querySelector('img')?.getAttribute('src')).toBe('data:image/svg+xml,the-small-picture')
      expect(doors.makerAsked).toHaveBeenCalledTimes(1)
    })

    it('in Basic a shape that holds only a diagram inside still gets its card with the row', () => {
      now({ appMode: 'basic' })

      pointAt('ci')
      rest()

      expect(says()).toEqual(['CI pipeline', ''])
      expect(row()?.textContent).toMatch(/^Inside CI2 shapesClick to open/)
    })
  })

  describe('in Basic', () => {
    beforeEach(() => now({ appMode: 'basic' }))

    it('is headed by the shape’s own name, says no sentence and shows the row', () => {
      pointAt('ci')
      rest()

      expect(says()).toEqual(['CI pipeline', ''])
      expect(card()?.querySelector('.whatis__sentence')).toBeNull()
      expect(row()?.textContent).toMatch(/^Inside CI2 shapesClick to open/)
    })

    it('says a name of two lines whole, on one line: at its head, in what the card is called and on its row', () => {
      act(() => useDoc.setState(({ doc }) => ({ doc: { ...doc, nodes: { ...doc.nodes, ci: { ...doc.nodes.ci, label: 'DECISION\nMODEL' } } } })))

      pointAt('ci')
      rest()

      expect(says()).toEqual(['DECISION MODEL', ''])
      expect(card()?.getAttribute('aria-label')).toBe('What DECISION MODEL is')
      expect(row()?.getAttribute('aria-label')).toContain('DECISION MODEL')
    })

    it('goes inside at a click on the row', () => {
      goOntoTheCard()

      fire(row(), 'click')

      expect(doors.opened).toHaveBeenCalledExactlyOnceWith('ci', { create: false, fromStart: true })
    })

    it('does not come for a shape with no diagram inside', () => {
      pointAt('box')
      rest()

      expect(says()).toBeNull()
    })
  })
})
