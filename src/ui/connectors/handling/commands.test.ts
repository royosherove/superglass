// @vitest-environment jsdom
import { beforeEach, describe, expect, it } from 'vitest'
import { commandUnavailable, splitDefs } from '../../../commands/meta'
import { chordConflicts, commandsForChord, getCommand, isEnabled, registerCommands, runCommand } from '../../../commands/registry'
import { getRoutes } from '../../../geometry/routing'
import type { ArchDocument } from '../../../model/types'
import { agentPlatform } from '../../../samples/factory/agentPlatform'
import { tiny } from '../../../samples/testing'
import { useHandleState } from '../../../scene/handles/handleStore'
import { slideLeg } from '../../../scene/handles/waypointMath'
import { useDoc } from '../../../store/docStore'
import { useUI } from '../../../store/uiStore'
import { connectorHandlingCommands, connectorKeyCommands, throughToast } from './commands'

const doc = (): ArchDocument => useDoc.getState().doc
const toasts = (): string[] => useUI.getState().toasts.map((t) => t.message)
const select = (edgeIds: string[], nodeIds: string[] = []): void => useUI.getState().select({ nodeIds, edgeIds })

beforeEach(() => {
  registerCommands(splitDefs([...connectorKeyCommands(), ...connectorHandlingCommands()]))
  useDoc.getState().setDocument(tiny())
  useUI.setState({ selection: { nodeIds: [], edgeIds: [] }, toasts: [] })
  useHandleState.setState({ inHand: null })
})

/** Slides the one leg of a connector of the tiny example 40 units, as a pull does: two bend points. */
function slide(id: string): void {
  const slid = slideLeg(getRoutes(doc()).get(id)!.points, undefined, 0, { x: 0, z: 40 })!
  useDoc.getState().apply((d) => {
    d.edges[id].waypoints = slid.waypoints
  })
}

describe('"Remove all bend points"', () => {
  it('is a Style command with its chord, its hint and the words a person would look for', () => {
    const cmd = getCommand('edge.clearBends')!
    expect(cmd).toMatchObject({ title: 'Remove all bend points', group: 'Style' })
    expect(cmd.keys).toEqual(['Alt+Shift+B'])
    expect(chordConflicts().filter((clash) => clash.ids.includes('edge.clearBends'))).toEqual([])
    expect(cmd.hidden).not.toBe(true)
    for (const word of ['dots', 'bends', 'waypoints', 'straighten', 'route again']) expect(cmd.keywords).toContain(word)
  })

  it('is greyed with its sentence: no connector, one without bend points, several without', () => {
    expect(isEnabled(getCommand('edge.clearBends')!)).toBe(false)
    expect(commandUnavailable('edge.clearBends')).toBe('Select a connector first')
    select(['e_ab'])
    expect(commandUnavailable('edge.clearBends')).toBe('This connector has no bend points')
    select(['e_ab', 'e_bc'])
    expect(commandUnavailable('edge.clearBends')).toBe('These connectors have no bend points')
    slide('e_bc')
    expect(isEnabled(getCommand('edge.clearBends')!)).toBe(true)
    expect(commandUnavailable('edge.clearBends')).toBeUndefined()
  })

  it('takes every bend point off the selected connectors in one undo step, and leaves their ends as they were', () => {
    useDoc.getState().apply((d) => {
      Object.assign(d.edges.e_ab.source, { side: 'e', offset: 0.5 })
    })
    slide('e_ab')
    slide('e_bc')
    const before = doc()
    const steps = useDoc.getState().past.length
    select(['e_ab', 'e_bc'])
    expect(runCommand('edge.clearBends')).toBe(true)
    expect(doc().edges.e_ab.waypoints).toBeUndefined()
    expect(doc().edges.e_bc.waypoints).toBeUndefined()
    expect(doc().edges.e_ab.source).toEqual({ nodeId: 'n_a', side: 'e', offset: 0.5 })
    const { waypoints: _gone, ...rest } = before.edges.e_ab
    expect(doc().edges.e_ab).toEqual(rest)
    expect(useDoc.getState().past.length).toBe(steps + 1)
    expect(toasts()).toEqual([])
    useDoc.getState().undo()
    expect(doc()).toEqual(before)
  })

  it('says the way out when a connector it changed then runs through a shape and did not before', () => {
    useDoc.getState().setDocument(agentPlatform())
    expect(doc().edges.e_batch_to_mail.waypoints?.length).toBeGreaterThan(0)
    select(['e_batch_to_mail'])
    runCommand('edge.clearBends')
    expect(doc().edges.e_batch_to_mail.waypoints).toBeUndefined()
    // "Tidy the connectors" is not registered in this test: the first sentence alone.
    expect(toasts()).toEqual(['1 connector now runs through a shape.'])
    expect(throughToast(1, true)).toBe('1 connector now runs through a shape. “Tidy the connectors” chooses its sides anew.')
    expect(throughToast(3, true)).toBe('3 connectors now run through a shape. “Tidy the connectors” chooses their sides anew.')
    expect(throughToast(3, false)).toBe('3 connectors now run through a shape.')
  })
})

describe('"Remove the bend point in hand"', () => {
  it('is hidden, on Backspace and Delete, and can run only while a bend point is in hand', () => {
    const cmd = getCommand('edge.bend.remove')!
    expect(cmd).toMatchObject({ title: 'Remove the bend point in hand', group: 'Style', hidden: true, keys: ['Backspace', 'Delete'] })
    expect(commandsForChord('Delete').map((c) => c.id)).toContain('edge.bend.remove')
    expect(isEnabled(cmd)).toBe(false)
    expect(commandUnavailable('edge.bend.remove')).toBe('Click a bend point first')
    slide('e_ab')
    select(['e_ab'])
    useHandleState.setState({ inHand: { edgeId: 'e_ab', index: 1 } })
    expect(isEnabled(cmd)).toBe(true)
  })

  it('removes that bend point and never the connector; the one left nearest is in hand', () => {
    slide('e_ab')
    select(['e_ab'])
    useHandleState.setState({ inHand: { edgeId: 'e_ab', index: 1 } })
    expect(runCommand('edge.bend.remove')).toBe(true)
    expect(doc().edges.e_ab.waypoints).toHaveLength(1)
    expect(useHandleState.getState().inHand).toEqual({ edgeId: 'e_ab', index: 0 })
    expect(runCommand('edge.bend.remove')).toBe(true)
    expect(doc().edges.e_ab).toBeDefined()
    expect(doc().edges.e_ab.waypoints).toBeUndefined()
    expect(useHandleState.getState().inHand).toBeNull()
    expect(isEnabled(getCommand('edge.bend.remove')!)).toBe(false)
  })

  it('Delete, Delete straight after a slide: the first press takes both corners, the second nothing, never the connector', () => {
    slide('e_ab')
    select(['e_ab'])
    // After a slide the first of its two corners is in hand: alone it would leave a hairpin, so both go.
    useHandleState.setState({ inHand: { edgeId: 'e_ab', index: 0 } })
    expect(runCommand('edge.bend.remove')).toBe(true)
    expect(doc().edges.e_ab.waypoints).toBeUndefined()
    expect(toasts()).toEqual(['1 more bend point went with it: the line would have looped.'])
    // The key is still this command's, so the second press of the pair is not "Delete" of the selection.
    const cmd = getCommand('edge.bend.remove')!
    expect(isEnabled(cmd)).toBe(true)
    const before = doc()
    expect(runCommand('edge.bend.remove')).toBe(true)
    expect(doc()).toBe(before)
    expect(doc().edges.e_ab).toBeDefined()
    // Only a third press is the selection's.
    expect(isEnabled(cmd)).toBe(false)
  })
})
