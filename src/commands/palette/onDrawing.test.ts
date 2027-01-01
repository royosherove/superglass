import { afterEach, describe, expect, it } from 'vitest'
import { findElsewhere, findItems } from '../../find/find'
import { indexItems } from '../../find/items'
import { drawingOf, explain, SAID, withInside } from '../../find/testkit'
import { ALL_LISTS_HERE, ALL_OPENS, allOfThem, allOfThemHere, COMMANDS, GO_TO, IN_OTHER_DRAWINGS, INSIDE_SHAPES, MORE_COMMANDS, ON_THIS_DRAWING, rowSays, SHOW_ALL } from '../../find/words'
import { useUI } from '../../store/uiStore'
import { BY_NAME_TITLE } from '../../ui/connectTo/words'
import { splitDefs } from '../meta'
import type { CommandDef } from '../meta'
import { aboutDrawing, askedOf, cannotBeGoneTo, ELSEWHERE_IN_LIST, enterDoes, EXPLAINED, isItemRow, ITEMS_IN_LIST, listsThemHere, ON_DRAWING, placeOf, withItems } from './onDrawing'
import type { ItemsFound, ListRow } from './onDrawing'
import { listed } from './testkit'

/**
 * Who leads in the list of commands where a typing also finds what is on the drawing: each sentence of the rule
 * of ./onDrawing.ts on made commands and a made drawing. The real registry and the real examples are
 * ./onDrawingRows.test.ts.
 */

const run = (): void => {}
const command = (id: string, title: string, more: Partial<CommandDef> = {}): CommandDef => ({ id, title, group: 'View', run, ...more })

const COMMAND_DEFS = [
  command('insert.concept.reviewer', 'Reviewer', { group: 'Insert' }),
  command('run.open', 'Open a recorded run…'),
  command('file.save', 'Save diagram', { keywords: 'store keep' }),
  command('visited.back', 'Go back', { enabled: () => false }),
  command('factory.view.build', 'Go to Build'),
  command('select.byName', BY_NAME_TITLE, { keywords: 'find search' }),
  command('insert.concept.agent', 'AI agent', { group: 'Insert' }),
]

const SHAPES = [
  { id: 'reviewer', concept: 'reviewer', label: 'Reviewer' },
  { id: 'reconcile', concept: 'step', label: 'Reconcile' },
  { id: 'store', concept: 'database', label: 'Data store' },
  { id: 'backlog', concept: 'queue', label: 'Backlog' },
  { id: 'console', concept: 'agent-console', label: 'Agent console' },
  { id: 'anything', concept: 'queue', label: 'Anything goes' },
]

/** What the finder gives the list for a typing on the made drawing; `away`: the shapes that cannot be gone to; `explained`: the words of the explanation a shape shows, by its id. */
function found(typed: string, { afterGoing = false, away = [] as string[], registered = true, shapes = SHAPES, explained = {} as Record<string, string> } = {}): ItemsFound {
  const drawing = drawingOf(shapes)
  for (const [id, words] of Object.entries(explained)) explain(drawing, id, words)
  const { rows, total, named } = findItems(indexItems(drawing, SAID), typed, { limit: ITEMS_IN_LIST, away: (id) => away.includes(id) })
  return { rows: rows.map((one) => ({ type: 'drawing', key: one.item.id, found: one, says: rowSays(one) })), total, named, name: typed, afterGoing, ...(registered ? { dialog: 'select.byName' } : {}) }
}

/** What the finder gives for a typing in the diagram inside “Agent console”, which holds shapes of these names; `limit`: how many it is asked for. */
function inside(typed: string, names: readonly string[], fromInside = false, limit = ELSEWHERE_IN_LIST): NonNullable<ItemsFound['elsewhere']> {
  const drawing = withInside(drawingOf(SHAPES), 'console', 'Inside the console', names.map((label, at) => ({ id: `in${at}`, label })))
  const { rows, total } = findElsewhere(indexItems(drawing, SAID), typed, limit)
  return { rows: rows.map((one) => ({ type: 'drawing', key: one.item.id, found: one, says: rowSays(one) })), total, fromInside }
}

/** A row as a word: a command's id, an item's name, a heading in brackets. */
const say = (row: ListRow): string => (row.type === 'heading' ? `[${row.title}]` : row.type === 'command' ? row.command.id : isItemRow(row) ? row.says.name : row.all)

/** The page's list for a typing on the made commands, as a line of words. */
function page(typed: string, items: ItemsFound = found(typed), defs: readonly CommandDef[] = COMMAND_DEFS): string[] {
  return withItems(listed(splitDefs(defs), typed), items, typed).map(say)
}

afterEach(() => useUI.getState().setAppMode('factory'))

describe('a name on the drawing that was typed with one slip', () => {
  const shapes = [{ id: 'west', concept: 'queue', label: 'West bakery' }, { id: 'east', concept: 'queue', label: 'East bakery' }]
  const defs = [command('insert.concept.bakery', 'Bakery', { group: 'Insert' }), command('insert.concept.agent', 'AI agent', { group: 'Insert' })]
  const BOTH = ['[On this drawing]', 'West bakery', 'East bakery']
  /** The page's list on that drawing. */
  const meant = (typed: string, more: readonly CommandDef[] = defs, items = found(typed, { shapes }), toAddAShape = false) => withItems(listed(splitDefs(more), typed), items, typed, toAddAShape).map(say)

  it('leads over the shape to add that only holds the letters', () => {
    expect(meant('bakry')).toEqual([...BOTH, `[${COMMANDS}]`, 'insert.concept.bakery'])
    for (const typed of ['bakkery', 'bakrey', 'bakwry']) expect(meant(typed), typed).toEqual(BOTH)
  })

  it('stands where it stood where the name is typed right: under the command that says it', () => {
    expect(meant('bakery')).toEqual(['insert.concept.bakery', ...BOTH])
  })

  it('leads over a command with the typed letters inside a word, and stands under every command that says what was typed', () => {
    const inside = command('run.open', 'Open the xbakryx')
    const byKeyword = command('file.save', 'Save diagram', { keywords: 'bakry' })
    expect(meant('bakry', [inside])).toEqual([...BOTH, `[${COMMANDS}]`, 'run.open'])
    expect(meant('bakry', [...defs, byKeyword])).toEqual(['file.save', ...BOTH])
  })

  it('leaves the first row to the shape of that name in a list that was opened to add a shape, and takes it from any other', () => {
    expect(meant('bakry', defs, undefined, true)).toEqual(['insert.concept.bakery', ...BOTH])
    expect(meant('bakry', [command('insert.concept.agent', 'Bank of krypton', { group: 'Insert' })], undefined, true).slice(0, 2)).toEqual(BOTH.slice(0, 2))
  })

  it('stands under the first command where it cannot be gone to', () => {
    expect(meant('bakry', defs, found('bakry', { shapes, away: ['west', 'east'] }))).toEqual(['insert.concept.bakery', ...BOTH])
  })

  it('leads after words that mean going, over the finder’s own command', () => {
    const finder = command('select.byName', BY_NAME_TITLE, { keywords: 'find search bakry' })
    expect(meant('find bakry', [finder], { ...found('bakry', { shapes }), afterGoing: true }).slice(0, 3)).toEqual(BOTH)
  })

  it('leads from inside a shape where the open drawing has no such name', () => {
    const rows = meant('bakry', defs, { ...found('bakry'), elsewhere: inside('bakry', ['Old bakery']) })
    expect(rows).toEqual(['[Inside shapes]', 'Old bakery', `[${COMMANDS}]`, 'insert.concept.bakery'])
  })
})

describe('what the finder is asked for a typing', () => {
  it('the typing, as it was typed', () => {
    expect(askedOf('Reco')).toEqual([{ name: 'Reco', afterGoing: false }])
  })

  it.each(['go to', 'find', 'search', 'locate', 'where is', 'jump to'])('what follows “%s”, and then the typing whole', (going) => {
    expect(askedOf(`${going} the Reviewer`)).toEqual([{ name: 'the reviewer', afterGoing: true }, { name: `${going} the Reviewer`, afterGoing: false }])
  })

  it('the whole typing where nothing follows the words of going: a shape may be called “Search index”', () => {
    expect(askedOf('search ')).toEqual([{ name: 'search ', afterGoing: false }])
    expect(askedOf('finder')).toEqual([{ name: 'finder', afterGoing: false }])
  })
})

describe('who leads: the first command or what is on the drawing', () => {
  it('the list is the list of commands where nothing on the drawing is found', () => {
    expect(page('zzz', found('zzz'))).toEqual(listed(splitDefs(COMMAND_DEFS), 'zzz').map((row) => row.command.id))
  })

  it('a command whose title says the typing as well as the best name leads, and the items stand under that ONE command', () => {
    expect(page('rev').slice(0, 3)).toEqual(['insert.concept.reviewer', '[On this drawing]', 'Reviewer'])
    expect(page('reviewer').slice(0, 3)).toEqual(['insert.concept.reviewer', '[On this drawing]', 'Reviewer'])
  })

  it('the rest of the commands follow under “More commands”, and no heading stands over no rows', () => {
    expect(page('re')).toEqual(['insert.concept.reviewer', '[On this drawing]', 'Reviewer', 'Reconcile', 'Data store', `[${MORE_COMMANDS}]`, 'run.open'])
    expect(page('reviewer')).toEqual(['insert.concept.reviewer', '[On this drawing]', 'Reviewer'])
  })

  it('a name that says the typing better leads, and the commands follow under “Commands”', () => {
    expect(page('reco')).toEqual(['[On this drawing]', 'Reconcile', `[${COMMANDS}]`, 'run.open'])
  })

  it('a command found only by a keyword gives way to a name on the drawing', () => {
    expect(page('store').slice(0, 4)).toEqual(['[On this drawing]', 'Data store', `[${COMMANDS}]`, 'file.save'])
  })

  it('a command that cannot run never keeps the first row from an item that can be gone to', () => {
    expect(page('back').slice(0, 4)).toEqual(['[On this drawing]', 'Backlog', `[${COMMANDS}]`, 'visited.back'])
  })

  it('the items lead only where the first of them can be gone to: else the list is what it was, the items under its first row', () => {
    expect(page('back', found('back', { away: ['backlog'] })).slice(0, 3)).toEqual(['visited.back', '[On this drawing]', 'Backlog'])
  })

  it('after words that mean going, with a name, the finder’s own command never counts; another command still does', () => {
    // The title of the finder's own command begins with “go to anything” as the shape's name begins with “anything”: a tie, and no tie of its own.
    expect(page('go to anything', found('anything', { afterGoing: true })).slice(0, 4)).toEqual(['[On this drawing]', 'Anything goes', `[${COMMANDS}]`, 'select.byName'])
    expect(page('go to b', found('b', { afterGoing: true })).slice(0, 3)).toEqual(['factory.view.build', '[On this drawing]', 'Backlog'])
  })

  it('a word that IS a command to the person typing is the first rung in AI factory, and counts for nothing in Basic', () => {
    expect(page('agent')[0]).toBe('insert.concept.agent')
    useUI.getState().setAppMode('basic')
    expect(page('agent').slice(0, 2)).toEqual(['[On this drawing]', 'Agent console'])
  })

  it('an item leads only from two typed letters on: with ONE letter the first row is the list’s own, runnable or greyed, and the items stand under it', () => {
    const letters = [...'abcdefghijklmnopqrstuvwxyz']
    const lists = letters.map((letter) => ({ letter, page: page(letter), commands: page(letter, found('nothing such')) }))
    const withBoth = lists.filter(({ page, commands }) => commands.length > 0 && page.includes('[On this drawing]'))
    expect(withBoth.length).toBeGreaterThan(10)
    for (const { letter, page, commands } of withBoth) expect([letter, ...page.slice(0, 2)]).toEqual([letter, commands[0], '[On this drawing]'])
    // “b”: “Go back” cannot run and still keeps the first row; “ba” is two letters, and Backlog leads.
    expect(page('b').slice(0, 3)).toEqual(['visited.back', '[On this drawing]', 'Backlog'])
    expect(page('ba').slice(0, 2)).toEqual(['[On this drawing]', 'Backlog'])
    // After words that mean going the typing is longer than its name: “find b” is no typing of one letter.
    expect(page('find b', found('b', { afterGoing: true })).slice(0, 2)).toEqual(['[On this drawing]', 'Backlog'])
  })

  it('one letter and no command at all: the items alone', () => {
    expect(withItems([], found('r'), 'r').map(say).slice(0, 2)).toEqual(['[On this drawing]', 'Reviewer'])
  })

  it('no command at all: the items alone, with no heading over no commands', () => {
    expect(withItems([], found('reconcile'), 'reconcile').map(say)).toEqual(['[On this drawing]', 'Reconcile'])
  })
})

describe('the items in the list', () => {
  const MANY = Array.from({ length: 7 }, (_, at) => ({ id: `q${at}`, concept: 'queue', label: `Queue ${at}` }))

  it('are five at the most; the heading says how many of those found, and a last row opens the dialog with what was typed', () => {
    const rows = withItems([], found('queue', { shapes: MANY }), 'queue')
    expect(rows.map((row) => (row.type === 'heading' ? row.title : row.type === 'drawing' && !isItemRow(row) ? row.all : 'item'))).toEqual(['On this drawing: 5 of 7', 'item', 'item', 'item', 'item', 'item', 'All 7: Go to…'])
    expect(rows[0]).toMatchObject({ type: 'heading', key: ON_DRAWING })
    expect(rows.at(-1)).toMatchObject({ typed: 'queue' })
  })

  it('have no last row where the dialog’s command is not registered (Basic, in this cut)', () => {
    expect(withItems([], found('queue', { shapes: MANY, registered: false }), 'queue')).toHaveLength(6)
  })

  it('say their words in full in the line under the list, and whether Enter goes there', () => {
    const [, item] = withItems([], found('back', { away: ['backlog'] }), 'back')
    expect(item.type === 'drawing' && aboutDrawing(item)).toBe('Backlog · Queue')
    expect(cannotBeGoneTo(item)).toBe(true)
    expect(cannotBeGoneTo(withItems([], found('back'), 'back')[1])).toBe(false)
  })
})

describe('an item found by its explanation alone', () => {
  const explained = { store: 'When a save fails, go back to the quokka and keep the order', backlog: 'Feeds the data store' }

  it('never takes the first row from a command, though only a keyword finds the command', () => {
    expect(page('keep', found('keep', { explained }))).toEqual(['file.save', '[On this drawing]', 'Data store'])
  })

  it('never takes the first row from a command that cannot run: Enter does what it did', () => {
    expect(page('go back', found('go back', { explained })).slice(0, 3)).toEqual(['visited.back', '[On this drawing]', 'Data store'])
  })

  it('is the list where no command is found', () => {
    expect(page('quokka', found('quokka', { explained }))).toEqual(['[On this drawing]', 'Data store'])
  })

  it('stands under a name that holds the typing, which leads as it did', () => {
    expect(page('store', found('store', { explained }))).toEqual(['[On this drawing]', 'Data store', 'Backlog', `[${COMMANDS}]`, 'file.save'])
  })
})

describe('what a typing finds in the document’s other drawings', () => {
  const withInsideFound = (typed: string, names: readonly string[], fromInside = false): string[] => page(typed, { ...found(typed), elsewhere: inside(typed, names, fromInside) })

  it('stands under a heading of its own after the rows of the open drawing, where a name there leads, and after the command that the typing finds by a word’s beginning', () => {
    expect(withInsideFound('reco', ['Reconcile twice'])).toEqual([`[${ON_THIS_DRAWING}]`, 'Reconcile', `[${COMMANDS}]`, 'run.open', `[${INSIDE_SHAPES}]`, 'Reconcile twice'])
  })

  it('stands after the open drawing’s rows where a command leads them, before the rest of the commands', () => {
    expect(withInsideFound('rev', ['Revenue desk']).slice(0, 5)).toEqual(['insert.concept.reviewer', `[${ON_THIS_DRAWING}]`, 'Reviewer', `[${INSIDE_SHAPES}]`, 'Revenue desk'])
  })

  it('never takes the first row from a command: found there alone, it stands under the first command, whether that one can run or not', () => {
    expect(withInsideFound('save', ['Save point'])).toEqual(['file.save', `[${INSIDE_SHAPES}]`, 'Save point'])
    expect(withInsideFound('go back', ['Go back home'])).toEqual(['visited.back', `[${INSIDE_SHAPES}]`, 'Go back home'])
    // Where several commands begin with the typing: under the last of them, each at the row the list of commands gives it.
    const rows = page('go', { rows: [], total: 0, named: 0, name: 'go', afterGoing: false, elsewhere: inside('go', ['Gopher']) })
    expect(rows).toEqual([...page('go', found('nothing such')), `[${INSIDE_SHAPES}]`, 'Gopher'])
    expect(rows).toHaveLength(5)
  })

  it('is the list where neither a command nor a name on the open drawing is found', () => {
    expect(withInsideFound('quokka', ['Quokka pen'])).toEqual([`[${INSIDE_SHAPES}]`, 'Quokka pen'])
  })

  it('says in its heading how many are listed where not all are, and “In other drawings” from a diagram inside', () => {
    expect(withInsideFound('quokka', ['Quokka one', 'Quokka two', 'Quokka three', 'Quokka four'])).toEqual([`[${INSIDE_SHAPES}: 3 of 4]`, 'Quokka one', 'Quokka two', 'Quokka three', allOfThemHere(4)])
    expect(withInsideFound('quokka', ['Quokka pen'], true)[0]).toBe(`[${IN_OTHER_DRAWINGS}]`)
  })
})

describe('the last row under what is found in the other drawings', () => {
  const QUOKKAS = ['Quokka one', 'Quokka two', 'Quokka three', 'Quokka four', 'Quokka five', 'Quokka six', 'Quokka seven']
  /** The list for “quokka” where so many shapes inside are called so; `all`: the finder is asked for every one. */
  const listFor = (count: number, { all = false, fromInside = false, typed = 'quokka' } = {}): ListRow[] =>
    withItems(listed(splitDefs(COMMAND_DEFS), typed), { ...found(typed), elsewhere: inside(typed, QUOKKAS.slice(0, count), fromInside, all ? Infinity : ELSEWHERE_IN_LIST) }, typed)
  const theRow = (rows: readonly ListRow[]) => rows.filter((row) => row.type === 'drawing' && listsThemHere(row))

  it('stands only where more are found than are listed: for four found, and not for three', () => {
    expect(listFor(3).map(say)).toEqual([`[${INSIDE_SHAPES}]`, 'Quokka one', 'Quokka two', 'Quokka three'])
    expect(theRow(listFor(3))).toEqual([])
    expect(listFor(4).map(say)).toEqual([`[${INSIDE_SHAPES}: 3 of 4]`, 'Quokka one', 'Quokka two', 'Quokka three', 'All 4…'])
    expect(theRow(listFor(4))).toHaveLength(1)
  })

  it('says the number that its heading says after “of”, under “In other drawings” as under “Inside shapes”', () => {
    expect(listFor(7).map(say).filter((row) => !row.startsWith('Quokka'))).toEqual([`[${INSIDE_SHAPES}: 3 of 7]`, 'All 7…'])
    expect(listFor(7, { fromInside: true }).map(say).filter((row) => !row.startsWith('Quokka'))).toEqual([`[${IN_OTHER_DRAWINGS}: 3 of 7]`, 'All 7…'])
  })

  it('says in the line under the list that it lists them here, and beside Enter “Show all”; a find and the row that opens the dialog say “Go to”', () => {
    const [row] = theRow(listFor(7))
    expect(row.type === 'drawing' && [aboutDrawing(row), enterDoes(row)]).toEqual([ALL_LISTS_HERE, SHOW_ALL])
    const pens = ['a', 'b', 'c', 'd', 'e', 'f'].map((id) => ({ id, concept: 'step', label: `Quokka pen ${id}` }))
    const both = withItems(listed(splitDefs(COMMAND_DEFS), 'quokka'), { ...found('quokka', { shapes: pens }), elsewhere: inside('quokka', QUOKKAS) }, 'quokka').flatMap((one) => (one.type === 'drawing' ? [one] : []))
    expect(both.filter((one) => !isItemRow(one)).map((one) => [one.key, aboutDrawing(one), enterDoes(one)])).toEqual([
      ['drawing:all', ALL_OPENS, GO_TO],
      ['elsewhere:all', ALL_LISTS_HERE, SHOW_ALL],
    ])
    expect(enterDoes(both.find(isItemRow)!)).toBe(GO_TO)
  })

  it('is gone where every one is listed: they stand in the finder’s order, the three first and unchanged, under the heading with no count', () => {
    const three = listFor(7)
    const every = listFor(7, { all: true })
    expect(every.map(say)).toEqual([`[${INSIDE_SHAPES}]`, ...QUOKKAS])
    expect(every.slice(1, 4).map((row) => [row.key, say(row)])).toEqual(three.slice(1, 4).map((row) => [row.key, say(row)]))
    expect(listFor(7, { all: true, fromInside: true }).map(say)[0]).toBe(`[${IN_OTHER_DRAWINGS}]`)
  })

  it('leaves every row above the block and every command under it where it stood, under the heading it had', () => {
    const names = ['Go quokka', 'Go quokka two', 'Go quokka three', 'Go quokka four', 'Go quokka five']
    const list = (limit: number): string[] => page('go', { rows: [], total: 0, named: 0, name: 'go', afterGoing: false, elsewhere: inside('go', names, false, limit) })
    const [three, every] = [list(ELSEWHERE_IN_LIST), list(Infinity)]
    const [at, under] = [three.indexOf(`[${INSIDE_SHAPES}: 3 of 5]`), three.indexOf('All 5…') + 1]
    expect(at).toBeGreaterThan(0)
    expect(every).toEqual([...three.slice(0, at), `[${INSIDE_SHAPES}]`, ...names, ...three.slice(under)])
  })

  it('hands the highlight to the first find that it added once it is gone; any other row is where its key is', () => {
    const [three, every] = [listFor(7), listFor(7, { all: true })]
    const key = theRow(three)[0].key
    expect([placeOf(three, key), placeOf(every, key)]).toEqual([4, 4])
    expect(every[4]).toMatchObject({ says: { name: 'Quokka four' } })
    expect([placeOf(every, every[2].key), placeOf(every, 'no such row')]).toEqual([2, -1])
  })

  it('hands the highlight to no row where it is gone and nothing was added: three found, or nothing found there', () => {
    const key = theRow(listFor(7))[0].key
    expect([placeOf(listFor(3), key), placeOf(withItems(listed(splitDefs(COMMAND_DEFS), 'rev'), found('rev'), 'rev'), key)]).toEqual([-1, -1])
  })
})

describe('a command that holds the typed letters only scattered', () => {
  // “z-e-b-r-a” stands scattered through the AWS name, as “undo” does through “Rounded box”: a likeness, not what was typed.
  const SCATTERED = [...COMMAND_DEFS, command('insert.concept.aws-bedrock-agentcore-observability', 'Amazon Bedrock AgentCore Observability', { group: 'Insert' })]
  const explained = { store: 'Brings zebra alerts from the billing system' }

  it('gives the first row to a shape whose explanation holds the word: Enter goes to the shape, and the command follows under “Commands”', () => {
    expect(page('zebra', found('zebra', { explained }), SCATTERED)).toEqual([`[${ON_THIS_DRAWING}]`, 'Data store', `[${COMMANDS}]`, 'insert.concept.aws-bedrock-agentcore-observability'])
  })

  it('gives it to a shape of another drawing too, found there alone', () => {
    expect(page('zebra', { ...found('zebra'), elsewhere: inside('zebra', ['Zebra pen']) }, SCATTERED)).toEqual([`[${INSIDE_SHAPES}]`, 'Zebra pen', `[${COMMANDS}]`, 'insert.concept.aws-bedrock-agentcore-observability'])
  })

  it('keeps the first row where the shape cannot be gone to: Enter never lands on a row that does nothing', () => {
    expect(page('zebra', found('zebra', { explained, away: ['store'] }), SCATTERED)).toEqual(['insert.concept.aws-bedrock-agentcore-observability', `[${ON_THIS_DRAWING}]`, 'Data store'])
  })

  it('gives the first row to the shape also in a list that was opened to add a shape: scattered letters name nothing', () => {
    expect(withItems(listed(splitDefs(SCATTERED), 'zebra'), found('zebra', { explained }), 'zebra', true).map(say).slice(0, 2)).toEqual([`[${ON_THIS_DRAWING}]`, 'Data store'])
  })
})

describe('where the finds stand: under the commands that the typing finds by a word’s beginning or whole', () => {
  // Ids of no table of the list: each is found by its own words alone.
  const DEFS = [
    command('made.decision', 'Decision', { group: 'Insert' }),
    command('made.add', 'Add a decision…', { group: 'Edit' }),
    command('made.copy', 'Copy the decisions as text', { group: 'Edit' }),
    command('made.diamond', 'Diamond', { group: 'Insert', keywords: 'decision branch' }),
  ]
  const explained = { store: 'Keeps the decisions of the gate' }
  const elsewhere = inside('decision', ['Decision log'])
  const decisions = (count: number) => Array.from({ length: count }, (_, at) => ({ id: `d${at}`, concept: 'queue', label: `Decision ${at}` }))

  it('the list of commands alone: three say “decision” from a word’s beginning, then one that only a keyword finds', () => {
    expect(page('decision', found('nothing such'), DEFS)).toEqual(['made.decision', 'made.add', 'made.copy', 'made.diamond'])
  })

  it('a command typed by its own word keeps the row the list of commands gives it: the other drawings’ block stands under the last of them, and what only a keyword finds follows under “More commands”', () => {
    expect(page('decision', { ...found('decision'), elsewhere }, DEFS)).toEqual(['made.decision', 'made.add', 'made.copy', `[${INSIDE_SHAPES}]`, 'Decision log', `[${MORE_COMMANDS}]`, 'made.diamond'])
  })

  it('an item that only its explanation finds stands under those commands too, above the other drawings’ block', () => {
    expect(page('decision', { ...found('decision', { explained }), elsewhere }, DEFS)).toEqual([
      ...['made.decision', 'made.add', 'made.copy'],
      ...[`[${ON_THIS_DRAWING}]`, 'Data store', `[${INSIDE_SHAPES}]`, 'Decision log'],
      ...[`[${MORE_COMMANDS}]`, 'made.diamond'],
    ])
  })

  it('the names of the open drawing keep their block under the first command; what only an explanation finds stands lower, under the same words, and each heading says how many of those found it holds', () => {
    const shapes = [...SHAPES, { id: 'desk', concept: 'queue', label: 'Decision desk' }]
    expect(page('decision', found('decision', { shapes, explained }), DEFS)).toEqual([
      ...['made.decision', `[${ON_THIS_DRAWING}: 1 of 2]`, 'Decision desk', `[${MORE_COMMANDS}]`, 'made.add', 'made.copy'],
      ...[`[${ON_THIS_DRAWING}: 1 of 2]`, 'Data store'],
      ...[`[${MORE_COMMANDS}]`, 'made.diamond'],
    ])
  })

  it('a name that leads keeps the first row: the command a word’s beginning finds stands under “Commands”, above what only an explanation finds', () => {
    const shapes = [...SHAPES, { id: 'all', concept: 'queue', label: 'Decisions' }]
    expect(page('decisions', found('decisions', { shapes, explained }), DEFS)).toEqual([`[${ON_THIS_DRAWING}: 1 of 2]`, 'Decisions', `[${COMMANDS}]`, 'made.copy', `[${ON_THIS_DRAWING}: 1 of 2]`, 'Data store'])
  })

  it('the two headings over the open drawing’s rows, and the two over the commands, are told apart by their keys', () => {
    const shapes = [...SHAPES, { id: 'desk', concept: 'queue', label: 'Decision desk' }]
    const keys = withItems(listed(splitDefs(DEFS), 'decision'), found('decision', { shapes, explained }), 'decision').flatMap((row) => (row.type === 'heading' ? [row.key] : []))
    expect(keys).toEqual([ON_DRAWING, 'commands', EXPLAINED, 'more-commands'])
  })

  it('the row “All N” stands in the names’ block only where more NAMES are found than are listed: no row stands there that the names alone would not have', () => {
    const withStore = (count: number) => [...decisions(count), { id: 'store', concept: 'database', label: 'Data store' }]
    // Six names and one explanation: five names, and the row that opens the dialog of all seven.
    expect(page('decision', found('decision', { shapes: withStore(6), explained }), DEFS)).toEqual([
      ...['made.decision', `[${ON_THIS_DRAWING}: 5 of 7]`, 'Decision 0', 'Decision 1', 'Decision 2', 'Decision 3', 'Decision 4', allOfThem(7)],
      ...[`[${MORE_COMMANDS}]`, 'made.add', 'made.copy', 'made.diamond'],
    ])
    // Five names fill the list and only an explanation finds a sixth: the heading says so, and the commands stand where the names alone left them.
    expect(page('decision', found('decision', { shapes: withStore(5), explained }), DEFS)).toEqual([
      ...['made.decision', `[${ON_THIS_DRAWING}: 5 of 6]`, 'Decision 0', 'Decision 1', 'Decision 2', 'Decision 3', 'Decision 4'],
      ...[`[${MORE_COMMANDS}]`, 'made.add', 'made.copy', 'made.diamond'],
    ])
  })

  it('where no name is listed (the names cannot be gone to and what the explanations find fills the list), the row “All N” still stands, under what is listed', () => {
    const all = 'Keeps the decisions of the gate'
    const hidden = decisions(2)
    const rows = page('decision', found('decision', { shapes: [...SHAPES, ...hidden], away: hidden.map((shape) => shape.id), explained: { reviewer: all, reconcile: all, store: all, backlog: all, console: all } }), DEFS)
    expect(rows.slice(3, 10)).toEqual([`[${ON_THIS_DRAWING}: 5 of 7]`, 'Reviewer', 'Reconcile', 'Data store', 'Backlog', 'Agent console', allOfThem(7)])
  })

  it('where explanations find more than the list has room for, the row “All N” stands under them', () => {
    const shapes = [...SHAPES, ...decisions(2)]
    const all = 'Keeps the decisions of the gate'
    const rows = page('decision', found('decision', { shapes, explained: { store: all, backlog: all, console: all, anything: all } }), DEFS)
    expect(rows).toEqual([
      ...['made.decision', `[${ON_THIS_DRAWING}: 2 of 6]`, 'Decision 0', 'Decision 1', `[${MORE_COMMANDS}]`, 'made.add', 'made.copy'],
      ...[`[${ON_THIS_DRAWING}: 3 of 6]`, 'Data store', 'Backlog', 'Agent console', allOfThem(6)],
      ...[`[${MORE_COMMANDS}]`, 'made.diamond'],
    ])
  })
})

describe('a list that was opened to add a shape by its name', () => {
  // The drawing holds a shape named with the very word; the command that lays a new one says the word second.
  const TO_LAY = 'insert.concept.made-up-gateway'
  const defs = [...COMMAND_DEFS, command(TO_LAY, 'Tool gateway', { group: 'Insert' })]
  const shapes = [...SHAPES, { id: 'gateway', concept: 'gateway', label: 'Gateway' }]
  const onPage = (typed: string, toAddAShape: boolean, commands: readonly CommandDef[] = defs): string[] => withItems(listed(splitDefs(commands), typed), found(typed, { shapes }), typed, toAddAShape).map(say)

  it('leads with the shape the typing names, where a name on the drawing says the typing better: Enter lays a new one, and the drawing’s own stands right under it', () => {
    expect(onPage('gateway', true).slice(0, 3)).toEqual([TO_LAY, `[${ON_THIS_DRAWING}]`, 'Gateway'])
  })

  it('opened any other way, the name on the drawing leads as it did', () => {
    expect(onPage('gateway', false).slice(0, 4)).toEqual([`[${ON_THIS_DRAWING}]`, 'Gateway', `[${COMMANDS}]`, TO_LAY])
  })

  it('gives the first row to the name where the first command lays no shape', () => {
    expect(withItems(listed(splitDefs(COMMAND_DEFS), 'reco'), found('reco'), 'reco', true).map(say).slice(0, 2)).toEqual([`[${ON_THIS_DRAWING}]`, 'Reconcile'])
  })

  it('gives it to the name where the shape cannot be laid now: Enter never meets a row that does nothing', () => {
    const waiting = [...COMMAND_DEFS, command(TO_LAY, 'Tool gateway', { group: 'Insert', enabled: () => false })]
    expect(onPage('gateway', true, waiting).slice(0, 2)).toEqual([`[${ON_THIS_DRAWING}]`, 'Gateway'])
  })
})
