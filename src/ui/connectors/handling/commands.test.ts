// @vitest-environment jsdom
import { afterEach, beforeEach, describe, expect, it } from 'vitest'
import { commandUnavailable, splitDefs } from '../../../commands/meta'
import { chordConflicts, commandsForChord, getCommand, isEnabled, registerCommands, runCommand } from '../../../commands/registry'
import { getRoutes } from '../../../geometry/routing'
import { createDocument, createEdge, createNode } from '../../../model/defaults'
import type { ArchDocument } from '../../../model/types'
import { agentPlatform } from '../../../samples/factory/agentPlatform'
import { tiny } from '../../../samples/testing'
import { ASIDE_SAYS, BENDS, BENT, bentFixture, BESIDE, PILOT, showPhase, TODAY } from '../../../scene/handles/bentTestkit'
import { useHandleState } from '../../../scene/handles/handleStore'
import { slideLeg } from '../../../scene/handles/waypointMath'
import { useDoc } from '../../../store/docStore'
import { useUI } from '../../../store/uiStore'
import { clearBends, connectorHandlingCommands, connectorKeyCommands, throughToast } from './commands'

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

  it('says nothing of a connector between two layers that the router then leads round the shapes of both', () => {
    useDoc.getState().setDocument(agentPlatform())
    expect(doc().edges.e_batch_to_mail.waypoints?.length).toBeGreaterThan(0)
    select(['e_batch_to_mail'])
    runCommand('edge.clearBends')
    expect(doc().edges.e_batch_to_mail.waypoints).toBeUndefined()
    expect(toasts()).toEqual([])
  })

  it('says the way out when a connector it changed then runs through a shape and did not before', () => {
    // A straight connector goes round nothing: a bend point leads this one past the shape between its two ends.
    const led = createDocument('Led past a shape')
    const layer = led.layers[0].id
    led.nodes.a = createNode({ id: 'a', layerId: layer, x: 0, z: 0 })
    led.nodes.b = createNode({ id: 'b', layerId: layer, x: 480, z: 0 })
    led.nodes.between = createNode({ id: 'between', layerId: layer, x: 240, z: 0, kind: 'box', size: { width: 40, depth: 260 } })
    led.edges.ab = createEdge({ id: 'ab', source: 'a', target: 'b', routing: 'straight', waypoints: [{ x: 240, z: -220 }] })
    useDoc.getState().setDocument(led)
    select(['ab'])
    runCommand('edge.clearBends')
    expect(doc().edges.ab.waypoints).toBeUndefined()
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

describe('"Remove all bend points" while the phase shown draws a connector without its bend points', () => {
  const steps = (): number => useDoc.getState().past.length
  const bendsOf = (id: string) => doc().edges[id].waypoints

  /** Opens the drawing with those connectors selected and that phase shown. */
  function open(made: ArchDocument, phase: string | null, edgeIds: string[]): ArchDocument {
    useDoc.getState().setDocument(made)
    select(edgeIds)
    showPhase(phase)
    return doc()
  }

  afterEach(() => showPhase(null))

  it('is greyed for that connector with the sentence that a pull on it says, and takes nothing', () => {
    const before = open(bentFixture(), PILOT, [BENT])
    expect(isEnabled(getCommand('edge.clearBends')!)).toBe(false)
    expect(commandUnavailable('edge.clearBends')).toBe(ASIDE_SAYS)
    runCommand('edge.clearBends')
    clearBends()
    expect(doc()).toBe(before)
    expect(steps()).toBe(0)
    expect(toasts()).toEqual([])
  })

  it('is greyed for several of which none shows a bend point with the sentence of the first that keeps some', () => {
    open(bentFixture(), PILOT, ['e_build_review', BENT, BESIDE])
    expect(isEnabled(getCommand('edge.clearBends')!)).toBe(false)
    expect(commandUnavailable('edge.clearBends')).toBe(ASIDE_SAYS)
  })

  it('takes the bend points that are seen in one undo step, and the connector that is drawn without its own keeps them', () => {
    open(bentFixture([BESIDE]), PILOT, [BENT, BESIDE])
    expect(commandUnavailable('edge.clearBends')).toBeUndefined()
    runCommand('edge.clearBends')
    expect(bendsOf(BESIDE)).toBeUndefined()
    expect(bendsOf(BENT)).toEqual(BENDS)
    expect(steps()).toBe(1)
    useDoc.getState().undo()
    expect(bendsOf(BESIDE)).toEqual(BENDS)
  })

  it('takes them where the phase shown draws them: with no phase shown and with Today shown', () => {
    for (const phase of [null, TODAY]) {
      open(bentFixture(), phase, [BENT])
      expect(commandUnavailable('edge.clearBends'), String(phase)).toBeUndefined()
      runCommand('edge.clearBends')
      expect(bendsOf(BENT), String(phase)).toBeUndefined()
      expect(steps(), String(phase)).toBe(1)
    }
  })
})
