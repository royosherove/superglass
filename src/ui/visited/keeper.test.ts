// @vitest-environment jsdom
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { select, stageSelects, ui } from '../../commands/defs/testkit'
import { programBegins } from '../../remote/byProgram'
import { applyUiActions } from '../../remote/uiActions'
import { setStageElement } from '../../scene/interaction/stage'
import { useDoc } from '../../store/docStore'
import { useUI } from '../../store/uiStore'
import { useTutorial } from '../../tutorials/store'
import type { Phase } from '../../tutorials/store'
import { outlook } from './go'
import { whose } from './keeper'
import { useVisited } from './store'
import { aTaskLater, freshPage, places, visitByHand } from './testkit'

vi.mock('../../export', async () => (await import('../../commands/defs/standIns')).exportStandIn())
vi.mock('../../persistence', async () => (await import('../../commands/defs/standIns')).persistenceStandIn())
vi.mock('../../scene/interaction', async () => (await import('../../commands/defs/standIns')).interactionStandIn())

const says = () => [outlook('back').says, outlook('forward').says]

beforeEach(() => {
  freshPage()
})

describe('whose hand changes the selection: one question', () => {
  it("is a person's by default", () => {
    expect(whose()).toBe('person')
  })

  it("is the arrows' while their own going has the stage", () => {
    useVisited.setState({ going: true })
    expect(whose()).toBe('arrows')
  })

  it("is a program's from the moment its actions begin until they are over", () => {
    const done = programBegins()
    expect(whose()).toBe('program')
    done()
    done()
    expect(whose()).toBe('person')
  })

  it.each<[Phase, string]>([
    ['opening', 'tutorial'],
    ['task', 'tutorial'],
    ['left', 'person'],
    ['ended', 'person'],
    ['none', 'person'],
  ])("in a tutorial's phase “%s” it is the %s's", (phase, hand) => {
    useTutorial.setState({ phase })
    expect(whose()).toBe(hand)
  })

  it("is the room's while presenting, and a capture's while one is made", () => {
    useUI.setState({ presenting: true })
    expect(whose()).toBe('presenting')
    useUI.setState({ presenting: false, exporting: true })
    expect(whose()).toBe('capture')
  })

  it("is the history's inside an Undo, as the store's listeners are called for it", () => {
    useDoc.getState().renameDocument('Another name')
    const heard: string[] = []
    const stop = useDoc.subscribe(() => heard.push(whose()))
    useDoc.getState().undo()
    stop()
    expect(heard).toContain('history')
    expect(whose()).toBe('person')
  })
})

describe('who makes a visit', () => {
  it('a person does, by a shape, by a connector and by several selected together', async () => {
    await visitByHand(['a'])
    await visitByHand([], ['ab'])
    await visitByHand(['a', 'b', 'c'])
    expect(places()).toEqual({ list: ['a', 'ab', 'a/b/c'], at: 2 })
  })

  it('Undo and Redo that change the selection make none', async () => {
    await visitByHand(['a'])
    const id = useDoc.getState().addNode({ layerId: 'base', label: 'New' })
    await visitByHand([id])
    const before = places()
    useDoc.getState().undo()
    await aTaskLater()
    useDoc.getState().redo()
    await aTaskLater()
    expect(places()).toEqual(before)
  })

  it("what a program selects through the server's door is none: “Go back” lands on what the person highlighted last", async () => {
    await visitByHand(['a'])
    await visitByHand(['b'])
    await applyUiActions([{ type: 'select', shapes: ['c'] }])
    await aTaskLater()
    expect(ui().selection.nodeIds).toEqual(['c'])
    expect(places()).toEqual({ list: ['a', 'b'], at: 1 })
    expect(says()).toEqual(['Go back to “Route”', 'Nothing to go forward to until you go back'])
  })

  it('a tutorial makes none, and begins a new list as it opens', async () => {
    await visitByHand(['a'])
    useTutorial.setState({ phase: 'opening' })
    expect(places()).toEqual({ list: [], at: -1 })
    await visitByHand(['b'])
    useTutorial.setState({ phase: 'task' })
    await visitByHand(['c'])
    expect(places().list).toEqual([])
    expect(says()).toEqual(['Go back and Go forward rest during a tutorial', 'Go back and Go forward rest during a tutorial'])
  })

  it('presenting and a capture make none', async () => {
    await visitByHand(['a'])
    useUI.setState({ presenting: true })
    await visitByHand(['b'])
    useUI.setState({ presenting: false, exporting: true })
    await visitByHand(['c'])
    expect(places()).toEqual({ list: ['a'], at: 0 })
  })

  describe('a press on what a program highlighted, which changes nothing in the store', () => {
    /** A press and its release at `target`, with the scene's word of what the pointer is on. */
    async function pressAt(target: EventTarget, hoveredNodeId: string | null): Promise<void> {
      useUI.getState().setHovered({ nodeId: hoveredNodeId })
      target.dispatchEvent(new Event('pointerdown', { bubbles: true }))
      target.dispatchEvent(new Event('pointerup', { bubbles: true }))
      await aTaskLater()
    }

    let stage: HTMLElement
    beforeEach(async () => {
      stage = document.body.appendChild(document.createElement('div'))
      setStageElement(stage)
      await visitByHand(['a'])
      await visitByHand(['b'])
      await applyUiActions([{ type: 'select', shapes: ['c'] }])
    })
    afterEach(() => {
      setStageElement(null)
      stage.remove()
      useUI.getState().setHovered({ nodeId: null })
    })

    it("on the stage, on that shape, is the person's visit", async () => {
      await pressAt(stage, 'c')
      expect(places()).toEqual({ list: ['a', 'b', 'c'], at: 2 })
    })

    it('on the stage beside it is none', async () => {
      await pressAt(stage, null)
      expect(places()).toEqual({ list: ['a', 'b'], at: 1 })
    })

    it('on a panel is none, wherever the scene last saw the pointer', async () => {
      await pressAt(document.body, 'c')
      expect(places()).toEqual({ list: ['a', 'b'], at: 1 })
    })

    it('while a tutorial has the drawing is none', async () => {
      useTutorial.setState({ phase: 'task' })
      await pressAt(stage, 'c')
      expect(places().list).toEqual(['a', 'b'])
    })
  })

  it('the shape a diagram was left through by a person is one', async () => {
    stageSelects('a')
    await aTaskLater()
    expect(places()).toEqual({ list: ['a'], at: 0 })
  })
})

describe('a visit is taken at rest, one task later', () => {
  it('a marquee is ONE place: what it holds when the pointer is let go', async () => {
    useUI.getState().setGesture('marquee')
    for (const ids of [['a'], ['a', 'b'], ['a', 'b', 'c']]) {
      select(ids)
      await aTaskLater()
    }
    expect(places().list).toEqual([])
    useUI.getState().setGesture(null)
    await aTaskLater()
    expect(places()).toEqual({ list: ['a/b/c'], at: 0 })
  })

  it('a press that is called off makes none: the old selection is back before the pointer is up', async () => {
    await visitByHand(['a'])
    window.dispatchEvent(new Event('pointerdown'))
    select(['b'])
    await aTaskLater()
    select(['a'])
    window.dispatchEvent(new Event('pointerup'))
    await aTaskLater()
    expect(places()).toEqual({ list: ['a'], at: 0 })
  })

  it('a press on a shape is a visit once the pointer is up', async () => {
    window.dispatchEvent(new Event('pointerdown'))
    select(['b'])
    await aTaskLater()
    expect(places().list).toEqual([])
    window.dispatchEvent(new Event('pointerup'))
    await aTaskLater()
    expect(places().list).toEqual(['b'])
  })

  it('a selection made while the stage is not steady and taken back in the same turn makes none', async () => {
    stageSelects('a')
    useUI.getState().clearSelection()
    await aTaskLater()
    expect(places().list).toEqual([])
  })

  it('Shift and a click only grows the present place: it takes its seat and what was forward stays', async () => {
    await visitByHand(['a'])
    await visitByHand(['b'])
    useVisited.setState({ visited: { ...useVisited.getState().visited, at: 0 } })
    select(['a'])
    await visitByHand(['a', 'c'])
    expect(places()).toEqual({ list: ['a/c', 'b'], at: 0 })
  })

  it.each([
    ['deleted through the store', () => useDoc.getState().removeNodes(['b'])],
    ['on a layer that is then hidden', () => useDoc.getState().updateLayer('mid', { visible: false })],
  ])('two shapes selected and one %s: the present place still, and the arrows say what they said', async (_, lose) => {
    await visitByHand(['c'])
    await visitByHand(['b', 'm'])
    const before = { places: places(), says: says() }
    lose()
    await aTaskLater()
    expect(ui().selection.nodeIds).toHaveLength(1)
    expect({ places: places(), says: says() }).toEqual(before)
  })
})
