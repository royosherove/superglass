// @vitest-environment jsdom
import { beforeAll, describe, expect, it, vi } from 'vitest'
import { registerAllCommands } from '../../commands/defs'
import { LAY_FLAT, STAND_UP, STAND_WORDS } from '../../commands/defs/standPictureWords'
import { resetApp, select } from '../../commands/defs/testkit'
import { createDocument, createNode } from '../../model/defaults'
import type { ArchDocument, NodeItem } from '../../model/types'
import type { ShapeParts } from '../../solid/parts'
import { buildContextMenu } from './contextMenu'
import { actions, rowsUnder } from './menuTestkit'
import { MORE } from './shapeMenuWords'

/**
 * The row that stands the SVG picture of a shape up, or lays it flat again: under "More", on a shape that has such
 * a picture or such a body and on no other, greyed with the reason of its command.
 */

vi.mock('../../export', async () => (await import('../../commands/defs/standIns')).exportStandIn())
vi.mock('../../persistence', async () => (await import('../../commands/defs/standIns')).persistenceStandIn())
vi.mock('../interaction', async () => (await import('../../commands/defs/standIns')).interactionStandIn())

const AT = { x: 400, y: 300 }
const SIGN = '<svg viewBox="0 0 80 40"><rect width="80" height="40" fill="#e2572b"/></svg>'
const LINES = '<svg viewBox="0 0 80 40"><path d="M5 5H75V35H5Z" fill="none" stroke="#223344" stroke-width="3"/></svg>'
const STANDING = { superglass: 'shape/1', parts: [{ is: 'outline', at: [0, 20, -4], path: 'M-40-20 40-20 40 20-40 20Z', height: 8, turn: [90, 0, 0], colour: '#e2572b' }] } as unknown as ShapeParts

function bicycleShop(): ArchDocument {
  const drawing = createDocument('Bicycle shop')
  const layerId = drawing.layers[0].id
  const shape = (id: string, more: Partial<NodeItem>) => ({ ...createNode({ id, layerId, x: 0, z: 0, label: id, ...(more.artSvg && { artSvg: more.artSvg }) }), ...more })
  for (const one of [
    shape('sign', { artSvg: SIGN }),
    shape('sketch', { artSvg: LINES }),
    shape('standing', { kind: 'art', parts: STANDING }),
    shape('bench', { kind: 'box' }),
    shape('desk', { artSvg: SIGN, concept: 'service' }),
  ]) drawing.nodes[one.id] = one
  return drawing
}

const rows = (...ids: string[]) => {
  select(ids)
  return actions(rowsUnder(buildContextMenu({ type: 'node', id: ids[0] }, AT), MORE)).filter((row) => row.id === STAND_UP || row.id === LAY_FLAT)
}

beforeAll(() => {
  registerAllCommands()
  resetApp(bicycleShop())
})

describe('the row of a standing picture in the menu of a shape', () => {
  it('stands a picture up, in the words of the command', () => {
    expect(rows('sign')).toMatchObject([{ id: STAND_UP, label: STAND_WORDS.up.title, disabled: false }])
  })

  it('stands a picture of lines up too', () => {
    expect(rows('sketch')).toMatchObject([{ id: STAND_UP, disabled: false }])
  })

  it('lays a standing picture flat', () => {
    expect(rows('standing')).toMatchObject([{ id: LAY_FLAT, label: STAND_WORDS.flat.title, disabled: false }])
  })

  it.each([['a plain shape', ['bench']], ['a ready-made shape', ['desk']], ['two shapes', ['sign', 'standing']]])('is not there for %s', (_what, ids) => {
    expect(rows(...ids)).toEqual([])
  })
})
