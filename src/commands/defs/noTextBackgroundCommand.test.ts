// @vitest-environment jsdom
import { beforeAll, beforeEach, describe, expect, it } from 'vitest'
import { NO_TEXT_PLATE } from '../../model/colors'
import { createDocument, createEdge, createNode } from '../../model/defaults'
import type { ID } from '../../model/types'
import { useDoc } from '../../store/docStore'
import { useUI } from '../../store/uiStore'
import { NO_TEXT_BACKGROUND } from '../../ui/inspector/lineTextColours'
import { commandMeta, commandUnavailable } from '../meta'
import { allCommands, getCommand, isEnabled, runCommand } from '../registry'
import { registerAllCommands } from './index'
import { reasonOf } from './reasons'

const ID_OF_COMMAND = 'style.noTextBackground'
const LINES: ID[] = ['crate_shelf', 'shelf_van']

const words = (): Array<string | undefined> => LINES.map((id) => useDoc.getState().doc.edges[id].style.textPlate)
const select = (edgeIds: ID[], nodeIds: ID[] = []): void => useUI.getState().select({ nodeIds, edgeIds })
const command = () => getCommand(ID_OF_COMMAND)!
const undoSteps = (): number => useDoc.getState().past.length

beforeAll(() => registerAllCommands())

beforeEach(() => {
  const doc = createDocument('Depot')
  const layerId = doc.layers[0].id
  ;['crate', 'shelf', 'van'].forEach((id, at) => (doc.nodes[id] = createNode({ id, kind: 'box', x: at * 400, z: 0, layerId })))
  doc.edges.crate_shelf = createEdge({ id: 'crate_shelf', source: 'crate', target: 'shelf', label: 'is put on', style: { textBackground: '#224466' } })
  doc.edges.shelf_van = createEdge({ id: 'shelf_van', source: 'shelf', target: 'van', label: 'is loaded into' })
  useDoc.getState().setDocument(doc)
  select([])
})

describe('the command "No text background"', () => {
  it('is in the list once, in the group Style, under the name of the button', () => {
    const found = allCommands().filter((listed) => listed.id === ID_OF_COMMAND || listed.title === NO_TEXT_BACKGROUND)
    expect(found.map((listed) => [listed.id, listed.title, listed.group])).toEqual([[ID_OF_COMMAND, NO_TEXT_BACKGROUND, 'Style']])
  })

  it('has no key of its own', () => {
    expect(command().keys ?? []).toEqual([])
  })

  it('is greyed with no connector selected, by the standing sentence of the commands of a connector', () => {
    expect(isEnabled(command())).toBe(false)
    expect(commandUnavailable(ID_OF_COMMAND)).toBe(reasonOf('style.line.auto'))
    select([], ['crate'])
    expect(isEnabled(command())).toBe(false)
    select(LINES)
    expect(isEnabled(command())).toBe(true)
  })

  it('a run lays the word on every selected connector in one step of Undo, and a second run takes it off; the colour of a plate stays', () => {
    select(LINES)
    const steps = undoSteps()
    expect(runCommand(ID_OF_COMMAND)).toBe(true)
    expect([words(), undoSteps()]).toEqual([[NO_TEXT_PLATE, NO_TEXT_PLATE], steps + 1])
    runCommand(ID_OF_COMMAND)
    expect([words(), undoSteps()]).toEqual([[undefined, undefined], steps + 2])
    expect(useDoc.getState().doc.edges.crate_shelf.style.textBackground).toBe('#224466')
  })

  it.each([
    ['none of the selected connectors says the word', [], false],
    ['one of the two says it', LINES.slice(0, 1), false],
    ['both say it', LINES, true],
  ])('is checked only while every selected connector says the word: %s', (_, saying, checked) => {
    useDoc.getState().updateEdges(saying, { style: { textPlate: NO_TEXT_PLATE } })
    select(LINES)
    expect(command().checked?.() ?? false).toBe(checked)
  })

  it('with the word on one of two selected connectors, a run lays it on both', () => {
    useDoc.getState().updateEdges(LINES.slice(0, 1), { style: { textPlate: NO_TEXT_PLATE } })
    select(LINES)
    runCommand(ID_OF_COMMAND)
    expect(words()).toEqual([NO_TEXT_PLATE, NO_TEXT_PLATE])
  })

  it('its title with its explanation, and with its reason, have room on a row of the list', () => {
    // The reckoning of rowsAndPlacing.test.ts: 492 px, a title at 6.1 px a letter, what stands beside it at 5.05.
    const room = (beside: string): number => NO_TEXT_BACKGROUND.length * 6.1 + beside.length * 5.05
    const hint = commandMeta(ID_OF_COMMAND)?.hint
    expect(typeof hint).toBe('string')
    expect((hint as string).length).toBeLessThanOrEqual(50)
    expect(room(hint as string)).toBeLessThan(492)
    expect(room(commandUnavailable(ID_OF_COMMAND)!)).toBeLessThan(492)
  })
})
