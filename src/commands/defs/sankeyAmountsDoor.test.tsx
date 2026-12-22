// @vitest-environment jsdom
import { act } from 'react'
import { afterEach, beforeAll, beforeEach, describe, expect, it } from 'vitest'
import { agentWayOf } from '../../api/agentWays'
import { createDocument, createEdge, createNode } from '../../model/defaults'
import { type Link, withSankeyOf } from '../../model/testing/sankeys'
import type { ArchDocument } from '../../model/types'
import { useUI } from '../../store/uiStore'
import { click, mount, unmountAll } from '../../ui/factory/build/panel/testkit'
import { AMOUNTS } from '../../ui/sankeySheet/words'
import { ShapeOptionsDialog } from '../../ui/shapeOptions/ShapeOptionsDialog'
import { forgetShapeOptions, openShapeOptions } from '../../ui/shapeOptions/store'
import { ONE_CONNECTOR_AT_A_TIME } from '../../ui/shapeOptions/words'
import { commandUnavailable } from '../meta'
import { paletteRows } from '../palette/model'
import { allCommands, isEnabled, runCommand } from '../registry'
import { registerAllCommands } from './index'
import { SANKEY_AMOUNTS } from './sankey'
import { AMOUNTS_TITLE, BARS_OF_SEVERAL, NO_SANKEY_PICKED, NOT_A_BAR, PLACE_FIRST } from './sankeyWords'
import { resetApp, select, ui } from './testkit'

/*
 * "Sankey: edit the amounts": the row of the list of commands that opens the options of the picked bars, or of
 * the one picked band, at the tab of their amounts. It runs where those options have that tab and "Options…"
 * can run; elsewhere it rests and says why, and a run opens nothing.
 */

/** The books of a library (`shelves`) and the water of a pond (`pond`), beside a bench and a lamp that a rope joins. */
const BOOKS: readonly Link[] = [['Gifts', 'Shelf', 60], ['Bought', 'Shelf', 40], ['Shelf', 'Lent', 70], ['Shelf', 'Mended', 10]]
const WATER: readonly Link[] = [['Spring', 'Pond', 9], ['Pond', 'Brook', 9]]
function drawing(): ArchDocument {
  const made = withSankeyOf(withSankeyOf(createDocument('Library'), BOOKS, 'shelves'), WATER, 'pond')
  for (const id of ['Bench', 'Lamp']) made.nodes[id] = createNode({ id, layerId: made.layers[0].id, x: 0, z: 0, label: id })
  made.edges.rope = createEdge({ id: 'rope', source: 'Bench', target: 'Lamp' })
  return made
}

const dialog = () => document.querySelector<HTMLElement>('[role="dialog"]')
const tabShown = () => document.querySelector('[role="tab"][aria-selected="true"]')?.textContent
const tab = (words: string) => [...document.querySelectorAll<HTMLElement>('[role="tab"]')].find((one) => one.textContent === words)!
const run = (): void => act(() => void runCommand(SANKEY_AMOUNTS))
const command = () => allCommands().find((one) => one.id === SANKEY_AMOUNTS)!
/** A shape waits to be placed, as after its row of the list of shapes was chosen. */
const takeAShapeInHand = (): void => ui().startPlacing({ kind: 'box' })

beforeAll(registerAllCommands)
beforeEach(() => {
  resetApp(drawing())
  forgetShapeOptions()
  useUI.setState({ appMode: 'basic', dialog: null })
  mount(<ShapeOptionsDialog />)
})
afterEach(unmountAll)

describe('Sankey: edit the amounts', () => {
  it.each<[picked: string, shapes: string[], connectors: string[], about: string[]]>([
    ['one bar', ['Shelf'], [], ['Shelf']],
    ['several bars of one Sankey', ['Gifts', 'Shelf', 'Lent'], [], ['Gifts', 'Shelf', 'Lent']],
    ['one band alone', [], ['e-Shelf-Mended'], []],
    ['bars with their bands, which are let go', ['Shelf', 'Lent'], ['e-Shelf-Lent', 'e-Gifts-Shelf'], ['Shelf', 'Lent']],
  ])('opens the options at the tab of the amounts for %s', (_picked, shapes, connectors, about) => {
    select(shapes, connectors)
    expect([isEnabled(command()), commandUnavailable(SANKEY_AMOUNTS)]).toEqual([true, undefined])
    run()
    expect(dialog()).not.toBeNull()
    expect(tabShown()).toBe(AMOUNTS)
    expect(ui().selection).toEqual({ nodeIds: about, edgeIds: shapes.length > 0 ? [] : connectors })
  })

  it('shows the amounts also after another tab was shown last: on another shape, and on the bar itself', () => {
    select(['Bench'])
    act(() => openShapeOptions())
    click(tab('Look'))
    act(() => ui().openDialog(null))
    select(['Pond'])
    run()
    expect(tabShown()).toBe(AMOUNTS)
    click(tab('Look'))
    act(() => ui().openDialog(null))
    run()
    expect(tabShown()).toBe(AMOUNTS)
  })

  it.each<[picked: string, shapes: string[], connectors: string[], says: string]>([
    ['nothing', [], [], NO_SANKEY_PICKED],
    ['a shape that is no bar', ['Bench'], [], NO_SANKEY_PICKED],
    ['a connector that is no band', [], ['rope'], NO_SANKEY_PICKED],
    ['bars of two Sankeys', ['Shelf', 'Pond'], [], BARS_OF_SEVERAL],
    ['a bar beside a shape that is no bar', ['Shelf', 'Bench'], [], NOT_A_BAR],
    ['a band beside a shape that is no bar', ['Lamp'], ['e-Spring-Pond'], NOT_A_BAR],
    ['several bands and no bar', [], ['e-Gifts-Shelf', 'e-Bought-Shelf'], ONE_CONNECTOR_AT_A_TIME],
    ['a band and a connector that is none', [], ['e-Pond-Brook', 'rope'], ONE_CONNECTOR_AT_A_TIME],
  ])('rests with %s picked and says why; a run opens nothing', (_picked, shapes, connectors, says) => {
    select(shapes, connectors)
    expect([isEnabled(command()), commandUnavailable(SANKEY_AMOUNTS)]).toEqual([false, says])
    run()
    void command().run()
    expect([dialog(), ui().dialog]).toEqual([null, null])
    expect(ui().selection).toEqual({ nodeIds: shapes, edgeIds: connectors })
  })

  it('rests while a shape waits to be placed, though a bar is picked; with none picked it says what it is for', () => {
    select(['Shelf'])
    takeAShapeInHand()
    expect([isEnabled(command()), commandUnavailable(SANKEY_AMOUNTS)]).toEqual([false, PLACE_FIRST])
    void command().run()
    expect(ui().dialog).toBeNull()
    select([])
    expect(commandUnavailable(SANKEY_AMOUNTS)).toBe(NO_SANKEY_PICKED)
  })

  it('has no chord, and an agent changes the amounts by the operation of a Sankey', () => {
    expect(command().keys ?? []).toEqual([])
    expect(agentWayOf(SANKEY_AMOUNTS)).toEqual({ op: 'setSankey' })
  })

  it('is found by its title and by everyday words for the amounts, lit on a bar and greyed with its sentence on a plain shape', () => {
    const found = (typed: string) => paletteRows(allCommands(), typed).find((row) => row.type === 'command' && row.command.id === SANKEY_AMOUNTS)
    select(['Shelf'])
    for (const typed of ['edit the amounts', 'sankey numbers', 'sankey data', 'sankey table', 'sankey sheet', 'sankey figures']) expect(found(typed), typed).toBeDefined()
    expect(command().title).toBe(AMOUNTS_TITLE)
    select(['Bench'])
    expect(found('edit the amounts')).toBeDefined()
    expect(commandUnavailable(SANKEY_AMOUNTS)).toBe(NO_SANKEY_PICKED)
  })
})
