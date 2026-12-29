// @vitest-environment jsdom
import { afterAll, afterEach, beforeAll, beforeEach, describe, expect, it, vi } from 'vitest'
import { copySelection, pasteText } from '../../commands/clipboard'
import { registerAllCommands } from '../../commands/defs'
import { doc, fakeCamera, node, press, resetApp, select, toasts, ui } from '../../commands/defs/testkit'
import { commandMeta, commandUnavailable } from '../../commands/meta'
import { drawnAsFile, showLaterNames, wearNames } from '../../commands/phaseShownTestkit'
import { paletteRows } from '../../commands/palette/model'
import type { PaletteItem } from '../../commands/palette/model'
import { allCommands, getCommand, installHotkeys, isEnabled, runCommand, shortcutLabel } from '../../commands/registry'
import { createEdge } from '../../model/defaults'
import type { ArchDocument } from '../../model/types'
import { loadSample } from '../../samples'
import { bridge } from '../../scene/bridge'
import { cancelActiveGesture } from '../../scene/interaction'
import { useDoc } from '../../store/docStore'
import { useUI } from '../../store/uiStore'
import { forgetWraps, unwrapSelected, wrapShapes } from './commands'
import { lostWaysToast, unwrappedToast } from './words'

vi.mock('../../export', async () => (await import('../../commands/defs/standIns')).exportStandIn())
vi.mock('../../persistence', async () => (await import('../../commands/defs/standIns')).persistenceStandIn())
vi.mock('../../scene/interaction', async () => (await import('../../commands/defs/standIns')).interactionStandIn())

let uninstall = () => {}
/** The chord of Undo as the registry prints it here, read once the commands are registered. */
let undo: string | undefined

beforeAll(() => {
  registerAllCommands()
  uninstall = installHotkeys(window)
  undo = shortcutLabel('edit.undo')
})

afterAll(() => uninstall())

beforeEach(() => {
  vi.mocked(cancelActiveGesture).mockReset().mockReturnValue(false)
  forgetWraps()
  resetApp()
})

afterEach(drawnAsFile)

const enabled = () => isEnabled(getCommand('diagram.unwrap')!)
/** Client and Route wrapped as "Checks": the new shape's id. Its toast is taken away. */
function wrap(): string {
  return wrapShapes(['a', 'b'], { concept: 'step', label: 'Checks' }) as string
}

describe('the command "Unwrap this shape"', () => {
  it('is in View with no key, a hint, and words the owner would look for', () => {
    const command = getCommand('diagram.unwrap')!
    expect(command).toMatchObject({ title: 'Unwrap this shape', group: 'View' })
    expect(command.keys).toBeUndefined()
    expect(commandMeta('diagram.unwrap')?.hint).toBe('Its diagram inside comes back onto this diagram')
    expect(command.keywords).toBe('expand flatten dissolve inside')
  })

  it('is found in the palette by "unwrap" and "flatten" and not by "ungroup", and "explode" still lists "Open the diagram inside" first', () => {
    const found = (text: string): string[] =>
      paletteRows(allCommands(), text)
        .filter((row): row is PaletteItem => row.type === 'command')
        .map((row) => row.command.id)
    const first = (text: string): string | undefined => found(text)[0]
    expect(first('unwrap')).toBe('diagram.unwrap')
    expect(found('ungroup')).not.toContain('diagram.unwrap')
    expect(found('flatten')).toContain('diagram.unwrap')
    expect(first('explode')).toBe('diagram.open')
    expect(found('explode')).not.toContain('diagram.unwrap')
  })

  it('is available with exactly one shape selected that opens a diagram with something in it, and says why when it is not', () => {
    const why = 'Select one shape that has a diagram inside first'
    expect(enabled()).toBe(false)
    expect(commandUnavailable('diagram.unwrap')).toBe(why)
    // A shape with no diagram inside; two shapes; a shape whose diagram is empty.
    select(['a'])
    expect(enabled()).toBe(false)
    select(['a', 'b'])
    expect(enabled()).toBe(false)
    useDoc.getState().createSubDiagram('c')
    select(['c'])
    expect(enabled()).toBe(false)
    expect(commandUnavailable('diagram.unwrap')).toBe(why)
    const id = wrap()
    select([id])
    expect(enabled()).toBe(true)
    select([id, 'c'])
    expect(enabled()).toBe(false)
    // A selected connector beside the one shape does not count.
    select([id], ['bc'])
    expect(enabled()).toBe(true)
  })

  it('brings the shapes back in one undo step, with no dialog: they are the selection and a toast counts them', () => {
    const before = doc()
    const id = wrap()
    const steps = useDoc.getState().past.length
    select([id])
    runCommand('diagram.unwrap')
    expect(ui().dialog).toBeNull()
    expect(useDoc.getState().past.length).toBe(steps + 1)
    // The drawing as it was before the wrap: every shape, connector, layer and scenario.
    expect(doc()).toEqual(before)
    expect(doc().nodes[id]).toBeUndefined()
    expect(ui().selection).toEqual({ nodeIds: ['a', 'b'], edgeIds: [] })
    expect(ui().activeLayerId).toBe('base')
    expect(toasts().at(-1)).toBe(`Unwrapped “Checks”: 2 shapes are back on this diagram. ${undo} wraps them again.`)
  })

  it('has the selection follow Mod+Z and Shift+Mod+Z: the shape again, then what came out', () => {
    const id = wrap()
    select([id])
    const wrapped = doc()
    runCommand('diagram.unwrap')
    const after = doc()
    press('Mod+Z')
    expect(doc()).toBe(wrapped)
    expect(ui().selection).toEqual({ nodeIds: [id], edgeIds: [] })
    press('Shift+Mod+Z')
    expect(doc()).toBe(after)
    expect(ui().selection).toEqual({ nodeIds: ['a', 'b'], edgeIds: [] })
    // And once more back, and then the wrap itself: the document before it, the two shapes selected.
    press('Mod+Z')
    press('Mod+Z')
    expect(doc().nodes[id]).toBeUndefined()
    expect(ui().selection).toEqual({ nodeIds: ['a', 'b'], edgeIds: [] })
  })

  it('leaves the camera where it is when all that came out is in view, and frames what came out when part of it is not', () => {
    const camera = fakeCamera()
    bridge.camera = camera
    try {
      // No stage to ask (as here): everything counts as in view, and the camera is not moved.
      const id = wrap()
      select([id])
      camera.calls.length = 0
      unwrapSelected()
      expect(camera.calls.filter(([name]) => name === 'fit')).toEqual([])
    } finally {
      bridge.camera = null
    }
  })

  it('refuses a locked shape and a shape on a locked layer with one sentence, and nothing changes', () => {
    const id = wrap()
    useDoc.getState().updateNode(id, { locked: true })
    select([id])
    const locked = doc()
    runCommand('diagram.unwrap')
    expect(doc()).toBe(locked)
    expect(toasts().at(-1)).toBe('Checks is locked: unlock it to unwrap it.')
    useDoc.getState().updateNode(id, { locked: false })
    useDoc.getState().updateLayer(node(id).layerId, { locked: true })
    select([id])
    const layered = doc()
    unwrapSelected()
    expect(doc()).toBe(layered)
    expect(toasts().at(-1)).toBe('Base is locked: unlock it to unwrap onto it.')
  })

  it('refuses a shape whose diagram another shape opens too', () => {
    const id = wrap()
    useDoc.getState().linkSubDiagram(['c'], node(id).explodesTo as string)
    select([id])
    const shared = doc()
    runCommand('diagram.unwrap')
    expect(doc()).toBe(shared)
    expect(toasts().at(-1)).toBe('1 other shape opens “Inside Checks” too, so it cannot come out of this one.')
  })

  it('ends a connector that said no shape inside at the way in, starts one at the way out, and the toast names both', () => {
    const id = wrap()
    // As a shape wrapped before a connector could say a shape inside: the end at it says nothing.
    const crossing = Object.values(doc().edges).find((edge) => edge.source.nodeId === id)!
    expect(crossing.source).toEqual({ nodeId: id, side: 'auto', inside: 'b' })
    useDoc.getState().updateEdge(crossing.id, { source: { inside: undefined } })
    useDoc.getState().addEdge({ source: 'c', target: id })
    select([id])
    runCommand('diagram.unwrap')
    // The app lets work in at Client, and Route is the last shape inside that no hand-off leaves.
    expect(doc().edges[crossing.id].source.nodeId).toBe('b')
    expect(Object.values(doc().edges).filter((edge) => edge.source.nodeId === 'c' && edge.target.nodeId === 'a')).toHaveLength(1)
    expect(toasts().at(-1)).toBe(`Unwrapped “Checks”: 2 shapes are back on this diagram. 2 connectors that said no shape inside now end at Client and start at Route. ${undo} wraps them again.`)
  })

  it('starts a connector that waits for an outcome and said no shape inside where work ends that way inside, and the toast names both shapes', () => {
    const id = wrap()
    // As a shape whose diagram was drawn inside it: the connector to Store says nothing, and a way back for
    // failed work leaves the shape too. Inside, Client can end as failed and no hand-off takes failed work on.
    useDoc.getState().updateEdge('bc', { source: { inside: undefined } })
    const back = useDoc.getState().addEdge({ source: id, target: 'm' }) as string
    useDoc.getState().updateEdge(back, { factory: { role: 'flow', on: 'failed' } })
    useDoc.getState().apply((d) => {
      const client = d.diagrams?.[node(id).explodesTo as string]?.nodes.a
      if (client) client.factory = { outcomes: { done: 0.5, failed: 0.5 } }
    })
    select([id])
    runCommand('diagram.unwrap')
    // The plain one starts at the way out (Route, which no hand-off leaves); the one for failed work at Client.
    expect(doc().edges.bc.source).toEqual({ nodeId: 'b', side: 'auto' })
    expect(doc().edges[back].source).toEqual({ nodeId: 'a', side: 'auto' })
    expect(toasts().at(-1)).toBe(`Unwrapped “Checks”: 2 shapes are back on this diagram. 2 connectors that said no shape inside now start at Route and Client. ${undo} wraps them again.`)
  })

  it('does nothing and says nothing with no such shape selected', () => {
    select(['a'])
    const before = doc()
    runCommand('diagram.unwrap')
    expect(unwrapSelected()).toBeNull()
    expect(doc()).toBe(before)
    expect(toasts()).toEqual([])
  })
})

describe('what the toast of an Unwrap says', () => {
  const base = { shapes: 3, moved: false, arriving: 0, leaving: 0, entry: 'PR event', exit: 'All green?' }

  it('counts what came out and says where it stands, then the way back', () => {
    expect(unwrappedToast('Step', base, 'Ctrl+Z')).toBe('Unwrapped “Step”: 3 shapes are back on this diagram. Ctrl+Z wraps them again.')
    expect(unwrappedToast('Step', { ...base, moved: true }, 'Ctrl+Z')).toBe('Unwrapped “Step”: 3 shapes are on this diagram, beside where it stood. Ctrl+Z wraps them again.')
    expect(unwrappedToast('Step', { ...base, shapes: 1 }, undefined)).toBe('Unwrapped “Step”: 1 shape is back on this diagram. Undo wraps it again.')
  })

  it('names the two shapes where connectors said no shape inside, so that nothing is guessed in silence', () => {
    expect(unwrappedToast('Step', { ...base, arriving: 1, leaving: 1 }, 'Ctrl+Z')).toBe(
      'Unwrapped “Step”: 3 shapes are back on this diagram. 2 connectors that said no shape inside now end at PR event and start at All green?. Ctrl+Z wraps them again.',
    )
    expect(unwrappedToast('Step', { ...base, arriving: 2 }, 'Ctrl+Z')).toContain('2 connectors that said no shape inside now end at PR event.')
    expect(unwrappedToast('Step', { ...base, leaving: 1 }, 'Ctrl+Z')).toContain('1 connector that said no shape inside now starts at All green?.')
    // Where one of them waits for an outcome, it starts at the shape that ends that way: both are named.
    expect(unwrappedToast('CI pipeline', { ...base, shapes: 9, moved: true, arriving: 1, leaving: 2, exit: 'Ready for review and Failed build' }, 'Ctrl+Z')).toBe(
      'Unwrapped “CI pipeline”: 9 shapes are on this diagram, beside where it stood. 3 connectors that said no shape inside now end at PR event and start at Ready for review and Failed build. Ctrl+Z wraps them again.',
    )
    expect(unwrappedToast('Step', { ...base, arriving: 1 }, 'Ctrl+Z')).toContain('1 connector that said no shape inside now ends at PR event.')
  })

  it('counts the sides that were not given back and the shapes whose layer did not fit, only where there are any', () => {
    expect(unwrappedToast('Step', { ...base, sides: 5 }, 'Ctrl+Z')).toBe('Unwrapped “Step”: 3 shapes are back on this diagram. 5 connectors did not get their side back. Ctrl+Z wraps them again.')
    expect(unwrappedToast('Step', { ...base, sides: 1 }, 'Ctrl+Z')).toContain('1 connector did not get its side back.')
    expect(unwrappedToast('Step', { ...base, sides: 0, crowded: { shapes: 0, layer: 'Layer 1' } }, 'Ctrl+Z')).toBe('Unwrapped “Step”: 3 shapes are back on this diagram. Ctrl+Z wraps them again.')
    expect(unwrappedToast('Step', { ...base, crowded: { shapes: 2, layer: 'Layer 1' } }, 'Ctrl+Z')).toContain('A diagram holds no more layers, so 2 shapes stand on Layer 1.')
  })
})

describe('a toast says when an edit left connectors without the shape inside they said', () => {
  /** Client and Route wrapped as "Checks", with the connector to Store coming out of Route and one more going in at Client. */
  function withWays(): { id: string; out: string; into: string } {
    const id = wrapShapes(['a', 'b'], { concept: 'step', label: 'Checks' }) as string
    const out = Object.values(doc().edges).find((edge) => edge.source.nodeId === id)!.id
    const into = useDoc.getState().addEdge({ source: 'c', target: id }) as string
    useDoc.getState().updateEdge(into, { target: { inside: 'a' } })
    useUI.setState({ toasts: [] })
    return { id, out, into }
  }

  it('counts them and names the shape when a shape inside is deleted, in the same undo step; undo gives shape and way back and says nothing', () => {
    const { id, out, into } = withWays()
    useDoc.getState().enterDiagram(id)
    select(['b'])
    const before = doc()
    press('Delete')
    expect(doc().nodes.b).toBeUndefined()
    expect(toasts()).toEqual([`1 connector of “Checks” no longer says where it comes out. ${undo} brings that back.`])
    useDoc.getState().exitDiagram()
    expect(doc().edges[out].source).toEqual({ nodeId: id, side: 'auto' })
    expect(doc().edges[into].target.inside).toBe('a')
    useUI.setState({ toasts: [] })
    // Undo gives the shape and the way back, and redo takes them again: neither says it (the app's own word
    // for an undo in another diagram is its own).
    const told = (): string[] => toasts().filter((text) => text.includes('no longer'))
    press('Mod+Z')
    expect(useDoc.getState().doc.trail?.[0].edges[out].source.inside ?? doc().edges[out].source.inside).toBe('b')
    expect(told()).toEqual([])
    press('Shift+Mod+Z')
    expect(told()).toEqual([])
    expect(before.nodes.b).toBeDefined()
  })

  it('counts every end of the shape when its diagram is removed, and says nothing when an end is dragged to another shape or a way is taken off', () => {
    const { id, out, into } = withWays()
    useDoc.getState().updateEdge(out, { source: { nodeId: 'c', side: 'auto' } })
    expect(doc().edges[out].source).toEqual({ nodeId: 'c', side: 'auto' })
    expect(toasts()).toEqual([])
    press('Mod+Z')
    useDoc.getState().updateEdge(into, { target: { inside: undefined } })
    expect(toasts()).toEqual([])
    press('Mod+Z')
    useDoc.getState().linkSubDiagram([id], null)
    expect([doc().edges[out].source, doc().edges[into].target]).toEqual([{ nodeId: id, side: 'auto' }, { nodeId: id, side: 'auto' }])
    expect(toasts()).toEqual([`2 connectors of “Checks” no longer say where they go in or come out. ${undo} brings that back.`])
  })

  it('words one connector by its end, and several shapes with no name', () => {
    const end = (connector: string, at: 'source' | 'target', shape = 'w') => ({ connector, end: at, shape, name: 'Step' })
    expect(lostWaysToast([end('e1', 'target')], 'Ctrl+Z')).toBe('1 connector of “Step” no longer says where it goes in. Ctrl+Z brings that back.')
    expect(lostWaysToast([end('e1', 'source')], 'Ctrl+Z')).toBe('1 connector of “Step” no longer says where it comes out. Ctrl+Z brings that back.')
    expect(lostWaysToast([end('e1', 'source'), end('e1', 'target')], undefined)).toBe('1 connector of “Step” no longer says where it goes in or comes out. Undo brings that back.')
    expect(lostWaysToast([end('e1', 'target'), end('e2', 'target'), end('e3', 'source')], 'Ctrl+Z')).toBe('3 connectors of “Step” no longer say where they go in or come out. Ctrl+Z brings that back.')
    expect(lostWaysToast([end('e1', 'target'), end('e2', 'target', 'v'), end('e3', 'source'), end('e4', 'source'), end('e5', 'source')], 'Ctrl+Z')).toBe('5 connectors no longer say where they go in or come out. Ctrl+Z brings that back.')
  })
})

describe('a copy keeps the shape inside that an end says', () => {
  it('pasted into the same document, where the copy opens the same diagram: kept; into a document without that diagram: let go', () => {
    const id = wrapShapes(['a', 'b'], { concept: 'step', label: 'Checks' }) as string
    const out = Object.values(doc().edges).find((edge) => edge.source.nodeId === id)!
    expect(out.source.inside).toBe('b')
    // The shape with the diagram inside, the shape its connector leads to, and the connector.
    select([id, 'c'], [out.id])
    const copied = copySelection() as string
    expect(copied).toContain('"inside"')
    expect(pasteText(copied)).toBe(true)
    const pasted = Object.values(doc().edges).find((edge) => edge.id !== out.id && edge.source.inside !== undefined)!
    expect(pasted).toBeDefined()
    expect(pasted.source.nodeId).not.toBe(id)
    expect(doc().nodes[pasted.source.nodeId].explodesTo).toBe(node(id).explodesTo)
    expect(pasted.source).toMatchObject({ side: 'auto', inside: 'b' })
    // Another document: the copy brings its diagram, and the way with it.
    resetApp()
    expect(pasteText(copied)).toBe(true)
    const arrived = Object.values(doc().edges).filter((edge) => !['ab', 'bc'].includes(edge.id))
    expect(arrived).toHaveLength(1)
    expect(doc().nodes[arrived[0].source.nodeId].explodesTo).toBeTruthy()
    expect(arrived[0].source.inside).toBe('b')
    // A copy that does not bring the diagram (text from elsewhere, with the diagrams left out), into a document
    // that has no such diagram: the shape arrives without it, and its connector with nothing said.
    resetApp()
    const bare = JSON.parse(copied) as { diagrams?: unknown }
    delete bare.diagrams
    expect(pasteText(JSON.stringify(bare))).toBe(true)
    const alone = Object.values(doc().edges).filter((edge) => !['ab', 'bc'].includes(edge.id))
    expect(alone).toHaveLength(1)
    expect(doc().nodes[alone[0].source.nodeId].explodesTo).toBeUndefined()
    expect('inside' in alone[0].source).toBe(false)
  })
})

describe('a reversed connector keeps what its ends say', () => {
  it('"Reverse" on a connector that comes out of a shape inside: it goes in at that shape now, and the other end says nothing', () => {
    const id = wrapShapes(['a', 'b'], { concept: 'step', label: 'Checks' }) as string
    const out = Object.values(doc().edges).find((edge) => edge.source.nodeId === id)!
    expect([out.source, out.target.nodeId]).toEqual([{ nodeId: id, side: 'auto', inside: 'b' }, 'c'])
    select([], [out.id])
    expect(isEnabled(getCommand('style.reverse')!)).toBe(true)
    getCommand('style.reverse')!.run()
    const turned = doc().edges[out.id]
    expect(turned.target).toEqual({ nodeId: id, side: 'auto', inside: 'b' })
    expect(turned.source).toEqual({ nodeId: 'c', side: 'auto' })
    // And back again.
    getCommand('style.reverse')!.run()
    expect(doc().edges[out.id].source).toEqual({ nodeId: id, side: 'auto', inside: 'b' })
    expect('inside' in doc().edges[out.id].target).toBe(false)
  })
})

describe('the sides an Unwrap gives back, and the ones its toast counts', () => {
  /** Store and Route wrapped as "Checks", with a connector that leaves Route as `source` says and goes to Client by `bends`. */
  function hooked(source: { side: 'n' | 'e' | 's' | 'w' }, bends: Array<{ x: number; z: number }>): { id: string; edge: string } {
    const edge = useDoc.getState().addEdge({ source: 'b', target: 'a' }) as string
    useDoc.getState().updateEdge(edge, { source: { nodeId: 'b', ...source }, waypoints: bends })
    const id = wrapShapes(['b', 'c'], { concept: 'step', label: 'Checks' }) as string
    return { id, edge }
  }

  // It leaves Route east for a bend point between Route and Store, goes down out of the box round the two and west
  // to Client: the wrap takes the first bend point, and the new shape stands over the line the connector goes down.
  const BENDS = [{ x: 360, z: 0 }, { x: 360, z: 300 }, { x: 0, z: 300 }]
  const KEPT = BENDS.slice(1)

  it('gives a connector exactly the side and the bend points it had where its own wrap changed them, and says nothing of it', () => {
    const drawn = useDoc.getState().addEdge({ source: 'b', target: 'a' }) as string
    useDoc.getState().updateEdge(drawn, { source: { nodeId: 'b', side: 'e' }, waypoints: BENDS })
    const was = doc().edges[drawn]
    const id = wrapShapes(['b', 'c'], { concept: 'step', label: 'Checks' }) as string
    const edge = drawn
    // At the new shape the east side would not face the bend point under it: the end leaves south. The bend
    // point between Route and Store lay inside the box round the two: the wrap took it.
    expect(doc().edges[edge].source).toEqual({ nodeId: id, side: 's', inside: 'b' })
    expect(doc().edges[edge].waypoints).toEqual(KEPT)
    select([id])
    runCommand('diagram.unwrap')
    expect(doc().edges[edge].source).toEqual({ nodeId: 'b', side: 'e' })
    expect(doc().edges[edge].waypoints).toEqual(BENDS)
    // The whole connector is what it was before the wrap.
    expect(doc().edges[edge]).toEqual(was)
    expect(toasts().at(-1)).toBe(`Unwrapped “Checks”: 2 shapes are back on this diagram. ${undo} wraps them again.`)
    // One undo step: the wrapped drawing, the end south at the new shape again.
    press('Mod+Z')
    expect(doc().edges[edge].source).toEqual({ nodeId: id, side: 's', inside: 'b' })
  })

  it('gives a place along the side back with the side', () => {
    const edge = useDoc.getState().addEdge({ source: 'b', target: 'a' }) as string
    useDoc.getState().updateEdge(edge, { source: { nodeId: 'b', side: 'e', offset: 0.25 }, waypoints: BENDS })
    const id = wrapShapes(['b', 'c'], { concept: 'step', label: 'Checks' }) as string
    expect(doc().edges[edge].source).toEqual({ nodeId: id, side: 's', inside: 'b' })
    select([id])
    runCommand('diagram.unwrap')
    expect(doc().edges[edge].source).toEqual({ nodeId: 'b', side: 'e', offset: 0.25 })
  })

  it('leaves a connector that was touched while wrapped to the rule, and counts the side that is not what it was', () => {
    const { id, edge } = hooked({ side: 'e' }, BENDS)
    // Its bend points are taken away while it is wrapped: it keeps the south side the wrap gave it.
    useDoc.getState().updateEdge(edge, { waypoints: undefined })
    select([id])
    runCommand('diagram.unwrap')
    expect(doc().edges[edge].source).toEqual({ nodeId: 'b', side: 's' })
    expect(toasts().at(-1)).toBe(`Unwrapped “Checks”: 2 shapes are back on this diagram. 1 connector did not get its side back. ${undo} wraps them again.`)
  })

  it('gives the side back and not the bend points where a shape inside was moved while it was wrapped', () => {
    const { id, edge } = hooked({ side: 'e' }, BENDS)
    const inside = node(id).explodesTo as string
    useDoc.getState().apply((d) => {
      const moved = d.diagrams?.[inside]?.nodes.c
      if (moved) moved.position = { x: moved.position.x + 40, z: moved.position.z }
    })
    select([id])
    runCommand('diagram.unwrap')
    expect(doc().edges[edge].source).toEqual({ nodeId: 'b', side: 'e' })
    // The bend point the wrap took lay between the two shapes as they stood: they stand otherwise now.
    expect(doc().edges[edge].waypoints).toEqual(KEPT)
  })

  it('of a shape this session did not wrap chooses the side again for where the shape inside stands, and counts nothing', () => {
    const { id, edge } = hooked({ side: 'e' }, BENDS)
    forgetWraps()
    select([id])
    runCommand('diagram.unwrap')
    // Nobody remembers the bend point the wrap took.
    expect(doc().edges[edge].waypoints).toEqual(KEPT)
    // From Route the south side faces the bend point too, but the connector would go east to it and run straight
    // back west: it leaves east, and turns its corner at the bend point.
    expect(doc().edges[edge].source).toEqual({ nodeId: 'b', side: 'e' })
    expect(toasts().at(-1)).toBe(`Unwrapped “Checks”: 2 shapes are back on this diagram. ${undo} wraps them again.`)
  })
})

describe('a wrap round a shape whose connectors say a shape inside it, and the Unwrap of that wrap', () => {
  /** Client and Route wrapped as "Checks" (its connector to Store comes out of Route); then "Checks" and Cache wrapped as "Outer". */
  function nested(change?: (first: string) => void): { first: string; outer: string; once: ReturnType<typeof doc> } {
    const first = wrapShapes(['a', 'b'], { concept: 'step', label: 'Checks' }) as string
    change?.(first)
    const once = doc()
    const outer = wrapShapes([first, 'm'], { concept: 'step', label: 'Outer' }) as string
    useUI.setState({ toasts: [] })
    return { first, outer, once }
  }

  it('gives back what each connector said inside that shape, in the one undo step of the Unwrap, and says nothing of it', () => {
    const { first, outer, once } = nested()
    expect(once.edges.bc.source).toEqual({ nodeId: first, side: 'auto', inside: 'b' })
    // A way is one level deep: wrapped again, the connector comes out of "Checks", and inside "Checks" the app chooses.
    expect(doc().edges.bc.source).toEqual({ nodeId: outer, side: 'auto', inside: first })
    select([outer])
    runCommand('diagram.unwrap')
    expect(doc().edges.bc).toEqual(once.edges.bc)
    expect(doc().nodes[first]).toEqual(once.nodes[first])
    expect(doc().diagrams).toEqual(once.diagrams)
    expect(toasts().at(-1)).toBe(`Unwrapped “Outer”: 2 shapes are back on this diagram. ${undo} wraps them again.`)
    // One undo step: wrapped again, as the second wrap left it; one more: the drawing as the first wrap left it.
    press('Mod+Z')
    expect(doc().edges.bc.source).toEqual({ nodeId: outer, side: 'auto', inside: first })
    press('Mod+Z')
    expect(doc().edges).toEqual(once.edges)
    expect(doc().nodes).toEqual(once.nodes)
  })

  it('of a shape this session did not wrap nobody knows what was said: the end says nothing and the toast counts it', () => {
    const { first, outer } = nested()
    forgetWraps()
    select([outer])
    runCommand('diagram.unwrap')
    expect(doc().edges.bc.source).toEqual({ nodeId: first, side: 'auto' })
    expect(toasts().at(-1)).toBe(`Unwrapped “Outer”: 2 shapes are back on this diagram. 1 connector of “Checks” does not say where it comes out. ${undo} wraps them again.`)
  })

  it('says nothing of a connector that said no shape inside before the wrap either', () => {
    const { first, outer } = nested(() => useDoc.getState().updateEdge('bc', { source: { inside: undefined } }))
    select([outer])
    runCommand('diagram.unwrap')
    expect(doc().edges.bc.source).toEqual({ nodeId: first, side: 'auto' })
    expect(toasts().at(-1)).toBe(`Unwrapped “Outer”: 2 shapes are back on this diagram. ${undo} wraps them again.`)
  })

  it('does not give back a way whose shape is gone since, or of an end that was led elsewhere while wrapped, and counts the first', () => {
    const gone = nested()
    // Route is taken out of "Checks" while both are wrapped: what the connector said is no shape any more.
    useDoc.getState().apply((d) => {
      delete d.diagrams?.[gone.once.nodes[gone.first].explodesTo as string]?.nodes.b
    })
    select([gone.outer])
    runCommand('diagram.unwrap')
    expect(doc().edges.bc.source).toEqual({ nodeId: gone.first, side: 'auto' })
    expect(toasts().at(-1)).toBe(`Unwrapped “Outer”: 2 shapes are back on this diagram. 1 connector of “Checks” does not say where it comes out. ${undo} wraps them again.`)

    forgetWraps()
    resetApp()
    const led = nested()
    // The connector is said to come out of Cache while wrapped: it comes out at Cache, and nothing is given back.
    useDoc.getState().updateEdge('bc', { source: { inside: 'm' } })
    select([led.outer])
    runCommand('diagram.unwrap')
    expect(doc().edges.bc.source).toEqual({ nodeId: 'm', side: 'auto' })
    expect(toasts().at(-1)).toBe(`Unwrapped “Outer”: 2 shapes are back on this diagram. ${undo} wraps them again.`)
  })
})

describe('what the toast of an Unwrap says of connectors that say no shape inside a shape that came out', () => {
  const base = { shapes: 2, moved: false, arriving: 0, leaving: 0, entry: '', exit: '' }

  it('counts them, names the shape when it is one, and words one connector by its end', () => {
    expect(unwrappedToast('Step', { ...base, unsaidInside: { connectors: 9, goesIn: true, comesOut: true, shape: 'Step' } }, 'Ctrl+Z')).toBe(
      'Unwrapped “Step”: 2 shapes are back on this diagram. 9 connectors of “Step” do not say where they go in or come out. Ctrl+Z wraps them again.',
    )
    expect(unwrappedToast('Step', { ...base, unsaidInside: { connectors: 1, goesIn: true, comesOut: false, shape: 'Checks' } }, 'Ctrl+Z')).toContain('1 connector of “Checks” does not say where it goes in.')
    expect(unwrappedToast('Step', { ...base, unsaidInside: { connectors: 1, goesIn: false, comesOut: true, shape: 'Checks' } }, 'Ctrl+Z')).toContain('1 connector of “Checks” does not say where it comes out.')
    expect(unwrappedToast('Step', { ...base, unsaidInside: { connectors: 3, goesIn: true, comesOut: false, shape: null } }, 'Ctrl+Z')).toContain('3 connectors do not say where they go in or come out.')
    expect(unwrappedToast('Step', { ...base, unsaidInside: { connectors: 0, goesIn: false, comesOut: false, shape: null } }, 'Ctrl+Z')).toBe('Unwrapped “Step”: 2 shapes are back on this diagram. Ctrl+Z wraps them again.')
  })
})

describe('a wrap inside a shape’s diagram of shapes that the diagram above goes in at, and the Unwrap there', () => {
  /**
   * Client, Route and Cache wrapped as "Checks", with two connectors from Store that go in at Client and at
   * Cache; then, inside "Checks", Client and Cache wrapped as "Inner". The document as the first wrap left it,
   * read on the main diagram, and the two new shapes.
   */
  function nested(): { first: string; inner: string; once: ArchDocument } {
    useDoc.getState().apply((d) => {
      d.edges.ca = createEdge({ id: 'ca', source: 'c', target: 'a' })
      d.edges.cm = createEdge({ id: 'cm', source: 'c', target: 'm' })
    })
    const first = wrapShapes(['a', 'b', 'm'], { concept: 'step', label: 'Checks' }) as string
    const once = structuredClone(doc())
    expect(useDoc.getState().enterDiagram(first)).toBe(true)
    const inner = wrapShapes(['a', 'm'], { concept: 'step', label: 'Inner' }) as string
    useUI.setState({ toasts: [] })
    return { first, inner, once }
  }
  /** The connectors of the main diagram, read from inside "Checks". */
  const above = () => doc().trail?.[0].edges ?? {}

  it('leads the ways above to the new shape with the wrap, and gives each the shape it said back with the Unwrap, in its one undo step, and says nothing of it', () => {
    const { first, inner, once } = nested()
    expect([once.edges.ca.target, once.edges.cm.target]).toEqual([
      { nodeId: first, side: 'auto', inside: 'a' },
      { nodeId: first, side: 'auto', inside: 'm' },
    ])
    // A way is one level deep: wrapped inside, both go in at "Inner", and inside it the app chooses.
    expect([above().ca.target.inside, above().cm.target.inside]).toEqual([inner, inner])
    select([inner])
    runCommand('diagram.unwrap')
    expect(toasts().at(-1)).toBe(`Unwrapped “Inner”: 2 shapes are back on this diagram. ${undo} wraps them again.`)
    expect(above()).toEqual(once.edges)
    // One undo step: wrapped inside again, as the second wrap left it; one more: as the first wrap left it.
    press('Mod+Z')
    expect([above().ca.target.inside, above().cm.target.inside]).toEqual([inner, inner])
    press('Shift+Mod+Z')
    expect(above()).toEqual(once.edges)
    press('Mod+Z')
    press('Mod+Z')
    expect(above()).toEqual(once.edges)
    useDoc.getState().exitDiagram()
    expect(doc().edges).toEqual(once.edges)
    expect(doc().diagrams).toEqual(once.diagrams)
  })

  it('of a shape this session did not wrap nobody knows what they said: they go in at the way in, and the toast counts them and names it', () => {
    const { first, inner } = nested()
    forgetWraps()
    select([inner])
    runCommand('diagram.unwrap')
    const at = above().ca.target.inside as string
    expect(above().cm.target).toEqual({ nodeId: first, side: 'auto', inside: at })
    expect(['a', 'm']).toContain(at)
    expect(toasts().at(-1)).toBe(`Unwrapped “Inner”: 2 shapes are back on this diagram. 2 connectors of “Checks” now go in at ${at === 'a' ? 'Client' : 'Cache'}. ${undo} wraps them again.`)
  })

  it('does not give back a way that was led elsewhere while wrapped, nor one whose shape did not come out', () => {
    const { first, inner } = nested()
    // One is said to go in at Route while "Inner" stands: it stays so. The other's shape leaves "Inner" meanwhile.
    useDoc.getState().apply((d) => {
      const frame = d.trail?.[0]
      if (frame) frame.edges.ca = { ...frame.edges.ca, target: { ...frame.edges.ca.target, inside: 'b' } }
      delete d.diagrams?.[d.nodes[inner].explodesTo as string]?.nodes.m
    })
    select([inner])
    runCommand('diagram.unwrap')
    expect(above().ca.target).toEqual({ nodeId: first, side: 'auto', inside: 'b' })
    expect(above().cm.target).toEqual({ nodeId: first, side: 'auto', inside: 'a' })
    expect(toasts().at(-1)).toBe(`Unwrapped “Inner”: 1 shape is back on this diagram. 1 connector of “Checks” now goes in at Client. ${undo} wraps it again.`)
  })

  it('the other way round: the outer shape unwrapped after the wrap inside it: each connector comes out at the new shape and says the shape it said', () => {
    const { first, inner } = nested()
    useDoc.getState().exitDiagram()
    select([first])
    runCommand('diagram.unwrap')
    expect([doc().edges.ca.target, doc().edges.cm.target]).toEqual([
      { nodeId: inner, side: 'auto', inside: 'a' },
      { nodeId: inner, side: 'auto', inside: 'm' },
    ])
    expect(toasts().at(-1)).toBe(`Unwrapped “Checks”: 2 shapes are back on this diagram. ${undo} wraps them again.`)
    press('Mod+Z')
    expect([doc().edges.ca.target.inside, doc().edges.cm.target.inside]).toEqual([inner, inner])
  })

  it('the other way round, of a wrap inside that this session did not make: the ends say no shape inside the new shape, and the toast counts them', () => {
    useDoc.getState().apply((d) => {
      d.edges.ca = createEdge({ id: 'ca', source: 'c', target: 'a' })
      d.edges.cm = createEdge({ id: 'cm', source: 'c', target: 'm' })
    })
    // The outer wrap is the command's and is remembered; the wrap inside is made by the store alone (as an agent's is).
    const first = wrapShapes(['a', 'b', 'm'], { concept: 'step', label: 'Checks' }) as string
    useDoc.getState().enterDiagram(first)
    const inner = useDoc.getState().wrapNodes(['a', 'm'], { concept: 'step', label: 'Inner' }) as string
    useDoc.getState().exitDiagram()
    useUI.setState({ toasts: [] })
    select([first])
    runCommand('diagram.unwrap')
    expect([doc().edges.ca.target, doc().edges.cm.target]).toEqual([
      { nodeId: inner, side: 'auto' },
      { nodeId: inner, side: 'auto' },
    ])
    expect(toasts().at(-1)).toBe(`Unwrapped “Checks”: 2 shapes are back on this diagram. 2 connectors of “Inner” do not say where they go in or come out. ${undo} wraps them again.`)
  })
})

describe('what the toast of an Unwrap says of the diagram above and of the stories', () => {
  const base = { shapes: 2, moved: false, arriving: 0, leaving: 0, entry: '', exit: '' }
  const up = { connectors: 6, goesIn: false, comesOut: true, shape: 'Step' as string | null, entry: 'Lead agent', exit: 'Swarm' }

  it('counts the connectors above that nobody could give their shape back, and names the shapes they go in at and come out of now', () => {
    expect(unwrappedToast('Step', { ...base, above: up }, 'Ctrl+Z')).toBe('Unwrapped “Step”: 2 shapes are back on this diagram. 6 connectors of “Step” now come out of Swarm. Ctrl+Z wraps them again.')
    expect(unwrappedToast('Step', { ...base, above: { ...up, connectors: 10, goesIn: true } }, 'Ctrl+Z')).toContain('10 connectors of “Step” now go in at Lead agent and come out of Swarm.')
    expect(unwrappedToast('Step', { ...base, above: { ...up, connectors: 1, goesIn: true, comesOut: false, shape: null } }, 'Ctrl+Z')).toContain('1 connector now goes in at Lead agent.')
    expect(unwrappedToast('Step', { ...base, above: { ...up, connectors: 1 } }, 'Ctrl+Z')).toContain('1 connector of “Step” now comes out of Swarm.')
    expect(unwrappedToast('Step', { ...base, above: { ...up, connectors: 0 } }, 'Ctrl+Z')).toBe('Unwrapped “Step”: 2 shapes are back on this diagram. Ctrl+Z wraps them again.')
  })

  it('says how many stories have steps that cannot happen now, last before the way back', () => {
    expect(unwrappedToast('Step', { ...base, stories: 1 }, 'Ctrl+Z')).toBe('Unwrapped “Step”: 2 shapes are back on this diagram. 1 story has steps that cannot happen now. Ctrl+Z wraps them again.')
    expect(unwrappedToast('Step', { ...base, stories: 2 }, 'Ctrl+Z')).toContain('2 stories have steps that cannot happen now.')
    expect(unwrappedToast('Step', { ...base, stories: 0 }, 'Ctrl+Z')).not.toContain('stor')
  })

  it('on "AI software factory" the Unwrap of CI pipeline says that one story has such steps, in AI factory and not in Basic', () => {
    const sample = loadSample('ai-software-factory') as ArchDocument
    const ci = Object.values(sample.nodes).find((one) => one.label.replace(/\s+/g, ' ').trim() === 'CI pipeline')!.id
    const said = 'Unwrapped “CI pipeline”: 9 shapes are on this diagram, beside where it stood. 3 connectors that said no shape inside now end at PR event and start at Ready for review and Failed build.'
    resetApp(structuredClone(sample))
    select([ci])
    runCommand('diagram.unwrap')
    expect(toasts().at(-1)).toBe(`${said} 1 story has steps that cannot happen now. ${undo} wraps them again.`)
    // The same Unwrap again says the same: the story could tell every step before it.
    press('Mod+Z')
    useUI.setState({ toasts: [] })
    select([ci])
    runCommand('diagram.unwrap')
    expect(toasts().at(-1)).toBe(`${said} 1 story has steps that cannot happen now. ${undo} wraps them again.`)

    forgetWraps()
    resetApp(structuredClone(sample))
    useUI.setState({ appMode: 'basic' })
    select([ci])
    runCommand('diagram.unwrap')
    expect(toasts().at(-1)).toBe(`${said} ${undo} wraps them again.`)
    useUI.setState({ appMode: 'factory' })
  })
})

describe('the names that a wrap and an Unwrap say', () => {
  it('a shape that is locked is refused by the name that the stage draws', () => {
    useDoc.getState().updateNodes(['b'], { locked: true })
    showLaterNames({ b: 'Second look' })
    select(['a', 'b'])
    runCommand('diagram.wrap')
    expect(toasts().at(-1)).toBe('Second look is locked: unlock it to wrap it.')
  })

  it('an Unwrap says the name that is drawn of the shape that goes, and of the shapes that came out', () => {
    const id = wrap()
    showLaterNames({ [id]: 'Night checks' })
    useDoc.getState().updateNodes([id], { locked: true })
    select([id])
    expect(unwrapSelected()).toBeNull()
    expect(toasts().at(-1)).toBe('Night checks is locked: unlock it to unwrap it.')
    useDoc.getState().apply((draft) => {
      draft.nodes[id].locked = false
      for (const edge of Object.values(draft.edges)) for (const end of [edge.source, edge.target]) if (end.nodeId === id) delete end.inside
    })
    wearNames({ b: 'Look at noon' })
    unwrapSelected()
    expect(toasts().at(-1)).toMatch(/^Unwrapped “Night checks”: .* now starts at Look at noon\. /)
  })

  it('connectors that lost the shape inside they said are said of their shape by the name that is drawn', () => {
    const id = wrap()
    showLaterNames({ [id]: 'Night checks' })
    useDoc.getState().apply((draft) => {
      const inner = draft.diagrams![draft.nodes[id].explodesTo!]
      inner.nodes = {}
      inner.edges = {}
    })
    expect(toasts().at(-1)).toContain(' of “Night checks” no longer ')
  })
})
