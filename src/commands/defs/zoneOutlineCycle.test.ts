// @vitest-environment jsdom
import { beforeAll, beforeEach, describe, expect, it, vi } from 'vitest'
import { createNode } from '../../model/defaults'
import { parseDocument, serializeDocument } from '../../model/validate'
import { BRACKETS } from '../../model/zoneWords'
import { useDoc } from '../../store/docStore'
import { CONNECTOR_DASHES, CORNER_BRACKETS, DASH_STYLES, DASHES, ZONE_DASHES, ZONE_OUTLINES } from '../../ui/inspector/options'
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
const ROUND = [1, 2, 3, 4]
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
const frameOf = (id: string) => [node(id).style.frame, node(id).style.dash]
const styleKeys = (id: string) => Object.keys(node(id).style).length
const saved = () => serializeDocument(doc())

describe('the command that goes round the dashes of a zone', () => {
  it('goes from solid to dashed to dotted to corner brackets and back to a style with neither word, each a step of Undo', () => {
    select([HARBOUR])
    const keys = styleKeys(HARBOUR)
    const seen = ROUND.map(() => {
      runCommand(ZONE_DASH)
      return frameOf(HARBOUR)
    })
    expect(seen).toEqual([
      [undefined, 'dashed'],
      [undefined, 'dotted'],
      [BRACKETS, undefined],
      [undefined, undefined],
    ])
    expect(['frame' in node(HARBOUR).style, 'dash' in node(HARBOUR).style]).toEqual([false, false])
    expect(styleKeys(HARBOUR)).toBe(keys)
    const back = ROUND.map(() => {
      useDoc.getState().undo()
      return frameOf(HARBOUR)
    })
    expect(back).toEqual([
      [BRACKETS, undefined],
      [undefined, 'dotted'],
      [undefined, 'dashed'],
      [undefined, undefined],
    ])
  })

  it('goes from a zone that says brackets and a dash to a style with neither word, in one step of Undo', () => {
    useDoc.getState().apply((draft) => {
      draft.nodes[ORCHARD].style.frame = BRACKETS
    })
    const before = structuredClone(node(ORCHARD).style)
    select([ORCHARD])
    runCommand(ZONE_DASH)
    expect(['frame' in node(ORCHARD).style, 'dash' in node(ORCHARD).style]).toEqual([false, false])
    useDoc.getState().undo()
    expect(node(ORCHARD).style).toEqual(before)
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
    expect(getCommand(ZONE_DASH)?.title).toBe(`Next ${ZONE_DASHES.toLowerCase()}: ${ZONE_OUTLINES.map((choice) => choice.label.toLowerCase()).join(', ')}`)
    expect(getCommand(ZONE_DASH)?.title).toBe('Next zone dashes: solid, dashed, dotted, corner brackets')
    expect(getCommand(ZONE_DASH)?.title).toHaveLength(56)
  })

  it('leaves the title of the command of the connectors with its three choices', () => {
    expect(getCommand('style.cycleDash')?.title).toBe(`Next ${CONNECTOR_DASHES.toLowerCase()}: ${DASH_STYLES.map((choice) => choice.label.toLowerCase()).join(', ')}`)
    expect(getCommand('style.cycleDash')?.title).not.toContain(CORNER_BRACKETS.label.toLowerCase())
  })

  it('leaves the saved drawing as it was after a whole round', () => {
    select([HARBOUR])
    const before = saved()
    for (const _run of ROUND) runCommand(ZONE_DASH)
    expect(saved()).toBe(before)
    expect(serializeDocument(parseDocument(JSON.parse(saved())).doc)).toBe(before)
  })
})
