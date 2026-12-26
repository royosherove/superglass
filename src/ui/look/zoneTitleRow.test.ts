// @vitest-environment jsdom
import { beforeAll, beforeEach, describe, expect, it, vi } from 'vitest'
import { agentWayOf } from '../../api/agentWays'
import { registerAllCommands } from '../../commands/defs'
import { resetApp, select } from '../../commands/defs/testkit'
import { commandHint, commandUnavailable } from '../../commands/meta'
import { getCommand, isEnabled, runCommand } from '../../commands/registry'
import { createDocument, createEdge, createNode } from '../../model/defaults'
import type { ArchDocument } from '../../model/types'
import { TAB, titleOnTab } from '../../model/zoneWords'
import { useDoc } from '../../store/docStore'
import { useUI } from '../../store/uiStore'
import { SELECT_FIRST } from '../moveInto/words'

vi.mock('../../export', async () => (await import('../../commands/defs/standIns')).exportStandIn())
vi.mock('../../persistence', async () => (await import('../../commands/defs/standIns')).persistenceStandIn())
vi.mock('../../scene/interaction', async () => (await import('../../commands/defs/standIns')).interactionStandIn())

/** The one row of the list of commands that lays the title of the selected zones on a tab: what it writes, its tick, what it says while it rests, and the operation that does the same for an agent. */

const ON_A_TAB = 'look.zoneTitle.tab'

const doc = () => useDoc.getState().doc
const steps = () => useDoc.getState().past.length
const command = () => getCommand(ON_A_TAB)!
const ticked = (): boolean => command().checked?.() === true
/** What the style of each of these shapes says of the title: `no key` where it holds no such word. */
const said = (...ids: string[]): unknown[] =>
  ids.map((id) => {
    const style: { titleAs?: string } = doc().nodes[id].style
    return 'titleAs' in style ? style.titleAs : 'no key'
  })

/** A mill: two zones (a yard and a loft), a zone with cut corners (a silo), a wheel and a sack, and a belt from the wheel to the sack. */
function mill(): ArchDocument {
  const made = createDocument()
  const layerId = made.layers[0].id
  made.nodes.yard = createNode({ id: 'yard', layerId, kind: 'zone', label: 'Yard' })
  made.nodes.loft = createNode({ id: 'loft', layerId, kind: 'zone', label: 'Loft', x: 600 })
  const silo = createNode({ id: 'silo', layerId, kind: 'zone', label: 'Silo', x: 1200 })
  made.nodes.silo = { ...silo, style: { ...silo.style, corner: 'cut', radius: 40 } }
  made.nodes.wheel = createNode({ id: 'wheel', layerId, kind: 'roundedBox', label: 'Wheel', z: 500 })
  made.nodes.sack = createNode({ id: 'sack', layerId, kind: 'roundedBox', label: 'Sack', x: 300, z: 500 })
  made.edges.belt = createEdge({ id: 'belt', source: 'wheel', target: 'sack' })
  return made
}

/** The mill with a word under the title of the loft that a newer build wrote. */
function millWithNewerWord(): ArchDocument {
  const made = mill()
  made.nodes.loft = { ...made.nodes.loft, style: { ...made.nodes.loft.style, titleAs: 'flag' } }
  return made
}

beforeAll(() => registerAllCommands())
beforeEach(() => resetApp(mill()))

describe('the row that lays the title of the selected zones on a tab', () => {
  it('is one row of the group Style, in both interfaces, with a second line and no key of its own', () => {
    for (const appMode of ['basic', 'factory'] as const) {
      useUI.setState({ appMode })
      expect([command().title, command().group, command().keys], appMode).toEqual(['Zone title on a tab', 'Style', undefined])
    }
    expect(commandHint(ON_A_TAB)).toBe('A plate under the title of each selected zone; pick again to take it off')
  })

  it('rests with nothing selected and with no zone among what is selected, and says which', () => {
    expect([isEnabled(command()), commandUnavailable(ON_A_TAB)]).toEqual([false, SELECT_FIRST])
    select(['wheel'], ['belt'])
    expect([isEnabled(command()), commandUnavailable(ON_A_TAB)]).toEqual([false, 'Select a zone first'])
    select(['wheel', 'yard'])
    expect(isEnabled(command())).toBe(true)
  })

  it('lays the word on every selected zone and on no other shape, a box and a connector beside them or not: one undo step', () => {
    select(['yard', 'loft', 'wheel'], ['belt'])
    const before = steps()
    expect(ticked()).toBe(false)
    expect(runCommand(ON_A_TAB)).toBe(true)
    expect(said('yard', 'loft', 'wheel', 'sack', 'silo')).toEqual([TAB, TAB, 'no key', 'no key', 'no key'])
    expect(['yard', 'loft'].map((id) => titleOnTab(doc().nodes[id].kind, doc().nodes[id].style))).toEqual([true, true])
    expect([steps(), ticked()]).toEqual([before + 1, true])
    useDoc.getState().undo()
    expect(said('yard', 'loft')).toEqual(['no key', 'no key'])
    expect(ticked()).toBe(false)
  })

  it('picked again while every selected zone has the word, takes it off them all and leaves no key: one undo step', () => {
    select(['yard', 'loft'])
    runCommand(ON_A_TAB)
    const before = steps()
    expect(runCommand(ON_A_TAB)).toBe(true)
    expect(said('yard', 'loft')).toEqual(['no key', 'no key'])
    expect([steps(), ticked()]).toEqual([before + 1, false])
    useDoc.getState().undo()
    expect(said('yard', 'loft')).toEqual([TAB, TAB])
  })

  it('is not ticked while one selected zone lacks the word, and then lays it on the one that lacks it', () => {
    select(['yard'])
    runCommand(ON_A_TAB)
    select(['yard', 'loft'])
    expect(ticked()).toBe(false)
    const yard = doc().nodes.yard
    const before = steps()
    runCommand(ON_A_TAB)
    expect(said('yard', 'loft')).toEqual([TAB, TAB])
    expect(doc().nodes.yard).toBe(yard)
    expect([steps(), ticked()]).toEqual([before + 1, true])
  })

  it('a zone that is not selected does not count for the tick and is not written', () => {
    select(['yard'])
    runCommand(ON_A_TAB)
    expect(ticked()).toBe(true)
    expect(said('loft')).toEqual(['no key'])
    select(['loft'])
    expect(ticked()).toBe(false)
  })

  it('a word of a newer build under the title is no tab: the row is not ticked and lays the tab over it', () => {
    resetApp(millWithNewerWord())
    select(['loft'])
    expect(ticked()).toBe(false)
    runCommand(ON_A_TAB)
    expect(said('loft')).toEqual([TAB])
  })

  it('a zone with cut corners keeps the word and ticks the row all the same', () => {
    select(['silo'])
    runCommand(ON_A_TAB)
    expect([said('silo'), ticked()]).toEqual([[TAB], true])
  })

  it('is answered for an agent by the operation updateShape', () => {
    expect(agentWayOf(ON_A_TAB)).toEqual({ op: 'updateShape' })
  })
})
