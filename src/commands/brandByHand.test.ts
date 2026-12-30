// @vitest-environment jsdom
import { beforeAll, beforeEach, describe, expect, it, vi } from 'vitest'
import { applyOps } from '../api/ops'
import { CRUMB } from '../look/testing/brandsMadeUp'
import { createDocument, DEFAULT_EDGE_STYLE } from '../model/defaults'
import type { ArchDocument, EdgeItem } from '../model/types'
import { addConnectedPick, connectShapes, connectorToBe } from '../scene/interaction/create'
import { useDoc } from '../store/docStore'
import { useUI } from '../store/uiStore'
import { addConnectedShape, connectInOrder } from './connectedShape'
import { registerAllCommands } from './defs'
import { doc, resetApp, select } from './defs/testkit'

vi.mock('../export', async () => (await import('./defs/standIns')).exportStandIn())
vi.mock('../persistence', async () => (await import('./defs/standIns')).persistenceStandIn())

const PLUM = '#4a1d3f'

const bakery = (brand?: object): ArchDocument =>
  applyOps(createDocument('Bakery'), [
    { op: 'addShape', id: 'oven', kind: 'box', label: 'Oven' },
    { op: 'addShape', id: 'flour', concept: 'database', label: 'Flour' },
    { op: 'addShape', id: 'till', kind: 'box', label: 'Till' },
    ...(brand ? [{ op: 'setSettings' as const, brand: { ...brand, start: undefined } }] : []),
  ]).doc

/** The connectors that were not there before. */
function made(by: () => unknown): EdgeItem[] {
  const before = new Set(Object.keys(doc().edges))
  by()
  return Object.values(doc().edges).filter(({ id }) => !before.has(id))
}

beforeAll(() => registerAllCommands())
beforeEach(() => resetApp())

const HANDS: Array<[string, () => unknown]> = [
  ['the Connect tool', () => connectShapes('oven', 'flour', 'auto', false)],
  ['the shapes selected in their order', () => connectInOrder(['oven', 'flour', 'till'])],
  ['a shape added beside one', () => (select(['oven']), addConnectedShape('right'))],
  ['a shape picked at the end of a pull', () => addConnectedPick('oven', 'e', { x: 400, z: 0 }, { kind: 'box' })],
]

describe('what a person makes in a drawing that wears a brand', () => {
  it.each(HANDS)('a connector comes in it by %s, in both interfaces', (_name, by) => {
    for (const appMode of ['factory', 'basic'] as const) {
      resetApp(bakery(CRUMB))
      useUI.setState({ appMode })
      const colours = made(by).map(({ style }) => style.color)
      expect(colours.length).toBeGreaterThan(0)
      expect(new Set(colours)).toEqual(new Set([PLUM]))
    }
  })

  it.each(HANDS)('without a brand a connector has the usual colour by %s', (_name, by) => {
    resetApp(bakery())
    expect(new Set(made(by).map(({ style }) => style.color))).toEqual(new Set([DEFAULT_EDGE_STYLE.color]))
  })

  it('a connector on its way to a shape is drawn as it will be', () => {
    resetApp(bakery(CRUMB))
    expect(connectorToBe('oven', 'flour', 'e').input.style?.color).toBe(PLUM)
    useUI.setState({ appMode: 'basic' })
    expect(connectorToBe('oven', 'flour', 'e').input.style?.color).toBe(PLUM)
  })

  it('a connector that was given a colour keeps it', () => {
    resetApp(bakery(CRUMB))
    const id = useDoc.getState().addEdge({ source: 'oven', target: 'flour', style: { color: '#2e7d5b' } })!
    expect(doc().edges[id].style.color).toBe('#2e7d5b')
  })

  it('a layer comes in it, an island too', () => {
    resetApp(bakery(CRUMB))
    const upstairs = useDoc.getState().addLayer({ name: 'Upstairs' })
    expect(doc().layers.find(({ id }) => id === upstairs)).toMatchObject({ color: PLUM, solid: 1, sheetTint: 0.4 })
    const island = useDoc.getState().addIsland({ floor: 0, box: { x: 600, z: 0, width: 400, depth: 320 } }, ['oven'])
    expect(doc().layers.find(({ id }) => id === island)).toMatchObject({ color: PLUM, solid: 1 })
    resetApp(bakery())
    useDoc.getState().addLayer({ name: 'Upstairs' })
    expect(doc().layers.at(-1)?.color).not.toBe(PLUM)
  })
})
