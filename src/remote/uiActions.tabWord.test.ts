// @vitest-environment jsdom
import { afterEach, beforeAll, beforeEach, describe, expect, it, vi } from 'vitest'
import { DID, HELD_PRESENTING, refusedBecause } from '../api/view'
import { factoryDoc } from '../factory/engine/testkit'
import { useDoc } from '../store/docStore'
import { useUI } from '../store/uiStore'
import type { InnerTabLanding } from '../ui/docTabs/agentTab'
import { FREE_HAND } from './hand'
import { applyAndTell, heldForTalk, INNER_TAB_SAID, innerTabsBy } from './uiActions'

/*
 * A page obeys the word `tab` of the action that opens the diagram inside a shape through a door that the
 * start of the app hands it (src/app/boot.ts): the tab is asked first, and where there is none nothing of the
 * action is done. These rows hold what the page asks of the door and what it says; the door has rows of its own.
 */

const tabOf = vi.fn<(shape: string) => InnerTabLanding>()
const told = async (action: object): Promise<{ understood: boolean; did: string }> => (await applyAndTell([{ type: 'openDiagram', shape: 'press', ...action }], FREE_HAND))[0]
const onStage = (): string | null => useDoc.getState().doc.openDiagramId ?? null

beforeAll(() => {
  // Reduced motion: a diagram is opened without the animation, so the rows need no clock.
  window.matchMedia = ((query: string) => ({ matches: true, media: query })) as unknown as typeof window.matchMedia
})

beforeEach(() => {
  const doc = factoryDoc([{ id: 'press', label: 'Press' }, { id: 'ink', label: 'Ink store' }], [], { plates: { shapes: [{ id: 'etch', label: 'Etch' }], connectors: [] } })
  doc.nodes.press.explodesTo = 'plates'
  useDoc.getState().setDocument(doc)
  tabOf.mockReset()
  innerTabsBy(tabOf)
})
afterEach(() => useUI.setState({ presenting: false }))

describe('the word "tab" of the action that opens the diagram inside a shape, on a page', () => {
  it('asks the door for the tab of that shape, then goes inside', async () => {
    tabOf.mockReturnValue('opened')
    expect(await told({ tab: true })).toEqual({ understood: true, did: `${DID.done}; the diagram inside has a tab of its own now.` })
    expect(tabOf.mock.calls).toEqual([['press']])
    expect(onStage()).toBe('plates')
  })

  it('says that the tab is there already where it stood, and goes inside all the same', async () => {
    tabOf.mockReturnValue('there')
    expect(await told({ tab: true })).toEqual({ understood: true, did: `${DID.done}; the tab of the diagram inside is there already.` })
    expect(onStage()).toBe('plates')
  })

  it('is refused with the reason of the door, and nothing of it is done: the stage does not go inside', async () => {
    tabOf.mockReturnValue({ why: 'A made-up reason.' })
    expect(await told({ tab: true })).toEqual({ understood: true, did: refusedBecause('A made-up reason.') })
    expect(onStage()).toBeNull()
  })

  it('answers that it could not until the start of the app has said who gives a tab, and stays outside', async () => {
    innerTabsBy(() => 'not')
    expect((await told({ tab: true })).did).toBe(INNER_TAB_SAID.not)
    expect(INNER_TAB_SAID.not).toBe(refusedBecause('A tab could not be given on this page.'))
    expect(onStage()).toBeNull()
  })

  it.each([undefined, false, 'true', 1, null])('obeys the word only where it is exactly true: with %j the door is not asked and the diagram opens as it always did', async (tab) => {
    expect(await told({ tab })).toEqual({ understood: true, did: DID.done })
    expect(tabOf).not.toHaveBeenCalled()
    expect(onStage()).toBe('plates')
  })

  it('does not ask the door for a shape with no diagram inside', async () => {
    expect((await told({ shape: 'ink', tab: true })).did).toBe(DID.nothing)
    expect(tabOf).not.toHaveBeenCalled()
  })

  it('is held back while the person presents, whatever else it says: the door is not asked and the stage stays', async () => {
    useUI.setState({ presenting: true })
    expect((await told({ tab: true })).did).toBe(HELD_PRESENTING)
    expect((await told({ tab: true, evenPresenting: true })).did).toBe(HELD_PRESENTING)
    expect(tabOf).not.toHaveBeenCalled()
    expect(onStage()).toBeNull()
  })

  it('is told apart from the opening without the word, which says "evenPresenting" and is obeyed before a room', () => {
    useUI.setState({ presenting: true })
    expect(heldForTalk([{ type: 'openDiagram', shape: 'press', tab: true, evenPresenting: true }])).toBe(true)
    expect(heldForTalk([{ type: 'openDiagram', shape: 'press', evenPresenting: true }])).toBe(false)
    expect(heldForTalk([{ type: 'openDiagram', shape: 'press' }])).toBe(true)
  })
})
