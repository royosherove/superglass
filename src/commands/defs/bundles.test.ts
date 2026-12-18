// @vitest-environment jsdom
import { beforeAll, beforeEach, describe, expect, it, vi } from 'vitest'
import { NOT_BUNDLED } from '../../api/bundlesSaid'
import { laysCable, whyNoCable } from '../../geometry/routing'
import { useDoc } from '../../store/docStore'
import { dataFlows } from '../../samples/bikeShare/dataFlows'
import { cableDrawing, cableRows } from '../../testing/cableDrawing'
import { commandHint } from '../meta'
import { paletteRows } from '../palette/model'
import { allCommands, getCommand, runCommand } from '../registry'
import { BUNDLE_HINT, BUNDLE_TITLE } from './bundleWords'
import { registerAllCommands } from './index'
import { doc, resetApp, toasts } from './testkit'

/** How often the cause was asked for. */
const asked = vi.hoisted(() => ({ times: 0 }))
vi.mock('../../geometry/routing', async (original) => {
  const real = await original<typeof import('../../geometry/routing')>()
  const counted: typeof real.whyNoCable = (...args) => {
    asked.times++
    return real.whyNoCable(...args)
  }
  return { ...real, whyNoCable: counted }
})
vi.mock('../../export', async () => (await import('./standIns')).exportStandIn())
vi.mock('../../persistence', async () => (await import('./standIns')).persistenceStandIn())
vi.mock('../../scene/interaction', async () => (await import('./standIns')).interactionStandIn())

const ID = 'view.bundles'
const ticked = () => getCommand(ID)!.checked?.()

beforeAll(() => registerAllCommands())

beforeEach(() => {
  vi.clearAllMocks()
  resetApp(cableDrawing(false))
})

describe('“Bundle curved connectors”', () => {
  it('stands in the list of commands with the words of its row, under no key', () => {
    const command = getCommand(ID)!
    expect([command.title, command.group, command.keys]).toEqual([BUNDLE_TITLE, 'View', undefined])
    expect(commandHint(ID)).toBe(BUNDLE_HINT)
    expect([BUNDLE_TITLE, BUNDLE_HINT]).toEqual(['Bundle curved connectors', 'Three or more between two zones or shapes far apart run side by side'])
  })

  it.each(['bundle', 'cable', 'curved', 'wires', 'group'])('is found by "%s"', (word) => {
    const found = paletteRows(allCommands(), word).flatMap((row) => (row.type === 'command' ? [row.command.id] : []))
    expect(found).toContain(ID)
  })

  it('turns the bundling on and off, ticked while on: the drawing says it or has no key', () => {
    expect(ticked()).toBe(false)
    runCommand(ID)
    expect([doc().settings.bundles, ticked(), laysCable(doc())]).toEqual([true, true, true])
    runCommand(ID)
    expect([Object.keys(doc().settings).includes('bundles'), ticked(), laysCable(doc())]).toEqual([false, false, false])
    expect(toasts()).toEqual([])
  })

  it('is one step for Undo, and writes nothing on a connector, a shape or a zone', () => {
    const before = doc()
    runCommand(ID)
    expect(useDoc.getState().past).toHaveLength(1)
    expect([doc().edges, doc().nodes]).toEqual([before.edges, before.nodes])
    useDoc.getState().undo()
    expect(doc().settings).toEqual(before.settings)
  })

  it('says the cause where the drawing is drawn as before, and stays on', () => {
    const lone = cableDrawing(false)
    delete lone.edges.like3
    resetApp(lone)
    runCommand(ID)
    expect([doc().settings.bundles, toasts()]).toEqual([true, [NOT_BUNDLED.noThree]])
    // The way off draws nothing differently either, says nothing and asks for no cause.
    asked.times = 0
    runCommand(ID)
    expect([toasts(), asked.times]).toEqual([[NOT_BUNDLED.noThree], 0])
  })

  it('says nothing where it lays a bundle', () => {
    runCommand(ID)
    expect([laysCable(doc()), toasts()]).toEqual([true, []])
  })

  it.each<[string, () => ReturnType<typeof cableDrawing>, string]>([
    ['no connector is curved', () => cableRows(3, 600, (drawing) => Object.values(drawing.edges).forEach((edge) => void (edge.routing = 'orthogonal'))), 'Nothing to bundle: only curved connectors are bundled, and none here is curved.'],
    ['two like curved connectors join two zones', () => cableRows(2, 600), 'Nothing to bundle: no three curved connectors that look alike join the same two zones or shapes here.'],
    ['a connector keeps a bend point', () => cableRows(3, 600, (drawing) => void (drawing.edges.c0.waypoints = [{ x: 300, z: -150 }])), 'Not bundled: these connectors keep bend points you placed. Remove them and they can run together.'],
    ['the zones stand close and the ends lie spread wide', () => cableRows(3, 60), 'Not bundled: the shapes these lines join lie further apart along the edge of their zones than the zones stand from each other.'],
    ['the threat model is opened as it ships', () => dataFlows(), 'Not bundled: these connectors join shapes on two layers.'],
  ])('where %s it says the sentence of that cause', (_, drawing, sentence) => {
    const off = drawing()
    delete off.settings.bundles
    resetApp(off)
    runCommand(ID)
    expect([doc().settings.bundles, toasts()]).toEqual([true, [sentence]])
    expect(whyNoCable(doc())).not.toBeNull()
  })

  it('has one sentence a cause, to the letter, and none names a number', () => {
    expect(NOT_BUNDLED).toEqual({
      noneCurved: 'Nothing to bundle: only curved connectors are bundled, and none here is curved.',
      noThree: 'Nothing to bundle: no three curved connectors that look alike join the same two zones or shapes here.',
      layers: 'Not bundled: these connectors join shapes on two layers.',
      bends: 'Not bundled: these connectors keep bend points you placed. Remove them and they can run together.',
      round: 'Not bundled: these connectors bend round a shape. A bundle takes connectors that run in one bow.',
      inside: 'Not bundled: these connectors end at a shape inside another shape.',
      upDown: 'Not bundled: these connectors leave a shape upwards or downwards.',
      short: 'Not bundled: these connectors are too short to run together.',
      spreadZones: 'Not bundled: the shapes these lines join lie further apart along the edge of their zones than the zones stand from each other.',
      spread: 'Not bundled: these lines lie further apart at one end than their two ends stand from each other.',
      nearZones: 'Not bundled: the two zones stand too close together for the lines to draw together and part again.',
      near: 'Not bundled: the two ends of these lines stand too close together for them to draw together and part again.',
      blocked: 'Not bundled: a shape stands where the bundle would run.',
      past: 'Not bundled: this drawing has more curved connectors or zones than bundling looks at.',
    })
    for (const sentence of Object.values(NOT_BUNDLED)) expect(sentence).not.toMatch(/\d/)
    // The two that say zones are said of two zones alone.
    expect(Object.entries(NOT_BUNDLED).filter(([cause, sentence]) => /zones/.test(sentence) && !['spreadZones', 'nearZones', 'noThree', 'past'].includes(cause))).toEqual([])
  })
})
