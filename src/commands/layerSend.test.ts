// @vitest-environment jsdom
import { afterEach, beforeAll, beforeEach, describe, expect, it, vi } from 'vitest'
import { layerElevation } from '../model/layers'
import type { ID } from '../model/types'
import { bridge } from '../scene/bridge'
import { useDoc } from '../store/docStore'
import { whileTheStoreRefuses } from '../store/testing/refuses'
import { useUI } from '../store/uiStore'
import { registerAllCommands } from './defs'
import { doc, node, resetApp, toasts, ui } from './defs/testkit'
import { acrossJoinedSays, acrossKeptSays, acrossLockedSays, carryBarSays, carryKeysSay, fromAboveSays, heightToBe, layerCarrySays, planSend, sendShapes } from './layerSend'
import type { SendPlan } from './layerSend'
import { keyWord, setSingleKeysEnabled, shortcutLabel } from './registry'
import { toggleSolo } from './solo'

vi.mock('../export', async () => (await import('./defs/standIns')).exportStandIn())
vi.mock('../persistence', async () => (await import('./defs/standIns')).persistenceStandIn())
vi.mock('../scene/interaction', async () => (await import('./defs/standIns')).interactionStandIn())

/**
 * The test kit's diagram: three layers, bottom to top "Base" (shapes a, b, c, joined a → b → c), "Mid" (m) and
 * "Top" (empty).
 */
beforeAll(() => registerAllCommands())
beforeEach(() => {
  resetApp()
})
afterEach(() => setSingleKeysEnabled(true))

const store = () => useDoc.getState()
const steps = () => store().past.length
const layerIds = () => doc().layers.map((l) => l.id)
const layerOf = (id: ID) => node(id).layerId
const plan = (ids: ID[], by: number, leads: ID[] = [], soloed = false): SendPlan => {
  const made = planSend(doc(), ids, by, leads, soloed)
  if (!made) throw new Error('no shape may move')
  return made
}
/** The plan's landings as layer ids ('new' for the layer to be made), each with the shapes bound for it. */
const landings = (p: SendPlan) => p.groups.map((g) => [g.on === 'new' ? 'new' : g.on.id, g.ids])
/** One line, as the status bar and a reader of the plate's words would have it. */
const said = (p: SendPlan): string => {
  const { before, layer, after, also } = layerCarrySays(p)
  return [`${before}${layer ? `“${layer.name}”` : ''}${after}`, ...also].join(' ')
}
const paneClosed = () => ui().togglePanel('layers')

describe('planSend: what a move along the stack would do', () => {
  it('sends each shape that many layers from its own, so shapes of several layers keep their storeys', () => {
    expect(landings(plan(['a', 'm'], 1))).toEqual([
      ['mid', ['a']],
      ['top', ['m']],
    ])
    expect(landings(plan(['a', 'b'], 2))).toEqual([['top', ['a', 'b']]])
  })

  it('gathers every shape that would pass an end on the ONE layer to be made beyond it', () => {
    const up = plan(['a', 'm'], 2)
    expect(landings(up)).toEqual([
      ['top', ['a']],
      ['new', ['m']],
    ])
    expect(up.makes).toBe('above')
    expect(landings(plan(['a', 'm'], 5))).toEqual([['new', ['a', 'm']]])
    const down = plan(['a', 'm'], -1)
    expect(landings(down)).toEqual([
      ['new', ['a']],
      ['base', ['m']],
    ])
    expect(down.makes).toBe('below')
  })

  it('makes no layer where no shape passes an end', () => {
    expect(plan(['a'], 2).makes).toBeNull()
  })

  it('keeps the shapes bound for a locked layer where they are, and names the layer', () => {
    store().updateLayer('mid', { locked: true })
    const p = plan(['a', 'b'], 1)
    expect(p.groups).toEqual([])
    expect(p.locked?.id).toBe('mid')
    expect(p.kept).toBe(2)
    expect(p.lead.stays).toBe(true)
  })

  it('counts a locked and a hidden layer as a step like any other', () => {
    store().updateLayer('mid', { locked: true })
    expect(landings(plan(['a'], 2))).toEqual([['top', ['a']]])
    resetApp()
    store().updateLayer('mid', { visible: false })
    expect(landings(plan(['a'], 2))).toEqual([['top', ['a']]])
  })

  it('names a hidden layer as hidden', () => {
    store().updateLayer('mid', { visible: false })
    const [group] = plan(['a'], 1).groups
    expect(group.on).toMatchObject({ id: 'mid', visible: false })
  })

  it('says where the leading shape stands and where it is bound', () => {
    const p = plan(['a', 'm'], 1, ['a'])
    expect(p.lead).toMatchObject({ id: 'a', from: { id: 'base' }, to: { id: 'mid' }, stays: false })
    expect(plan(['a', 'm'], 2, ['m']).lead).toMatchObject({ id: 'm', to: 'new', stays: false })
  })

  it('leads with the last named shape that goes, never with one that a locked layer keeps while another goes', () => {
    store().updateLayer('top', { locked: true })
    expect(plan(['a', 'm'], 1, ['a', 'm']).lead).toMatchObject({ id: 'a', to: { id: 'mid' }, stays: false })
  })

  it('leads with the one named shape though it stays: a carry is led by the shape in hand', () => {
    store().updateLayer('top', { locked: true })
    expect(plan(['a', 'm'], 1, ['m']).lead).toMatchObject({ id: 'm', from: { id: 'mid' }, stays: true })
  })

  it('lets every shape of the move lead where none is named, or the named one may not move', () => {
    expect(plan(['a', 'm'], 1).lead.id).toBe('m')
    store().updateNode('m', { locked: true })
    expect(plan(['a', 'm'], 1, ['m']).lead.id).toBe('a')
  })

  it('leaves out the shapes that may not move, and plans nothing where none may', () => {
    store().updateNode('b', { locked: true })
    expect(landings(plan(['a', 'b'], 1))).toEqual([['mid', ['a']]])
    expect(planSend(doc(), ['b'], 1)).toBeNull()
    expect(planSend(doc(), [], 1)).toBeNull()
  })

  it('moves nothing for no steps: the leading shape stays on its layer', () => {
    const p = plan(['a'], 0)
    expect(p.groups).toEqual([])
    expect(p.lead).toMatchObject({ from: { id: 'base' }, to: { id: 'base' }, stays: true })
  })
})

/** A layer that loses its last shape goes by itself, as a step of its own (model/layersLeft.ts): that is not what this holds, so a shape stays on the layer the others leave. */
const keepsOne = (layerId: ID) => store().addNode({ id: `${layerId}-stays`, layerId, x: 720, z: 0, label: 'Stays' })

describe('sendShapes: the deed is the plan', () => {
  const CASES: Array<{ name: string; ids: ID[]; by: number; leads?: ID[]; before?: () => void }> = [
    { name: 'one layer up', ids: ['a', 'b'], by: 1 },
    { name: 'two storeys kept', ids: ['a', 'm'], by: 1 },
    { name: 'past the top', ids: ['a', 'm'], by: 2, leads: ['a'], before: () => keepsOne('mid') },
    { name: 'all past the top', ids: ['a', 'm'], by: 4, before: () => keepsOne('mid') },
    { name: 'past the bottom', ids: ['a', 'm'], by: -1, before: () => keepsOne('mid') },
    { name: 'onto a hidden layer', ids: ['a'], by: 1, before: () => store().updateLayer('mid', { visible: false }) },
    { name: 'some kept by a locked layer', ids: ['a', 'm'], by: 1, before: () => store().updateLayer('top', { locked: true }) },
  ]

  it.each(CASES)('$name: every shape stands where the plan said, in one undo step that takes all of it back', ({ ids, by, leads, before }) => {
    before?.()
    const start = doc()
    const p = plan(ids, by, leads)
    const undoSteps = steps()
    sendShapes(ids, by, leads)

    const madeIds = layerIds().filter((id) => !start.layers.some((l) => l.id === id))
    expect(madeIds).toHaveLength(p.makes ? 1 : 0)
    if (p.makes === 'above') expect(layerIds().at(-1)).toBe(madeIds[0])
    if (p.makes === 'below') expect(layerIds()[0]).toBe(madeIds[0])
    for (const { on, ids: group } of p.groups) {
      const landing = on === 'new' ? madeIds[0] : on.id
      for (const id of group) expect(layerOf(id)).toBe(landing)
      expect(doc().layers.find((l) => l.id === landing)?.visible).toBe(true)
    }
    const went = new Set(p.groups.flatMap((g) => g.ids))
    for (const id of Object.keys(start.nodes)) if (!went.has(id)) expect(layerOf(id)).toBe(start.nodes[id].layerId)
    expect(ui().activeLayerId).toBe(layerOf(p.lead.id))
    expect(steps()).toBe(undoSteps + 1)
    store().undo()
    expect(doc()).toBe(start)
  })

  it('leaves every connector as it was: an end names a shape, so it follows by itself', () => {
    const edges = doc().edges
    sendShapes(['a', 'b'], 2)
    expect(doc().edges).toBe(edges)
  })

  it('keeps each shape where it stood on its layer', () => {
    const before = { ...node('b').position }
    sendShapes(['b'], 1)
    expect(node('b').position).toEqual(before)
  })

  it('moves no shape and says nothing where the layer it was to make past the end is not taken', () => {
    keepsOne('mid')
    const active = ui().activeLayerId

    const asked = whileTheStoreRefuses(() => sendShapes(['m'], 7))

    expect(asked).toBe(1)
    expect(ui().activeLayerId).toBe(active)
    expect(toasts()).toEqual([])
  })

  it('makes one layer however far past the end the shapes are sent, one spacing beyond the end and no sheet moved', () => {
    keepsOne('mid')
    sendShapes(['m'], 7)
    expect(layerIds()).toHaveLength(4)
    expect(layerIds().slice(0, 3)).toEqual(['base', 'mid', 'top'])
    expect(doc().groundLayerId).toBe('base')
  })

  it('makes the layer above a tall shape that stays on the top layer where the carry showed it: clear of that shape', () => {
    store().apply((draft) => {
      draft.nodes.a.layerId = 'top'
      draft.nodes.a.size.height = 500
    })
    keepsOne('mid')
    const shown = heightToBe(doc(), 'above')
    expect(shown).toBe(layerElevation(doc(), 'top') + 524)
    sendShapes(['m'], 2)
    const made = doc().layers[doc().layers.length - 1]
    expect(['base', 'mid', 'top']).not.toContain(made.id)
    expect(layerElevation(doc(), made.id)).toBe(shown)
  })

  it.each(['above', 'below'] as const)('makes the layer %s the stack at the height a carry shows it at before the button is let go', (where) => {
    keepsOne('mid')
    const shown = heightToBe(doc(), where)
    sendShapes(['m'], where === 'above' ? 2 : -2)
    const made = doc().layers[where === 'above' ? doc().layers.length - 1 : 0]
    expect(['base', 'mid', 'top']).not.toContain(made.id)
    expect(layerElevation(doc(), made.id)).toBe(shown)
  })

  describe('the camera after a send, with a stage to move', () => {
    afterEach(() => {
      bridge.store = null
    })

    it.each(['factory', 'basic'] as const)("is asked nothing by the send itself in %s: the view follows where every door's send is heard (scene/layerMotion/follow.ts)", (appMode) => {
      const camera = resetApp()
      bridge.store = { getState: () => ({ invalidate: () => {} }) } as never
      useUI.setState({ appMode })
      sendShapes(['a', 'b'], 1)
      expect(node('a').layerId).toBe('mid')
      expect(camera.calls).toEqual([])
    })
  })

  it('writes no undo step where nothing moves', () => {
    const before = steps()
    sendShapes(['a'], 0)
    store().updateLayer('mid', { locked: true })
    const locked = steps()
    sendShapes(['a'], 1)
    expect([before, steps()]).toEqual([0, locked])
  })

  it('shows one layer alone still, the one the leading shape went to', () => {
    toggleSolo()
    sendShapes(['a'], 1)
    expect(doc().layers.filter((l) => l.visible).map((l) => l.id)).toEqual(['mid'])
  })
})

describe('what a move says once it is done', () => {
  it('names the layer the shapes went to, and only while the layers pane or the interface is hidden', () => {
    keepsOne('base')
    sendShapes(['a', 'b', 'c'], 1)
    expect(toasts()).toEqual([])
    paneClosed()
    sendShapes(['a', 'b', 'c'], 1)
    expect(toasts()).toEqual(['Moved 3 shapes to “Top”.'])
  })

  it('says how far where the shapes went to several layers', () => {
    paneClosed()
    store().addLayer({ where: 'above' })
    for (const layer of doc().layers) keepsOne(layer.id)
    for (const by of [1, -1, 2, -2]) sendShapes(['a', 'm'], by)
    expect(toasts()).toEqual([
      'Moved 2 shapes one layer up.',
      'Moved 2 shapes one layer down.',
      'Moved 2 shapes 2 layers up.',
      'Moved 2 shapes 2 layers down.',
    ])
  })

  it('says that a layer was made, also with the layers pane open', () => {
    keepsOne('mid')
    sendShapes(['m'], 2)
    expect(toasts()).toEqual(['Made the layer “Layer 4” and moved 1 shape to it.'])
  })

  it('says for how many the layer was made where the others went to layers that were there', () => {
    keepsOne('mid')
    sendShapes(['a', 'b', 'm'], 2)
    expect(toasts()).toEqual(['Moved 3 shapes 2 layers up. Made the layer “Layer 4” for 1 of them.'])
  })

  it('says that a hidden layer is shown again, also with the layers pane open', () => {
    store().updateLayer('mid', { visible: false })
    sendShapes(['a'], 1)
    expect(toasts()).toEqual(['Moved 1 shape to “Mid”. It was hidden, so it is shown again.'])
  })

  it('names the hidden layer where the shapes went to several', () => {
    store().updateLayer('top', { visible: false })
    sendShapes(['a', 'm'], 1)
    expect(toasts()).toEqual(['Moved 2 shapes one layer up. “Top” was hidden, so it is shown again.'])
  })

  it('calls no layer hidden while one layer is shown alone: the solo follows the shape, and the pane shows it', () => {
    toggleSolo()
    sendShapes(['a'], 1)
    expect(toasts()).toEqual([])
    paneClosed()
    sendShapes(['a'], 1)
    expect(toasts()).toEqual(['Moved 1 shape to “Top”.'])
  })

  it('says a layer of a long name by its first thirty-nine letters and the ellipsis, and a name of forty letters as it is', () => {
    store().updateLayer('mid', { name: 'L'.repeat(40) })
    paneClosed()
    sendShapes(['a'], 1)
    expect(toasts()).toEqual([`Moved 1 shape to “${'L'.repeat(40)}”.`])
    store().updateLayer('top', { name: `${'L'.repeat(150)} ${'M'.repeat(149)}`, locked: true })
    sendShapes(['m'], 1)
    expect(toasts().at(-1)).toBe(`“${'L'.repeat(39)}…” is locked. Unlock it to move shapes onto it.`)
  })

  it('says which layer is locked, as an error, and moves the other shapes', () => {
    store().updateLayer('top', { locked: true })
    paneClosed()
    sendShapes(['a', 'm'], 1)
    expect(ui().toasts.map((t) => [t.message, t.tone])).toEqual([
      ['“Top” is locked. Unlock it to move shapes onto it.', 'error'],
      ['Moved 1 shape to “Mid”.', 'info'],
    ])
  })

  it('says why nothing moves where every shape is locked', () => {
    store().updateNode('a', { locked: true })
    sendShapes(['a'], 1)
    expect(toasts()).toEqual([`Locked shapes stay on their layer. Unlock them (${shortcutLabel('edit.lock')}) to move them.`])
  })
})

describe('what a carry says before the button is let go', () => {
  it('names the layer the shape moves to, as the part a plate is written from', () => {
    expect(layerCarrySays(plan(['a'], 1))).toMatchObject({ before: 'Moves to ', layer: { id: 'mid' }, after: '' })
    expect(said(plan(['a'], 1))).toBe('Moves to “Mid”')
  })

  it('says that a layer will be created past an end of the stack', () => {
    expect(layerCarrySays(plan(['m'], 2))).toEqual({ before: 'A new layer will be created here', layer: null, after: '', also: [] })
    expect(said(plan(['a'], -1))).toBe('A new layer will be created here')
  })

  it('says that the shape stays where the pointer is back at its own layer', () => {
    expect(said(plan(['a'], 0))).toBe('Stays on “Base”')
  })

  it('says which layer is locked and where the shape stays', () => {
    store().updateLayer('mid', { locked: true })
    expect(layerCarrySays(plan(['a'], 1))).toMatchObject({ before: '', layer: { id: 'mid' }, after: ' is locked: it stays on “Base”' })
    expect(said(plan(['a', 'b'], 1))).toBe('“Mid” is locked: 2 shapes stay where they are')
  })

  it('says that a hidden layer will be shown', () => {
    store().updateLayer('mid', { visible: false })
    expect(said(plan(['a'], 1))).toBe('Moves to “Mid”, which is hidden: it will be shown')
  })

  it('promises no hidden layer shown while one layer is shown alone: the solo follows the shape', () => {
    toggleSolo()
    expect(doc().layers.map((layer) => layer.visible)).toEqual([true, false, false])
    const alone = plan(['a'], 1, undefined, true)
    expect(alone.shows).toEqual([])
    expect(said(alone)).toBe('Moves to “Mid”')
    expect(carryBarSays(alone)).toBe('Moves to “Mid”. Let go to do it. Esc puts it back.')
    // The same hidden layer where no layer is shown alone: the move shows it, and says so before.
    expect(plan(['a'], 1).shows.map((layer) => layer.id)).toEqual(['mid'])
  })

  it('says how many whenever more than one shape moves', () => {
    expect(said(plan(['a', 'b', 'c'], 1))).toBe('Moves 3 shapes to “Mid”')
    expect(said(plan(['a', 'b', 'c'], 3))).toBe('A new layer will be created here for 3 shapes')
    expect(said(plan(['a', 'm'], 1))).toBe('Moves 2 shapes one layer up')
    expect(said(plan(['a', 'm'], -2))).toBe('A new layer will be created here for 2 shapes')
  })

  it('says for how many of them a layer will be created', () => {
    expect(said(plan(['a', 'm'], 2))).toBe('Moves 2 shapes 2 layers up. A new layer will be created for 1 of them.')
    expect(said(plan(['a', 'b', 'm'], -1))).toBe('Moves 3 shapes one layer down. A new layer will be created for 2 of them.')
  })

  it('hands over each sentence apart, so that the plate writes each on a line of its own', () => {
    expect(layerCarrySays(plan(['a', 'm'], 2))).toEqual({
      before: 'Moves 2 shapes 2 layers up',
      layer: null,
      after: '.',
      also: ['A new layer will be created for 1 of them.'],
    })
  })

  it('says how many a locked layer keeps where the others move', () => {
    store().updateLayer('top', { locked: true })
    expect(said(plan(['a', 'm'], 1))).toBe('Moves to “Mid”. “Top” is locked: 1 shape stays.')
  })

  it('writes one line for the status bar, with what letting go and Escape do', () => {
    expect(carryBarSays(plan(['a'], 1))).toBe('Moves to “Mid”. Let go to do it. Esc puts it back.')
    expect(carryBarSays(plan(['a', 'm'], 2))).toBe('Moves 2 shapes 2 layers up. A new layer will be created for 1 of them. Let go to do it. Esc puts it back.')
    expect(carryBarSays(plan(['a'], 0))).toBe('Stays on “Base”. Esc puts it back.')
  })

  it('names both keys of the same move as this keyboard prints them', () => {
    expect(shortcutLabel('layer.sendUp')).toContain(']')
    expect(carryKeysSay()).toBe(`From the keyboard: ${shortcutLabel('layer.sendUp')} and ${shortcutLabel('layer.sendDown')}`)
    expect(fromAboveSays()).toBe(
      `From above a drag cannot change the layer. Tilt the view, or press ${shortcutLabel('layer.sendUp')} or ${shortcutLabel('layer.sendDown')}.`,
    )
  })

  it('names no key that answers nothing', () => {
    setSingleKeysEnabled(false)
    expect(carryKeysSay()).toBeNull()
    expect(fromAboveSays()).toBe('From above a drag cannot change the layer. Tilt the view.')
  })
})

describe('what a drag says while it holds a thing over the layer beside', () => {
  const KEYS = [keyWord('Mod', 'mac'), keyWord('Mod', 'other')]
  const web = { name: 'Web' }
  const data = { name: 'Data' }

  it('once the thing has joined that layer: the layer it is on now, the key of the keyboard that keeps it on its own, and what Esc does', () => {
    expect(KEYS.map((key) => acrossJoinedSays(data, web, key))).toEqual([
      'On “Data” now. Hold Cmd to keep it on “Web”. Esc puts it back.',
      'On “Data” now. Hold Ctrl to keep it on “Web”. Esc puts it back.',
    ])
  })

  it('with that key held: that it stays on its layer while the key is held', () => {
    expect(KEYS.map((key) => acrossKeptSays(web, key))).toEqual(['Stays on “Web” while Cmd is held.', 'Stays on “Web” while Ctrl is held.'])
  })

  it('over a layer that is locked: that it is locked, and the layer the thing stays on', () => {
    expect(acrossLockedSays(data, web)).toBe('“Data” is locked: it stays on “Web”.')
  })

  it('gives each of two names the room of sixteen letters and a name with no letter its words', () => {
    const long = { name: 'Customer data platform' }
    expect(acrossJoinedSays(long, { name: '  ' }, 'Ctrl')).toBe('On “Customer data p…” now. Hold Ctrl to keep it on “Unnamed layer”. Esc puts it back.')
    expect(acrossLockedSays(long, long)).toBe('“Customer data p…” is locked: it stays on “Customer data p…”.')
  })
})
