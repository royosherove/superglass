// @vitest-environment jsdom
import { beforeAll, beforeEach, describe, expect, it, vi } from 'vitest'
import { registerAllCommands } from '../../commands/defs'
import { resetApp, select, ui } from '../../commands/defs/testkit'
import { paletteRows } from '../../commands/palette/model'
import type { PaletteItem } from '../../commands/palette/model'
import { allCommands, getCommand } from '../../commands/registry'
import { EXPLAIN_TITLES } from '../../model/explanation'
import { useDoc } from '../../store/docStore'
import { EXPLAIN_REMOVE, EXPLAIN_WRITE } from './commands'

vi.mock('../../export', async () => (await import('../../commands/defs/standIns')).exportStandIn())
vi.mock('../../persistence', async () => (await import('../../commands/defs/standIns')).persistenceStandIn())
vi.mock('../../scene/interaction', async () => (await import('../../commands/defs/standIns')).interactionStandIn())

/**
 * The list of commands, asked for an explanation's door in the words a person types. Enter runs the first row,
 * so the row that takes a person's words off an item never leads for words that do not ask for that: the list
 * is read as it is (../../commands/palette), and only the two commands' titles and keywords are held here.
 */

/** What the look at the built app typed with an explained shape selected: none of them asks to remove. */
const NAMES_THE_EXPLANATION = [
  'edit the explanation',
  'edit explanation',
  'edit my explanation',
  'edit this explanation',
  'change explanation',
  'change the explanation',
  'edit comment',
  'edit the comment',
  'edit the note',
  'change the comment',
  'the explanation',
  'explanation',
  'expl',
  'comment',
  'edit the words',
  'rewrite the explanation',
  'update the explanation',
  'open the explanation',
  'write the explanation',
]
/** The same words half typed: with an explanation to edit the door's own title begins so. */
const HALF_TYPED = 'edit the ex'
/** Words of many commands: the door is found, and stands before the row that removes. */
const SAYS_ONLY_THE_VERB = ['edit', 'edit the', 'change', 'change the']
const REMOVES = ['remove the explanation', 'delete the explanation', 'clear the explanation', 'take off the explanation', 'delete the comment', 'erase the note']

const rows = (typed: string): PaletteItem[] => paletteRows(allCommands(), typed).filter((row): row is PaletteItem => row.type === 'command')
const ids = (typed: string): string[] => rows(typed).map((row) => row.command.id)
const titleOf = (id: string): string | undefined => getCommand(id)?.title

/** Shape a shows an explanation and is selected. */
function explainedShapeSelected(): void {
  useDoc.getState().explain(['a'], [], { id: 'x_1', blocks: [{ block: 'text', runs: [{ text: 'Words that took an hour.' }] }] })
  select(['a'])
}

beforeAll(() => registerAllCommands())
beforeEach(() => {
  resetApp()
})

describe.each(['factory', 'basic'] as const)('the list of commands with an explained shape selected, in %s', (interfaceInUse) => {
  beforeEach(() => {
    ui().setAppMode(interfaceInUse)
    explainedShapeSelected()
  })

  it('calls the door what the side panel and the right click call it', () => {
    expect(titleOf(EXPLAIN_WRITE)).toBe(EXPLAIN_TITLES.edit)
  })

  it.each([HALF_TYPED, ...NAMES_THE_EXPLANATION])('puts the door that edits first for "%s"', (typed) => {
    expect(ids(typed)[0]).toBe(EXPLAIN_WRITE)
  })

  it.each([HALF_TYPED, ...NAMES_THE_EXPLANATION, ...SAYS_ONLY_THE_VERB])('never puts the row that removes before the door for "%s"', (typed) => {
    const found = ids(typed)
    expect(found).toContain(EXPLAIN_WRITE)
    expect(found[0]).not.toBe(EXPLAIN_REMOVE)
    if (found.includes(EXPLAIN_REMOVE)) expect(found.indexOf(EXPLAIN_WRITE)).toBeLessThan(found.indexOf(EXPLAIN_REMOVE))
  })

  it.each(REMOVES)('puts the row that removes first for words that ask for it: "%s"', (typed) => {
    expect(ids(typed)[0]).toBe(EXPLAIN_REMOVE)
  })
})

describe('the list of commands with a shape selected that shows no explanation', () => {
  beforeEach(() => select(['a']))

  it('calls the door "Add an explanation…" and puts it first for those words', () => {
    expect(titleOf(EXPLAIN_WRITE)).toBe(EXPLAIN_TITLES.add)
    expect(ids('add an explanation')[0]).toBe(EXPLAIN_WRITE)
  })

  it.each(NAMES_THE_EXPLANATION)('lets nothing run before the door for "%s": a row above it is greyed', (typed) => {
    expect(rows(typed).find((row) => row.enabled)?.command.id).toBe(EXPLAIN_WRITE)
  })
})

describe('the title of the door in the list of commands', () => {
  it('follows what is selected and what it shows', () => {
    select(['a'])
    expect(titleOf(EXPLAIN_WRITE)).toBe(EXPLAIN_TITLES.add)
    useDoc.getState().explain(['a'], [], { id: 'x_1', blocks: [{ block: 'text', runs: [{ text: 'Words.' }] }] })
    expect(titleOf(EXPLAIN_WRITE)).toBe(EXPLAIN_TITLES.edit)
    // One that shows it and one that shows none: what is written replaces, so the door adds.
    select(['a', 'b'])
    expect(titleOf(EXPLAIN_WRITE)).toBe(EXPLAIN_TITLES.add)
    select(['a'])
    useDoc.getState().undo()
    expect(titleOf(EXPLAIN_WRITE)).toBe(EXPLAIN_TITLES.add)
  })
})
