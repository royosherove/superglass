import { asTyped, BY_A_BEGINNING, BY_A_SLIP, BY_EXPLANATION, isNamedWithASlip, nameRung } from '../../find/find'
import type { Found, Rung } from '../../find/find'
import { ALL_LISTS_HERE, ALL_OPENS, allOfThem, allOfThemHere, COMMANDS, elsewhereSays, GO_TO, inFull, MORE_COMMANDS, onThisDrawing, SHOW_ALL } from '../../find/words'
import type { Elsewhere, RowSays } from '../../find/words'
import { leadsOnlyNamed } from '../../model/arrivals'
import { conceptById } from '../../model/defaults'
import { nameKey } from '../../model/shapeFilter'
import { BY_NAME } from '../../ui/connectTo/commands'
import { ALSO_SAID } from './alsoSaid'
import { withByWords } from './model'
import type { PaletteHeading, PaletteItem, PaletteRow } from './model'
import { readsWhatIsMeant, titleRung, whatRowIs, wordingsANameFollows } from './order'

/**
 * WHAT IS ON THE DRAWING, IN THE LIST OF COMMANDS: the rows of the items a typing finds (src/find), and THE ONE
 * RULE OF WHO LEADS, an item or the first command (`withItems`). ./order.ts and ./firstRows.ts speak of the
 * commands and stay whole: the commands are the list's own, in its order, and none is ever taken out. What the
 * page's first row is where a shape holds the typing is held by ./onDrawingRows.ts.
 *
 * THE RULE. The first command leads where it can run and its TITLE says the typing as well as the best item's
 * name or better (the ladder of src/find/find.ts; equal goes to the command, so Enter does what it always did:
 * “rev” still adds a Reviewer). The list is then what it was, and the items stand under that ONE command, one
 * Down away. ELSE, where an item is found that can be gone to, THE ITEMS LEAD and the commands follow: where a
 * name says the typing better (“reco” is the shape “Reconcile”, not “Open a recorded run…”), where no title says
 * it (a command found only by a keyword gives way to a name on the drawing), where the first command cannot run,
 * and after words that mean going with a name (“find workflow”). Going changes no drawing.
 *
 * AND AN ITEM LEADS ONLY FROM TWO TYPED LETTERS ON (`LEADS_FROM`): one letter stands in nearly every name, so
 * a typing of one letter is the list of commands as it was, its first row the first command whether or not it
 * can run, and what the drawing has stands under it, one Down away.
 *
 * AND WHAT ONLY AN EXPLANATION FINDS, AND WHAT IS FOUND IN ANOTHER DRAWING OF THE DOCUMENT, MOVES NO COMMAND THAT A
 * PERSON TYPES BY ITS OWN WORD. A word of somebody's prose is no name and a
 * shape of another drawing is not in sight: they are THE FINDS, each kind under a heading of its own, the open
 * drawing's first. They stand under the last command that the typing finds by a word's beginning or whole
 * (`saidByItsWords`) and never above the first row, able to run or not. So the first row, the names of the open
 * drawing in their block and every such command stand where the list had them before a find was read (“decision”
 * still has “Add a decision…” on its second row); the commands that only a keyword, a second line or scattered
 * letters find follow the finds under “More commands”. Where no command stands between them, the open drawing's
 * names and what its explanations find are one block; and the finds are the first rows only where no command and
 * no name on the open drawing is found.
 *
 * BUT A COMMAND THAT HOLDS THE TYPED LETTERS ONLY SCATTERED KEEPS THE FIRST ROW FROM NOTHING THE
 * DRAWING HOLDS (“zebra”, a word of a shape's explanation, lit an AWS shape whose long name merely has
 * those five letters in that order, and Enter put it in the hand). Such a row is a likeness, not what was typed:
 * what is found on the drawing or inside a shape leads over it where the first thing found can be gone to, and
 * the commands follow under “Commands”.
 *
 * A NAME THAT WAS TYPED WITH ONE SLIP (src/find/oneSlip.ts) STANDS UNDER EVERY COMMAND THAT SAYS WHAT WAS TYPED, AND OVER
 * THOSE THAT ONLY HOLD ITS LETTERS SOMEWHERE (`underWhatSaysIt`): “load balancr” is “West load balancer” of the drawing before
 * it is a new Load balancer. In a list that was opened to add a shape, the shape whose own name was typed so keeps the first row.
 */

/** How many items the list shows at the most. */
export const ITEMS_IN_LIST = 5
/** How many items of the document's other drawings the list shows at the most, until its last row there lists them all. */
export const ELSEWHERE_IN_LIST = 3
/** How many commands stand above the items where a command leads: the first item is one Down away. */
const COMMANDS_ABOVE = 1
/** How many letters a typing has at the least where an item leads. */
export const LEADS_FROM = 2

/** The row of an item of the drawing. */
export interface DrawingItemRow {
  type: 'drawing'
  key: string
  found: Found
  says: RowSays
}

/** The last row under the items where more are found than are listed: it opens the dialog with what was typed. */
export interface AllRow {
  type: 'drawing'
  key: string
  all: string
  /** What the dialog's field begins with. */
  typed: string
}

const ALL_ELSEWHERE = 'elsewhere:all'

/** The last row under the other drawings' items where more are found than are listed: it lists them all, in the same list. */
export interface AllHereRow {
  type: 'drawing'
  key: typeof ALL_ELSEWHERE
  all: string
}

/** A row of the drawing that is gone from: the list closes. */
export type GoingRow = DrawingItemRow | AllRow
export type DrawingRow = GoingRow | AllHereRow
export type ListRow = PaletteRow | DrawingRow

export const isItemRow = (row: DrawingRow): row is DrawingItemRow => 'found' in row

export const listsThemHere = (row: DrawingRow): row is AllHereRow => row.key === ALL_ELSEWHERE

/** True for the row of an item that cannot be gone to: Enter and a click do nothing, as on a greyed command. */
export const cannotBeGoneTo = (row: ListRow | undefined): boolean => row?.type === 'drawing' && isItemRow(row) && row.found.away

/** What a row of the drawing says in the line under the list: its words in full. */
export const aboutDrawing = (row: DrawingRow): string => (isItemRow(row) ? inFull(row.says) : listsThemHere(row) ? ALL_LISTS_HERE : ALL_OPENS)

/** What Enter does to a row of the drawing, beside the key in the list's foot. */
export const enterDoes = (row: DrawingRow): string => (listsThemHere(row) ? SHOW_ALL : GO_TO)

/** What the finder gave for a typing in the document's other drawings. */
export interface FoundElsewhere extends Elsewhere {
  /** The items listed, the best first: `ELSEWHERE_IN_LIST` at the most, or every one where the finder was asked for them all. */
  rows: readonly DrawingItemRow[]
}

/** What the finder gave for a typing, as the list takes it. */
export interface ItemsFound {
  /** The items listed, the best first: `ITEMS_IN_LIST` at the most. */
  rows: readonly DrawingItemRow[]
  /** How many were found in all. */
  total: number
  /** How many of those a name or what the shape is found: what the list had before explanations were read. */
  named: number
  /** What the finder was asked, as it was typed: what the dialog begins with. */
  name: string
  /** True where that is what follows words that mean going (“find workflow”). */
  afterGoing: boolean
  /** The command that opens the dialog of every item found; absent where it is not registered. */
  dialog?: string
  /** What was found in the document's other drawings; absent where nothing was. */
  elsewhere?: FoundElsewhere
}

/**
 * The words that mean going, after which a name follows (“go to”, “find”, “where is”): the list's own, of
 * ./stepsAside.ts, through their one reader. In both interfaces: they are words of the table wherever they are read.
 */
const going = (): readonly string[] => wordingsANameFollows(BY_NAME)

/** One thing the finder can be asked for a typing. */
export interface FinderAsk {
  name: string
  afterGoing: boolean
}

/**
 * What the finder is asked for a typing, in this order, until something is found: what follows words that mean
 * going, then the typing whole (a shape called “Search index” is found by its first word).
 */
export function askedOf(typed: string): FinderAsk[] {
  const said = nameKey(typed)
  const words = going().find((wording) => said.startsWith(`${wording} `))
  const whole = { name: typed, afterGoing: false }
  return words === undefined ? [whole] : [{ name: said.slice(words.length + 1), afterGoing: true }, whole]
}

/** The best of two rungs; null where neither is one. */
const better = (a: Rung | null, b: Rung | null): Rung | null => (a === null || b === null ? (a ?? b) : a < b ? a : b)

/**
 * How well a command's row says a typing, on the ladder: its title (“…” aside), or the word its row says after
 * “also:”, whichever is better; a word of ./alsoSaid.ts typed whole IS the command where the list reads what is
 * meant (“db”, “agent”). A command found only by a keyword, its second line, its group or scattered letters has
 * no rung.
 */
function commandRung(row: PaletteItem, typed: string): Rung | null {
  if (readsWhatIsMeant() && ALSO_SAID[row.command.id]?.some((word) => nameKey(word) === typed)) return 1
  const title = titleRung(row.command, typed)
  return better(title, row.also === undefined ? null : nameRung(nameKey(row.also), typed))
}

/** Whether a row arms a shape that leads only where it is named, by a part of its name: it takes no row from a name on the open drawing that says the typing as well. */
function isAskedByAWordOfItsName({ command }: PaletteItem, typed: string): boolean {
  const shape = whatRowIs(command.id).concept
  return shape !== undefined && leadsOnlyNamed(shape) && ![command.title, conceptById(shape)?.label ?? ''].some((name) => nameKey(name) === typed)
}

/** Whether the first command keeps the first row from the best name on the open drawing. */
function commandLeads(first: PaletteRow | undefined, best: Found, found: ItemsFound, query: string): boolean {
  if (first?.type !== 'command') return false
  if ([...asTyped(query)].length < LEADS_FROM) return true
  if (!first.enabled) return false
  // After words that mean going, with a name, the finder's own command is the items themselves.
  if (found.afterGoing && first.command.id === found.dialog) return false
  const rung = commandRung(first, asTyped(query))
  return rung !== null && (isAskedByAWordOfItsName(first, asTyped(query)) ? rung < best.rung : rung <= best.rung)
}

/** True for a command that the typing finds by a word's beginning or whole: its row says every typed word from the beginning of a word. */
function saidByItsWords(row: PaletteRow, typed: string): boolean {
  if (row.type !== 'command') return false
  const rung = commandRung(row, typed)
  return rung !== null && rung <= BY_A_BEGINNING
}

/** True for an item of the open drawing that a name or what the shape is found: the others, an explanation or words of a name typed as one. */
const isNamed = (row: DrawingItemRow): boolean => row.found.rung < BY_EXPLANATION

const heading = (key: string, title: string): PaletteHeading => ({ type: 'heading', key, title })

/** The keys of the headings over the items: the element says its own (`data-heading`), for the colour and for a test. */
export const ON_DRAWING = 'on-drawing'
/** Over what only an explanation finds on the open drawing, where commands part it from the drawing's names. */
export const EXPLAINED = 'explained'
export const ELSEWHERE = 'elsewhere'

/**
 * Rows of the open drawing's items under their heading, which says how many of those found stand under it; none
 * where there are none.
 * @param all whether the row that opens the dialog of every item found stands last
 */
function onDrawingRows(found: ItemsFound, key: string, rows: readonly DrawingItemRow[], all: boolean): ListRow[] {
  if (rows.length === 0) return []
  return [heading(key, onThisDrawing(rows.length, found.total)), ...rows, ...(all ? [{ type: 'drawing' as const, key: 'drawing:all', all: allOfThem(found.total), typed: found.name }] : [])]
}

/**
 * The rows of the other drawings' items under their heading; none where none is found. Where more are found
 * than are listed, a last row says how many there are and lists them all.
 */
function elsewhereRows({ elsewhere }: ItemsFound): ListRow[] {
  if (!elsewhere) return []
  const all: AllHereRow[] = elsewhere.total > elsewhere.rows.length ? [{ type: 'drawing', key: ALL_ELSEWHERE, all: allOfThemHere(elsewhere.total) }] : []
  return [heading(ELSEWHERE, elsewhereSays(elsewhere, elsewhere.rows.length)), ...elsewhere.rows, ...all]
}

/**
 * Where the row of that key stands in a list; -1 where it does not. The row that lists every item of the other
 * drawings is gone once they are all listed: its place is then the first item that it added, so the highlight
 * stays where it was.
 */
export function placeOf(rows: readonly ListRow[], key: string): number {
  const at = rows.findIndex((row) => row.key === key)
  if (at >= 0 || key !== ALL_ELSEWHERE) return at
  const head = rows.findIndex((row) => row.type === 'heading' && row.key === ELSEWHERE)
  const added = head + 1 + ELSEWHERE_IN_LIST
  return head >= 0 && rows[added]?.type === 'drawing' ? added : -1
}

/**
 * The open drawing's rows: those that stand where the list had its names, and those that stand lower, with the
 * finds. One block where no command parts them. Parted, the names keep the block they had, to the row: the row
 * that opens the dialog stands under them only where more NAMES are found than are listed, else under what the
 * explanations find.
 */
function onTheOpenDrawing(found: ItemsFound, parted: boolean): { here: ListRow[]; lower: ListRow[] } {
  const more = found.total > found.rows.length && found.dialog !== undefined
  if (!parted) return { here: onDrawingRows(found, ON_DRAWING, found.rows, more), lower: [] }
  const names = found.rows.filter(isNamed)
  const allWithNames = more && names.length > 0 && found.named > names.length
  const here = onDrawingRows(found, ON_DRAWING, names, allWithNames)
  const explained = found.rows.filter((row) => !isNamed(row))
  return { here, lower: onDrawingRows(found, here.length > 0 ? EXPLAINED : ON_DRAWING, explained, more && !allWithNames) }
}

/** The keys of the headings over the commands: of the first that a list has, and of the one under the finds where the first stands above them. */
const OVER_COMMANDS = 'commands'
const OVER_MORE_COMMANDS = 'more-commands'

/**
 * A list with a run of commands under it: under a heading of their own where rows of the drawing stand straight
 * above them, “Commands” where no command stands higher.
 */
function withCommands(list: readonly ListRow[], commands: readonly PaletteRow[]): ListRow[] {
  if (commands.length === 0 || list.at(-1)?.type !== 'drawing') return [...list, ...commands]
  const key = list.some((row) => row.type === 'heading' && row.key === OVER_COMMANDS) ? OVER_MORE_COMMANDS : OVER_COMMANDS
  return [...list, heading(key, list.some((row) => row.type === 'command') ? MORE_COMMANDS : COMMANDS), ...commands]
}

/** The list with the shapes that only an everyday word finds (`withByWords` of ./model.ts), under the heading of the commands where they would stand straight under rows of the drawing. */
export function withShapesByWords(list: readonly ListRow[], byWords: readonly PaletteItem[]): ListRow[] {
  return list.at(-1)?.type === 'drawing' && !list.some((row) => row.type === 'command' && row.scattered) ? withCommands(list, byWords) : withByWords(list, byWords)
}

/**
 * Whether what the drawing holds leads over a first command that holds the typed letters only scattered: where
 * the first thing found can be gone to, so that Enter never meets a row that does nothing.
 */
function leadsOverScattered(first: PaletteRow | undefined, found: ItemsFound): boolean {
  if (first?.type !== 'command' || !first.scattered) return false
  return nearestOf(found)?.away === false
}

/** The nearest thing found: of the open drawing, else of the others. */
const nearestOf = (found: ItemsFound): Found | undefined => (found.rows[0] ?? found.elsewhere?.rows[0])?.found

/**
 * How many commands stand over names that were typed with a slip: down to the last that holds what was typed by more than
 * letters somewhere in it. After words that mean going, the finder's own command is the names themselves.
 */
function underWhatSaysIt(rows: readonly PaletteRow[], { afterGoing, dialog }: ItemsFound): number {
  return rows.findLastIndex((row) => row.type === 'command' && !row.scattered && !row.letters && !(afterGoing && row.command.id === dialog)) + 1
}

/** Whether the first command lays the shape whose name was typed with a slip. */
function laysWhatWasMeant(first: PaletteRow | undefined, typed: string): boolean {
  return first?.type === 'command' && first.enabled && whatRowIs(first.command.id).kind !== 'command' && isNamedWithASlip(nameKey(first.command.title), typed)
}

/**
 * The list where a name was typed with a slip: nothing of the document was found as it was typed.
 * @param toAddAShape true where the list was opened by the key that adds a shape by its name
 */
function withNamesMeant(rows: readonly PaletteRow[], found: ItemsFound, typed: string, toAddAShape: boolean): ListRow[] {
  const keepsTheFirst = nearestOf(found)?.away === true || (toAddAShape && laysWhatWasMeant(rows[0], typed))
  const above = Math.max(keepsTheFirst ? COMMANDS_ABOVE : 0, underWhatSaysIt(rows, found))
  const { here } = onTheOpenDrawing(found, false)
  return withCommands([...rows.slice(0, above), ...here, ...elsewhereRows(found)], rows.slice(above))
}

/**
 * Whether the first command lays the shape that was typed: it arms a shape, can run, and its own words say the typing. In a list that was opened to add a
 * shape (./openedFor.ts) such a row keeps the first row from a name on the drawing that says the typing better: Enter lays a new shape, also on a drawing that
 * holds one of that name, and the drawing's own stand right under it.
 */
function laysWhatWasTyped(first: PaletteRow | undefined, typed: string): boolean {
  return first?.type === 'command' && first.enabled && whatRowIs(first.command.id).kind !== 'command' && saidByItsWords(first, typed)
}

/**
 * The list for a typing: the commands as ./model.ts gives them, with the items found on the drawing.
 * @param rows the list of commands for `query`
 * @param found what the finder gave for `query`
 * @param toAddAShape true where the list was opened by the key that adds a shape by its name
 */
export function withItems(rows: readonly PaletteRow[], found: ItemsFound, query: string, toAddAShape = false): ListRow[] {
  if (found.rows.length === 0 && !found.elsewhere) return [...rows]
  const best = found.rows.find(isNamed)?.found
  const typed = asTyped(query)
  if (nearestOf(found)?.rung === BY_A_SLIP) return withNamesMeant(rows, found, typed, toAddAShape)
  // Those that cannot be gone to are listed last: the names lead only where the first of them can be gone to.
  const namesLead = best !== undefined && !best.away && !commandLeads(rows[0], best, found, query) && !(toAddAShape && laysWhatWasTyped(rows[0], typed))
  const above = namesLead || leadsOverScattered(rows[0], found) ? 0 : COMMANDS_ABOVE
  const byItsWords = Math.max(above, rows.findLastIndex((row) => saidByItsWords(row, typed)) + 1)
  const { here, lower } = onTheOpenDrawing(found, byItsWords > above)
  const upToTheFinds = withCommands([...rows.slice(0, above), ...here], rows.slice(above, byItsWords))
  return withCommands([...upToTheFinds, ...lower, ...elsewhereRows(found)], rows.slice(byItsWords))
}
