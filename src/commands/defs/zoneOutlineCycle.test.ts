// @vitest-environment jsdom
import { beforeAll, beforeEach, describe, expect, it, vi } from 'vitest'
import { createNode } from '../../model/defaults'
import { parseDocument, serializeDocument } from '../../model/validate'
import { useDoc } from '../../store/docStore'
import { DASH_STYLES, DASHES, ZONE_DASHES } from '../../ui/inspector/options'
import { commandUnavailable } from '../meta'
import { getCommand, installHotkeys, isEnabled, runCommand } from '../registry'
import { registerAllCommands } from './index'
import { doc, edge, node, press, resetApp, sampleDocument, select } from './testkit'

vi.mock('../../export', async () => (await import('./standIns')).exportStandIn())
vi.mock('../../persistence', async () => (await import('./standIns')).persistenceStandIn())
vi.mock('../../scene/interaction', async () => (await import('./standIns')).interactionStandIn())

const ZONE_DASH = 'style.zoneDash'
const HARBOUR = 'z_harbour'
const ORCHARD = 'z_orchard'
const KILN = 'bx_kiln'

beforeAll(() => {
  registerAllCommands()
  installHotkeys()
})

/** Two zones, a solid one and a dotted one, and a box, beside the shapes and connectors of the sample drawing. */
beforeEach(() => {
  const drawing = sampleDocument()
  for (const shape of [
    createNode({ id: HARBOUR, kind: 'zone', layerId: 'base', x: -420, z: 360, label: 'Harbour' }),
    createNode({ id: ORCHARD, kind: 'zone', layerId: 'base', x: 420, z: 360, label: 'Orchard', style: { dash: 'dotted' } }),
    createNode({ id: KILN, layerId: 'base', x: 0, z: 720, label: 'Kiln' }),
  ]) {
    drawing.nodes[shape.id] = shape
  }
  resetApp(drawing)
})

const dashOf = (id: string) => node(id).style.dash
const styleKeys = (id: string) => Object.keys(node(id).style).length
const saved = () => serializeDocument(doc())

describe('the command that goes round the dashes of a zone', () => {
  it('goes from solid to dashed to dotted and back to a style with no dash, each a step of Undo', () => {
    select([HARBOUR])
    const keys = styleKeys(HARBOUR)
    const seen = [1, 2, 3].map(() => {
      runCommand(ZONE_DASH)
      return dashOf(HARBOUR)
    })
    expect(seen).toEqual(['dashed', 'dotted', undefined])
    expect('dash' in node(HARBOUR).style).toBe(false)
    expect(styleKeys(HARBOUR)).toBe(keys)
    const back = [1, 2, 3].map(() => {
      useDoc.getState().undo()
      return dashOf(HARBOUR)
    })
    expect(back).toEqual(['dotted', 'dashed', undefined])
  })

  it('reads the first selected zone, writes every selected zone and leaves a box as it is, in one step of Undo', () => {
    const before = structuredClone(doc().nodes)
    select([HARBOUR, ORCHARD, KILN])
    runCommand(ZONE_DASH)
    expect([dashOf(HARBOUR), dashOf(ORCHARD)]).toEqual(['dashed', 'dashed'])
    expect(node(KILN)).toEqual(before[KILN])
    useDoc.getState().undo()
    expect(doc().nodes).toEqual(before)
  })

  it.each([
    ['nothing', [], []],
    ['a box alone', [KILN], []],
    ['a connector alone', [], ['bc']],
  ])('stands greyed and asks for a zone with %s selected', (_what, shapes, connectors) => {
    select(shapes, connectors)
    const command = getCommand(ZONE_DASH)
    expect(command && isEnabled(command)).toBe(false)
    expect(commandUnavailable(ZONE_DASH)).toBe('Select a zone first')
    const before = structuredClone(doc().nodes)
    runCommand(ZONE_DASH)
    expect(doc().nodes).toEqual(before)
  })

  it('leaves Shift+D to the selected connector, which writes on no shape', () => {
    select([], ['bc'])
    const before = structuredClone(doc().nodes)
    press('Shift+D')
    expect(edge('bc').style.dash).toBe('dashed')
    expect(doc().nodes).toEqual(before)
    expect(getCommand(ZONE_DASH)?.keys ?? []).toEqual([])
  })

  it('is titled from the words of the row and of its choices', () => {
    expect(ZONE_DASHES.endsWith(DASHES.toLowerCase())).toBe(true)
    expect(getCommand(ZONE_DASH)?.title).toBe(`Next ${ZONE_DASHES.toLowerCase()}: ${DASH_STYLES.map((choice) => choice.label.toLowerCase()).join(', ')}`)
    expect(getCommand(ZONE_DASH)?.title).toBe('Next zone dashes: solid, dashed, dotted')
  })

  it('leaves the saved drawing as it was after a whole round', () => {
    select([HARBOUR])
    const before = saved()
    for (let run = 0; run < 3; run++) runCommand(ZONE_DASH)
    expect(saved()).toBe(before)
    expect(serializeDocument(parseDocument(JSON.parse(saved())).doc)).toBe(before)
  })
})
