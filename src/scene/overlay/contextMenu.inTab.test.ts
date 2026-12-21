// @vitest-environment jsdom
import { beforeAll, beforeEach, describe, expect, it, vi } from 'vitest'
import { registerAllCommands } from '../../commands/defs'
import { resetApp, select } from '../../commands/defs/testkit'
import { getCommand } from '../../commands/registry'
import { WHY_NO_PLACE } from '../../docTabs/words'
import { LINKED_DIAGRAM_CONCEPT } from '../../model/linkedDiagram'
import { useDoc } from '../../store/docStore'
import { useUI } from '../../store/uiStore'
import { openPlaceOf } from '../../ui/docTabs/placeTabs'
import { useDocTabs } from '../../ui/docTabs/store'
import type { MenuActionItem, MenuItem } from '../../ui/kit'
import { buildContextMenu } from './contextMenu'
import { actions, everyRow, idOutline, rowsUnder } from './menuTestkit'
import { MORE } from './shapeMenuWords'

/**
 * The row of a shape's own menu that gives the diagram inside the shape a tab on the strip of open diagrams. It
 * stands one level down, with the other rows about that diagram, and only where the shape holds a diagram.
 */

vi.mock('../../export', async () => (await import('../../commands/defs/standIns')).exportStandIn())
vi.mock('../../persistence', async () => (await import('../../commands/defs/standIns')).persistenceStandIn())
vi.mock('../interaction', async () => (await import('../../commands/defs/standIns')).interactionStandIn())

const IN_TAB = 'diagram.openInTab'
const FIRST_LEVEL_MOST = 10

/** The menu of these shapes, selected, as a right click on the first of them opens it. */
function menuOf(...ids: string[]): MenuItem[] {
  select(ids)
  return buildContextMenu({ type: 'node', id: ids[0] }, { x: 400, y: 300 })
}

const tabRow = (menu: readonly MenuItem[]): MenuActionItem | undefined => everyRow(menu).find((row) => row.id === IN_TAB)

/** A shape of the first layer, with a diagram inside where that is asked. */
function shape(id: string, label: string, inside: boolean, kind?: 'zone'): string {
  const { addNode, createSubDiagram, doc } = useDoc.getState()
  addNode({ id, layerId: doc.layers[0].id, x: 0, z: 0, label, ...(kind ? { kind } : {}) })
  if (inside) createSubDiagram(id)
  return id
}

const tabbedWays = () => useDocTabs.getState().places.map((place) => place.way)

/** Waits until the stage shows this diagram and rests there. */
const standsInside = (diagram: string | undefined) =>
  vi.waitFor(() => expect([useDoc.getState().doc.openDiagramId, useUI.getState().diagramTransition]).toEqual([diagram, null]))

beforeAll(() => {
  registerAllCommands()
  // Reduced motion: a diagram is opened without the animation, so the rows need no clock.
  window.matchMedia = ((query: string) => ({ matches: true, media: query })) as unknown as typeof window.matchMedia
})

beforeEach(() => {
  resetApp()
  useDocTabs.setState({ places: [] })
})

describe('the row that gives the diagram inside a shape its tab', () => {
  it('stands under “More”, first of the rows about the diagram, with the title of the command, and the first level keeps its ten rows', () => {
    const menu = menuOf(shape('kiln', 'Kiln', true))
    const more = idOutline(rowsUnder(menu, MORE))
    const at = more.indexOf(IN_TAB)
    expect(more.slice(at - 1, at + 2)).toEqual(['-', IN_TAB, 'similar'])
    expect(tabRow(menu)).toMatchObject({ label: getCommand(IN_TAB)?.title, disabled: false })
    expect(idOutline(menu)).not.toContain(IN_TAB)
    expect(actions(menu).length).toBeLessThanOrEqual(FIRST_LEVEL_MOST)
  })

  it('lays the tab of that shape and goes inside when it is chosen', async () => {
    const menu = menuOf(shape('kiln', 'Kiln', true))
    const inside = useDoc.getState().doc.nodes.kiln.explodesTo
    tabRow(menu)?.onSelect?.()
    // The stage is waited for: a going inside that is still on its way would hold the next row's.
    await standsInside(inside)
    expect(tabbedWays()).toEqual([['kiln']])
  })

  it.each<[string, () => string[]]>([
    ['a shape with no diagram inside', () => [shape('glaze', 'Glaze', false)]],
    ['a zone with no diagram inside', () => [shape('yard', 'Yard', false, 'zone')]],
    ['two shapes, one of them with a diagram inside', () => [shape('kiln', 'Kiln', true), shape('glaze', 'Glaze', false)]],
    [
      'a Diagram shape that links to another drawing',
      () => {
        const id = shape('depot', 'Depot', false)
        useDoc.getState().apply((draft) => {
          draft.nodes[id].concept = LINKED_DIAGRAM_CONCEPT
          draft.nodes[id].linkedDiagram = 'Depot plan'
        })
        return [id]
      },
    ],
  ])('is not in the menu of %s', (_of, make) => {
    expect(tabRow(menuOf(...make()))).toBeUndefined()
  })

  it('is greyed with the reason of the command under its words where the strip holds as many such tabs as it can', () => {
    const shapes = ['rack one', 'rack two', 'rack three', 'rack four', 'rack five'].map((label, index) => shape(`rack${index}`, label, true))
    for (const id of shapes.slice(0, 4)) openPlaceOf(id)
    expect(tabbedWays()).toHaveLength(4)
    expect(tabRow(menuOf(shapes[4]))).toMatchObject({ disabled: true, description: WHY_NO_PLACE.full })
  })
})

describe('the row “Open the diagram inside” of a shape’s menu', () => {
  const openRow = (menu: readonly MenuItem[]): MenuActionItem | undefined => actions(menu).find((row) => row.id === 'diagram.open')

  it('gives the diagram its tab as well when a click with Ctrl held chose it', async () => {
    const kiln = shape('kiln', 'Kiln', true)
    const inside = useDoc.getState().doc.nodes[kiln].explodesTo
    openRow(menuOf(kiln))?.onSelect?.(new MouseEvent('click', { ctrlKey: true }))
    await standsInside(inside)
    expect(tabbedWays()).toEqual([[kiln]])
  })

  it.each([
    ['a plain click', new MouseEvent('click')],
    ['a key', undefined],
  ])('goes inside and lays no tab when %s chose it', async (_by, click) => {
    const kiln = shape('kiln', 'Kiln', true)
    const inside = useDoc.getState().doc.nodes[kiln].explodesTo
    openRow(menuOf(kiln))?.onSelect?.(click)
    await standsInside(inside)
    expect(tabbedWays()).toEqual([])
  })
})
