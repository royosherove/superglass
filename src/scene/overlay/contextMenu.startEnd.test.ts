// @vitest-environment jsdom
import { afterEach, beforeEach, describe, expect, it } from 'vitest'
import { forgetCommandMeta, splitDefs } from '../../commands/meta'
import { registerCommands, unregisterCommands } from '../../commands/registry'
import { useDoc } from '../../store/docStore'
import { useUI } from '../../store/uiStore'
import { breakpointCommands } from '../../ui/breakpoints/commands'
import { BREAKPOINT, CLEAR_ALL, TO_BREAKPOINT } from '../../ui/breakpoints/ids'
import type { MenuItem } from '../../ui/kit'
import { startEndCommands } from '../../ui/startEnd/commands'
import { END_POINT, START_POINT } from '../../ui/startEnd/ids'
import { buildContextMenu } from './contextMenu'
import { actions, everyWord, rowNamed, rowsUnder } from './menuTestkit'
import { EXPLAIN_AND_PLAY } from './shapeMenuWords'

/**
 * A start point and an end point in the stage's right-click menu: the real commands of src/ui/startEnd, and no
 * other but a breakpoint's (the row under them), on a drawing of a trigger, two shapes it hands work on to, a
 * text and a note. A shape's menu is short at its first level, so the two rows stand one level down, under
 * "Explain and play".
 */

const doc = () => useDoc.getState().doc
const ui = () => useUI.getState()
const AT = { x: 400, y: 300 }
const IDS = [START_POINT, END_POINT, BREAKPOINT, CLEAR_ALL, TO_BREAKPOINT]

/** The words of the rows under "Explain and play", top to bottom: the level the two rows stand at. */
const underExplainAndPlay = (items: MenuItem[]): string[] => actions(rowsUnder(items, EXPLAIN_AND_PLAY)).map((item) => item.label)

let trigger = ''
let a = ''
let b = ''
let text = ''
let note = ''

/** The menu of a right click on shapes: what is right-clicked is selected first, as the stage does. */
function shapeMenu(...ids: string[]): MenuItem[] {
  ui().select({ nodeIds: ids })
  return buildContextMenu({ type: 'node', id: ids[0] }, AT)
}

beforeEach(() => {
  useDoc.getState().newDocument('Test')
  const layer = doc().layers[0].id
  const add = (x: number, more: object = {}): string => useDoc.getState().addNode({ layerId: layer, x, z: 0, ...more })
  trigger = add(0, { concept: 'schedule' })
  a = add(300)
  b = add(600)
  text = add(0, { kind: 'text' })
  note = add(300, { kind: 'note' })
  useDoc.getState().addEdge({ source: trigger, target: a })
  useDoc.getState().addEdge({ source: a, target: b })
  useUI.setState({ appMode: 'factory', factoryView: 'story', selection: { nodeIds: [], edgeIds: [] }, presenting: false, toasts: [] })
  registerCommands(splitDefs([...startEndCommands(), ...breakpointCommands()]))
})

afterEach(() => {
  unregisterCommands(IDS)
  forgetCommandMeta(IDS)
})

describe('a right click on a shape, in AI factory', () => {
  it('keeps “Set start point” with “Set end point” under it one level down, under “Explain and play”, before the breakpoint’s row', () => {
    const names = underExplainAndPlay(shapeMenu(a))
    expect(names.indexOf('Set end point')).toBe(names.indexOf('Set start point') + 1)
    expect(names.indexOf('Set a breakpoint')).toBe(names.indexOf('Set end point') + 1)
    expect(rowNamed(shapeMenu(a), 'Set start point')).toMatchObject({ id: START_POINT, disabled: false })
  })

  it('adds no row to the first level of the menu', () => {
    expect(actions(shapeMenu(a)).some((item) => /(start|end) point/i.test(item.label))).toBe(false)
  })

  it('sets the start point when the row is chosen, says nothing on the page, and the row then reads “Remove start point”', () => {
    rowNamed(shapeMenu(a), 'Set start point')?.onSelect?.()
    expect(doc().nodes[a].startPoint).toBe(true)
    expect(ui().toasts).toEqual([])
    const names = everyWord(shapeMenu(a))
    expect(names).toContain('Remove start point')
    expect(names).toContain('Set end point')
    rowNamed(shapeMenu(a), 'Remove start point')?.onSelect?.()
    expect(doc().nodes[a].startPoint).toBeUndefined()
  })

  it('a shape can be both: the menu then shows “Remove start point” over “Remove end point”', () => {
    rowNamed(shapeMenu(a), 'Set start point')?.onSelect?.()
    rowNamed(shapeMenu(a), 'Set end point')?.onSelect?.()
    const names = underExplainAndPlay(shapeMenu(a))
    expect(names.indexOf('Remove end point')).toBe(names.indexOf('Remove start point') + 1)
  })

  it('reads “Remove start point” on the trigger, a start without being told, and “Remove end point” on the last shape', () => {
    expect(everyWord(shapeMenu(trigger))).toEqual(expect.arrayContaining(['Remove start point', 'Set end point']))
    expect(everyWord(shapeMenu(b))).toEqual(expect.arrayContaining(['Set start point', 'Remove end point']))
  })

  it('says how many where several are selected: it sets while one of them is not one yet', () => {
    expect(everyWord(shapeMenu(trigger, a, b))).toEqual(expect.arrayContaining(['Set start point on 3 shapes', 'Set end point on 3 shapes']))
    rowNamed(shapeMenu(trigger, a, b), 'Set start point on 3 shapes')?.onSelect?.()
    expect(everyWord(shapeMenu(trigger, a, b))).toContain('Remove start point from 3 shapes')
  })

  it('greys both rows on a text and on a note, and says why', () => {
    for (const [id, what] of [
      [text, 'A text'],
      [note, 'A note'],
    ]) {
      const menu = shapeMenu(id)
      expect(rowNamed(menu, 'Set start point')).toMatchObject({ disabled: true, description: `${what} is not a place in a run: mark a shape` })
      expect(rowNamed(menu, 'Set end point')).toMatchObject({ disabled: true })
    }
  })
})

describe('in Basic', () => {
  beforeEach(() => ui().setAppMode('basic'))

  it('the two rows stand under “Explain and play” too, before the breakpoint’s, and set and remove a person’s own word', () => {
    const names = underExplainAndPlay(shapeMenu(a))
    expect(names.indexOf('Set end point')).toBe(names.indexOf('Set start point') + 1)
    expect(names.indexOf('Set a breakpoint')).toBe(names.indexOf('Set end point') + 1)
    rowNamed(shapeMenu(a), 'Set end point')?.onSelect?.()
    expect(doc().nodes[a].endPoint).toBe(true)
    expect(everyWord(shapeMenu(a))).toContain('Remove end point')
  })

  it('reads “Set start point” on the trigger: in Basic only what a person set is one', () => {
    expect(everyWord(shapeMenu(trigger))).toEqual(expect.arrayContaining(['Set start point', 'Set end point']))
  })
})

describe('where a start point has no row', () => {
  it('the canvas’s menu and a connector’s menu have none', () => {
    ui().clearSelection()
    expect(everyWord(buildContextMenu({ type: 'empty' }, AT)).some((name) => /(start|end) point/i.test(name))).toBe(false)
    const edge = Object.keys(doc().edges)[0]
    ui().select({ edgeIds: [edge] })
    expect(everyWord(buildContextMenu({ type: 'edge', id: edge }, AT)).some((name) => /(start|end) point/i.test(name))).toBe(false)
  })
})
