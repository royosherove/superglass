// @vitest-environment jsdom
import { afterEach, beforeAll, describe, expect, it, vi } from 'vitest'
import { createNode } from '../../model/defaults'
import type { NewNodeInput } from '../../model/defaults'
import { useDoc } from '../../store/docStore'
import { chooseShell } from '../../store/shellChoice'
import type { Shell } from '../../store/shellChoice'
import { INKS_TITLES } from '../../ui/look/words'
import { registerEveryCommand } from '../defs/everyCommand'
import { select } from '../defs/testkit'
import type { ListState } from './firstRows'
import { enter, offered } from './tableStates'
import { listed } from './testkit'

/*
 * THE TWO ROWS OF THE COLOURS OF A LABEL IN THEIR ORDER. "Colours: By kind" lays the colours and "Colours: One" takes them off. A typing that reads the same
 * letters of both (the beginning their titles share, a word both are found by) lists By kind above One, though its title is the longer one: Enter then lays the
 * colours. A typing that goes on into the name of One leads with One. Walked on the real registry, in the classic and the simple UI, in AI factory and in Basic.
 * Every word on the stage is of a made-up bakery.
 */

vi.mock('../../export', async () => (await import('../defs/standIns')).exportStandIn())
vi.mock('../../persistence', async () => (await import('../defs/standIns')).persistenceStandIn())
vi.mock('../../scene/interaction', async () => (await import('../defs/standIns')).interactionStandIn())

beforeAll(async () => {
  await registerEveryCommand()
}, 240_000)

// The choice of interface outlives a test: every other file of the folder reads the classic UI's list.
afterEach(() => chooseShell('full'))

const BY_KIND = 'look.inks.shell'
const ONE = 'look.inks.none'
const STATES: readonly [Shell, ListState][] = [
  ['full', 'B0'],
  ['full', 'BASIC'],
  ['lean', 'B0'],
  ['lean', 'BASIC'],
]

/** What is selected, each with the rows that can run there. */
const SELECTED = {
  nothing: undefined,
  'a note in the monospace font': { kind: 'note', label: 'two trays\nof rye', style: { font: 'mono' } },
  'a note that shows the colours': { kind: 'note', label: '$ bake rye\n12 loaves', style: { font: 'mono', inks: 'shell' } },
  'a box whose file said the colours': { kind: 'box', label: 'Till\nopen', style: { inks: 'shell' } },
} as const satisfies Record<string, Omit<NewNodeInput, 'layerId'> | undefined>
type Selected = keyof typeof SELECTED
const BOTH_OR_NEITHER_CAN_RUN: readonly Selected[] = ['nothing', 'a note in the monospace font', 'a note that shows the colours']

const beginnings = (text: string): string[] => Array.from({ length: text.length }, (_, end) => text.slice(0, end + 1)).filter((begun) => begun.trim() === begun)
/** The beginning the two titles share, letter by letter, and the words both rows are found by, alone and after the titles' first word. */
const SHARED_BEGINNING = INKS_TITLES.byKind.slice(0, INKS_TITLES.byKind.indexOf(':') + 1).toLowerCase()
const READ_ALIKE: readonly string[] = [...beginnings(SHARED_BEGINNING), ...['inks', 'ink', 'syntax'].flatMap((word) => [...beginnings(word), `${SHARED_BEGINNING.slice(0, -1)} ${word}`])]
/** Typings that go on into the name of One. */
const NAME_ONE: readonly string[] = [`${SHARED_BEGINNING} o`, `${SHARED_BEGINNING} on`, INKS_TITLES.one.toLowerCase(), `${SHARED_BEGINNING.slice(0, -1)} one`]

function stage(shell: Shell, state: ListState, selected: Selected): void {
  enter(state)
  chooseShell(shell)
  const fields = SELECTED[selected]
  if (fields === undefined) return
  const doc = useDoc.getState().doc
  useDoc.setState({ doc: { ...doc, nodes: { ...doc.nodes, bakery: createNode({ id: 'bakery', layerId: doc.layers[0].id, ...fields }) } } })
  select(['bakery'])
}

/** The places of the two rows in the list for a typing, where it finds both. */
function places(typed: string): [byKind: number, one: number] | undefined {
  const rows = listed(offered(), typed)
  const at = (id: string) => rows.findIndex((row) => row.command.id === id)
  return at(BY_KIND) >= 0 && at(ONE) >= 0 ? [at(BY_KIND), at(ONE)] : undefined
}

/** The typings of a list that find both rows with One above By kind. */
const oneAbove = (typings: readonly string[]): string[] => typings.filter((typed) => { const found = places(typed); return found !== undefined && found[1] < found[0] })
const findBoth = (typings: readonly string[]): string[] => typings.filter((typed) => places(typed) !== undefined)

describe.each(STATES)('the rows Colours: By kind and Colours: One in the list of commands (%s, %s)', (shell, state) => {
  it.each(BOTH_OR_NEITHER_CAN_RUN)('with %s selected, By kind stands above One for every typing that reads the same letters of both', (selected) => {
    stage(shell, state, selected)
    expect(findBoth(READ_ALIKE)).toEqual(expect.arrayContaining(['colours', 'colours:', 'inks', 'syntax']))
    expect(oneAbove(READ_ALIKE)).toEqual([])
  })

  it('a typing that goes on into the name of One lists One above By kind', () => {
    stage(shell, state, 'a note in the monospace font')
    expect(oneAbove(NAME_ONE)).toEqual(findBoth(NAME_ONE))
    expect(listed(offered(), INKS_TITLES.one.toLowerCase())[0].command.id).toBe(ONE)
  })

  it('where only One can run it stands above By kind, which is greyed', () => {
    stage(shell, state, 'a box whose file said the colours')
    const rows = listed(offered(), SHARED_BEGINNING)
    expect(rows.slice(0, 2).map((row) => [row.command.id, row.enabled])).toEqual([[ONE, true], [BY_KIND, false]])
  })
})
