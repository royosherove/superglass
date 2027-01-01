import { hyphensApart, readingsOf } from '../../find/asOneWord'
import { nameKey } from '../../model/shapeFilter'
import { FACTORY_VIEWS, useUI } from '../../store/uiStore'
import { saidInUse } from '../../ui/chrome/leanPlace'
import { FACTORY_VIEW_INFO } from '../../ui/factory/views'
import { commandHint, commandMeta, commandUnavailable } from '../meta'
import { COMMAND_GROUPS, isEnabled, isHeldBack } from '../registry'
import type { Command } from '../registry'
import { aDebuggersWordLeads, aNameAfter, aNameBeforeADescription, aShapeBegunLeads, aWholeWordBeforeLetters, asOneOf, foundHow, foundByPageWords, hasItWhole, inOrder, known, solidOnly, steppedAside, takesAwayOnlyWhereAsked, theSetInUseLeads, theViewsOwnFirst, theWordBeforeWordsAsOne, unsaidBy, whatCanRunFirst, whatRowIs, withoutArticle, withoutQuestion } from './order'
import type { Known } from './order'
import { cutButFor, namedAtOnce, shapesNamed } from './named'
import { isCopiedShapeId } from '../../packs/id'

/**
 * What the command palette lists for a query. Pure apart from asking each command whether it is enabled and
 * checked, and the UI store which interface is in use, so the ranking can be tested without a browser. The
 * order of the rows for what was typed is ./order.ts: every rule stands there, once.
 */

export interface PaletteHeading {
  type: 'heading'
  key: string
  title: string
}

export interface PaletteItem {
  type: 'command'
  /** Unique among the rows (a command can appear twice: under Recent and in its group). */
  key: string
  command: Command
  enabled: boolean
  /** True for a toggle that is on right now. */
  checked: boolean
  hint?: string
  /** True when `hint` says why the command cannot run right now. */
  blocked?: boolean
  swatch?: string
  /** Indices of the characters of the title that matched the query. */
  positions: number[]
  /** The other name or everyday word that found the command, where its title does not show why it is listed ("S3"). */
  also?: string
  /** The name typed after the row's words, where its command asks for one (“reviewer” of “arrow to the reviewer”): the dialog it opens begins with it. */
  name?: string
  /** True where the typed letters stand only scattered through the row's words: a likeness that may be a coincidence, and no reason to stand above what the drawing holds. */
  scattered?: boolean
  /** Set where words of its title typed as one found it: whether the last of them is only begun, or typed to its end. A row that has the word itself stands above it. */
  asOne?: 'begun' | 'whole'
  /** True where what was typed is no word of the row and begins none, nor its initials: the letters stand somewhere in it. A row that has the word whole stands above it. */
  letters?: true
  /** True where what was typed stands in the row whole: in its title, in another name of it, or among the everyday words of its shape. */
  wholeWord?: true
  /** Whose the row's shape is where it is not the app's ("Copied pack"): said right after the title, and never the part of a row that gives way. */
  whose?: string
  /** True when rows of several groups are mixed, so the row names its own group. */
  showGroup: boolean
  /**
   * What the row calls its group: the command's group, or for an AI factory view's own command the name of that
   * view ("Story"), which is where the command runs.
   */
  groupName: string
  /**
   * True for an own command of an AI factory view that is not the open one. Its chord is one of the six the
   * views share, so here it is another command's key or nobody's: the row prints none.
   */
  otherView?: boolean
}

export type PaletteRow = PaletteHeading | PaletteItem

/** With a query, only the best matches are listed. */
export const MAX_RESULTS = 60
/** How many recent commands lead the list while nothing has been typed. */
export const RECENT_SHOWN = 5

/**
 * True in Basic for an own command of an AI factory view. Basic has no views: such a command is two steps away
 * (the interface, then its view), and its row could say only the first. The palette leaves it out there, as
 * the cheat sheet does, so a word such as "what-if" finds in Basic what it found before there were views. The
 * commands every view shares are still found, greyed and saying whose they are, with the ones that go there.
 */
function isOutOfReach(command: Command): boolean {
  return useUI.getState().appMode === 'basic' && commandMeta(command.id)?.view !== undefined
}

/**
 * "Story" for a command of the Story view: the word on the view's tab, from the one table of names
 * (`FACTORY_VIEW_INFO`), never the view's id with a capital, so a view that is renamed is renamed here and its
 * id stays. The command's group for every other command.
 */
function groupNameOf(command: Command): string {
  const view = commandMeta(command.id)?.view
  return view ? FACTORY_VIEW_INFO[view].name : command.group
}

function isChecked(command: Command): boolean {
  try {
    return command.checked?.() === true
  } catch {
    return false
  }
}

/** What every editing command waits for while the stage cannot be seen (the registry holds them all back). */
export const HELD_BACK = 'Not while the stage is being brought back'

/**
 * Why a command cannot run right now. While the input is held the command's own reason is beside the point,
 * and often untrue ("The diagram has no shapes yet" over a diagram of twenty): the hold is the reason.
 */
function whyNot(command: Command): string | undefined {
  return isHeldBack(command) ? HELD_BACK : commandUnavailable(command.id)
}

function item(command: Command, key: string, positions: number[], showGroup: boolean): PaletteItem {
  const row: PaletteItem = {
    type: 'command',
    key,
    command,
    enabled: isEnabled(command),
    checked: isChecked(command),
    positions,
    // A view's own command always says whose it is: every view's commands share the Factory group.
    showGroup: showGroup || commandMeta(command.id)?.view !== undefined,
    groupName: groupNameOf(command),
  }
  // A row that cannot run says what it is waiting for, in place of what it would do.
  const waitingFor = row.enabled ? undefined : whyNot(command)
  const hint = saidInUse(waitingFor ?? commandHint(command.id))
  if (hint) row.hint = hint
  if (waitingFor) row.blocked = true
  const meta = commandMeta(command.id)
  if (meta?.swatch) row.swatch = meta.swatch
  if (meta?.view !== undefined && meta.view !== useUI.getState().factoryView) row.otherView = true
  return row
}

/** The mark a sentence ends in. */
const ENDS = /[.!?…]$/

/** With a full stop, unless it ends in a mark of its own. */
function asSentence(text: string): string {
  return ENDS.test(text) ? text : `${text}.`
}

/**
 * What the line under the list says of a row, in full. A row that can run: its second line, as on the row. A
 * greyed row has room for its reason alone, and a person who looks a command up wants to know what it is: here
 * stand both, what the command does and then what it waits for. A greyed row of a command with no second line:
 * the reason, as on the row. A command that works its second line out anew may say in it what it waits for
 * ("Select a connector first"): that line then stands alone, so that no sentence is said twice.
 */
export function aboutRow(row: PaletteItem): string | undefined {
  const does = row.blocked ? saidInUse(commandHint(row.command.id)) : undefined
  if (!does || !row.hint) return row.hint
  return does.includes(row.hint.replace(ENDS, '')) ? does : `${asSentence(does)} ${asSentence(row.hint)}`
}

/** Everything, for browsing: recent commands first, then every group under its name, in registry order, the concept library last. */
function browseRows(commands: readonly Command[], recent: readonly string[]): PaletteRow[] {
  const rows: PaletteRow[] = []
  const byId = new Map(commands.map((c) => [c.id, c]))
  const recents = recent
    .map((id) => byId.get(id))
    .filter((c): c is Command => !!c)
    .slice(0, RECENT_SHOWN)
  // THE EMPTY LIST NEVER LEADS WITH A ROW THAT CANNOT RUN: what ran last and cannot run now ("Larger interface text" at its largest
  // size) gives way to the next that can: the recent commands that can run stand first, in the order they ran, those that cannot after them. Where none of
  // them can run the list leads with its groups, as with nothing run: the recent ones stand there, each in its own group.
  const ready = recents.filter(isEnabled)
  if (ready.length > 0) {
    rows.push({ type: 'heading', key: 'heading:recent', title: 'Recent' })
    for (const command of [...ready, ...recents.filter((one) => !ready.includes(one))]) rows.push(item(command, `recent:${command.id}`, [], true))
  }
  for (const group of COMMAND_GROUPS) {
    const members = openViewFirst(commands.filter((c) => c.group === group && !isConcept(c)))
    if (members.length === 0) continue
    rows.push({ type: 'heading', key: `heading:${group}`, title: group })
    for (const command of members) rows.push(item(command, command.id, [], false))
  }
  // The concept library is long (one command a concept). Inside Insert it stood between the first group and
  // every other one; here it is still browsable, and the groups are a few page keys apart again.
  const concepts = commands.filter(isConcept)
  if (concepts.length > 0) {
    rows.push({ type: 'heading', key: 'heading:concepts', title: 'Insert a concept' })
    for (const command of concepts) rows.push(item(command, command.id, [], false))
  }
  return rows
}

/**
 * A group's commands as they are browsed: in registry order, but the open AI factory view's own commands before
 * those of the views that are not open (which cannot run until their view is). Those stand in the
 * order of the views, wherever the registry has them: the list is the same from one load to the next.
 */
function openViewFirst(members: Command[]): Command[] {
  const { appMode, factoryView } = useUI.getState()
  const rank = (command: Command): number => {
    const view = commandMeta(command.id)?.view
    if (view === undefined) return 0
    return appMode === 'factory' && view === factoryView ? 1 : 2 + FACTORY_VIEWS.indexOf(view)
  }
  const ranks = members.map(rank)
  if (ranks.every((r) => r === 0)) return members
  return members
    .map((command, index) => ({ command, index }))
    .sort((a, b) => ranks[a.index] - ranks[b.index] || a.index - b.index)
    .map((entry) => entry.command)
}

/** True for the commands that arm a concept of the library. */
function isConcept(command: Command): boolean {
  return whatRowIs(command.id).concept !== undefined
}

/** What a search lists, and how many more it found. */
export interface Searched<Row = PaletteItem> {
  rows: Row[]
  more: number
}

/**
 * The best matches for what was typed, best first: the rules of ./order.ts, in the order they apply. What the
 * list knows of each command is gathered once. The opening words of a question and its end marks are passed over
 * first, so that every rule after it reads the rest (`withoutQuestion`). What was typed finds a command by its own words, or last by an
 * everyday word of its shape; scattered letters give way to a real match; the rows stand by their shelf, their
 * score and the tie-breaks; words of a title typed as one stand under the rows that have the word; a command of the open view keeps the first row from a word that is also said; the
 * first row steps aside where it is said to; a debugger's word typed whole leads with the first command of its row that can run and takes nothing away; in the simple UI, and among rows of scattered letters, a row that cannot run stands after those that can; a row that has what was typed
 * whole stands above those that only have its letters, and a shape whose title has it above the shapes that only what is said about them found; a command
 * that takes something away gives the first row away unless what was typed asks for it; the icon set in use takes the first row from another set where what was typed names no set, read last
 * of the rules of one search; what follows "go to" is a name where no row is found that those
 * words are the own words of; "a" or "an" before a name is left out; and in a list opened to add a shape a command gives the first row to the shape whose name
 * was begun, read after every other rule. A row says the word it was found by, as
 * the last rule left it, carries the name that was typed after its words, and says where only scattered letters found it.
 * `MAX_RESULTS` of them are listed, and behind those every later one whose shape was typed by its whole name.
 * @param toAddAShape true where the list was opened by the key that adds a shape by its name (./openedFor.ts)
 * @param isNamed true for a command whose shape what was typed names whole (./named.ts)
 */
function searchRows(commands: readonly Command[], query: string, toAddAShape: boolean, isNamed: (command: Command) => boolean): Searched {
  const all = commands.map((command) => known(command))
  const foundAs = (one: Known, typed: string) => {
    const how = foundHow(one, typed)
    return how ? [{ ...how, row: item(one.command, one.command.id, how.match.positions, true) }] : []
  }
  const find = (id: string, typed: string) => all.filter((one) => one.command.id === id).flatMap((one) => foundAs(one, typed)).at(0)
  const search = (typed: string) => {
    const found = all.flatMap((one) => foundAs(one, typed))
    const stepped = steppedAside(theViewsOwnFirst(theWordBeforeWordsAsOne(solidOnly(found), typed), found, typed), typed, find)
    const led = takesAwayOnlyWhereAsked(aNameBeforeADescription(aWholeWordBeforeLetters(whatCanRunFirst(aDebuggersWordLeads(stepped, typed), typed), typed), typed), typed)
    return theSetInUseLeads(led, all)
  }
  // The opening words of a question are not part of what is sought (`withoutQuestion` of ./order.ts): read here, once, before every other rule.
  const sought = withoutQuestion(query)
  const listed = withoutArticle(sought, all, (typed) => aNameAfter(typed, search, find))
  const kept = cutButFor(toAddAShape ? aShapeBegunLeads(listed, sought) : listed, MAX_RESULTS, (found) => isNamed(found.row.command))
  const rows = kept.map((found) => {
    const { row, match, also, name } = found
    const asOne = asOneOf(match)
    return { ...row, ...(match.loose ? { scattered: true } : {}), ...(asOne ? { asOne } : {}), ...(unsaidBy(found, sought) === 'letters' ? { letters: true as const } : {}), ...(hasItWhole(found) ? { wholeWord: true as const } : {}), ...(also ? { also } : {}), ...(name ? { name } : {}) }
  })
  return { rows, more: listed.length - kept.length }
}

/** What the whole list finds: its rows, and the shapes that are laid with them. */
export interface PaletteSearched extends Searched<PaletteRow> {
  /** The shapes that only an everyday word finds, in the list that does not read what is meant (`foundByPageWords` of ./order.ts): `withByWords` lays them. */
  byWords: PaletteItem[]
}

/**
 * The rows of a list with the shapes of `byWords`: before its rows of scattered letters, which hold no word that was
 * typed, and under every other row, but for a title whose words are typed as one and only begun ("coder" of "Code review")
 * and, where what was typed is the everyday word whole, for a row that only has its letters.
 * The other rows keep their order, and none goes: a shape that its own scattered
 * letters found as well stands once, where the word puts it.
 */
export function withByWords<Row extends { type: string }>(rows: readonly Row[], byWords: readonly PaletteItem[]): Array<Row | PaletteItem> {
  const laid = new Set(byWords.map((row) => row.command))
  const others = rows.filter((row) => !('command' in row && laid.has(row.command as Command)))
  const firstOf = (givesWay: (row: Row) => boolean): number => (others.some(givesWay) ? others.findIndex(givesWay) : others.length)
  const at = firstOf((row) => ('scattered' in row && row.scattered === true) || ('asOne' in row && row.asOne === 'begun'))
  const aboveLetters = Math.min(at, firstOf((row) => 'letters' in row && row.letters === true))
  const [whole, begun] = [true, false].map((said) => byWords.filter((row) => (row.wholeWord === true) === said))
  return [...others.slice(0, aboveLetters), ...whole, ...others.slice(aboveLetters, at), ...begun, ...others.slice(at)]
}

/** True for a command that adds a shape of a pack a person copied into their workspace (../defs/packs.ts). */
function addsCopiedShape(command: Command): boolean {
  return isCopiedShapeId(whatRowIs(command.id).concept)
}

/** How many shapes of copied packs one search lists. */
const COPIED_SHOWN = 8
/** What a row of a copied pack's shape says of whose the shape is: the app's own words, where no word of a pack stands. */
const FROM_A_COPIED_PACK = 'Copied pack'

/** The row of a command, found by the letters at `positions` of its title; a copied pack's shape says that it comes from a copied pack. */
function foundRow(command: Command, positions: number[]): PaletteItem {
  return addsCopiedShape(command) ? { ...item(command, command.id, positions, false), whose: FROM_A_COPIED_PACK } : item(command, command.id, positions, true)
}

/**
 * The shapes of copied packs that what was typed finds by a real match, the best first, `COPIED_SHOWN` at the
 * most and behind those every later one that was typed by its whole name. They stand behind every row of the
 * list's own, so the list's own rows keep their order for a pack, whatever its shapes are called; each says that
 * it comes from a copied pack.
 */
function copiedShapeRows(commands: readonly Command[], query: string, isNamed: (command: Command) => boolean): Searched {
  const typed = withoutQuestion(query)
  const found = commands
    .flatMap((command) => {
      const how = foundHow(known(command), typed)
      return how && !how.match.loose ? [{ command, how }] : []
    })
    .sort((a, b) => b.how.match.score - a.how.match.score)
  const kept = cutButFor(found, COPIED_SHOWN, ({ command }) => isNamed(command))
  return { rows: kept.map(({ command, how }) => foundRow(command, how.match.positions)), more: found.length - kept.length }
}

/**
 * The rows of a search: the list's own, then the shapes of copied packs. A shape that was typed by its whole name
 * is among them though no word of the typing found it (a label with a sign in it), and stands among the rows the
 * list shows at once (./named.ts).
 */
function foundRows(listed: readonly Command[], query: string, toAddAShape: boolean): Searched {
  const named = shapesNamed(listed, withoutQuestion(query))
  const isNamed = (command: Command): boolean => named.has(command)
  // The list's own rows are made without the shapes of copied packs, as if no pack were there: no rule of ./order.ts reads one.
  const own = searchRows(listed.filter((c) => !addsCopiedShape(c)), query, toAddAShape, isNamed)
  const copied = copiedShapeRows(listed.filter(addsCopiedShape), query, isNamed)
  const found = [...own.rows, ...copied.rows]
  const listedNow = new Set(found.map((row) => row.command))
  const unfound = [...named].filter((command) => !listedNow.has(command))
  const ownFirst = [...unfound.filter((c) => !addsCopiedShape(c)), ...unfound.filter(addsCopiedShape)]
  return { rows: namedAtOnce([...found, ...ownFirst.map((command) => foundRow(command, []))], (row) => isNamed(row.command)), more: own.more + copied.more }
}

/** How many shapes an everyday word lays with a list that has `MAX_RESULTS` rows without them; with a shorter one, as many as those leave room for. */
const BY_WORDS_IN_A_FULL_LIST = 8

/**
 * The shapes that only an everyday word finds, the best first and the app's own before those of copied packs: none that the search found by more than scattered
 * letters, or than words of its title typed as one and only begun.
 */
function rowsByWords(listed: readonly Command[], query: string, found: readonly PaletteItem[]): Searched {
  const typed = withoutQuestion(query)
  const shown = new Set(found.map((row) => row.command))
  const foundWell = new Set(found.filter((row) => !row.scattered && row.asOne !== 'begun').map((row) => row.command))
  const byWords = listed.flatMap((command) => {
    const how = foundWell.has(command) ? null : foundByPageWords(command, typed)
    if (!how) return []
    const found = { ...how, row: foundRow(command, how.match.positions) }
    return [{ ...found, row: { ...found.row, ...(how.also ? { also: how.also } : {}), ...(hasItWhole(found) ? { wholeWord: true as const } : {}) } }]
  })
  const all = [false, true].flatMap((copied) => inOrder(byWords.filter(({ row }) => addsCopiedShape(row.command) === copied), typed)).map(({ row }) => row)
  const rows = all.slice(0, Math.max(BY_WORDS_IN_A_FULL_LIST, MAX_RESULTS - found.length))
  return { rows, more: all.slice(rows.length).filter((row) => !shown.has(row.command)).length }
}

/** What one reading of a typing finds among the commands of the list. */
function searchedAs(listed: readonly Command[], query: string, toAddAShape: boolean): PaletteSearched {
  const { rows, more } = foundRows(listed, query, toAddAShape)
  const byWords = rowsByWords(listed, query, rows)
  return { rows, byWords: byWords.rows, more: more + byWords.more }
}

/** True where a search found something by more than scattered letters. */
const isFoundWell = ({ rows, byWords }: PaletteSearched): boolean => byWords.length > 0 || rows.some((row) => row.type === 'command' && !row.scattered)

/** True where the title of a row has these words one after the other, with blanks or hyphens between them. */
const saysInARow = (row: PaletteRow, words: string): boolean => row.type === 'command' && ` ${hyphensApart(nameKey(row.command.title))}`.includes(` ${nameKey(words)}`)

/**
 * One list of two readings of what was typed: as it is written ("pop-up"), and with its hyphens as breaks between words (`words`: "pop up"). Where only one of
 * them finds something by more than scattered letters, the list is that one's. Where both do, "pop-up" is a word that people write so: the list is what it finds,
 * and under it what has the two words side by side in its title. A row that merely holds each of them somewhere is not what was typed.
 */
function bothReadings(asWritten: PaletteSearched, apart: PaletteSearched, words: string): PaletteSearched {
  if (!isFoundWell(asWritten)) return isFoundWell(apart) || asWritten.rows.length === 0 ? apart : asWritten
  const listed = new Set([...asWritten.rows, ...asWritten.byWords].map((row) => row.key))
  return { ...asWritten, rows: [...asWritten.rows, ...apart.rows.filter((row) => !listed.has(row.key) && saysInARow(row, words))] }
}

/**
 * The rows of the palette, and how many more commands what was typed finds than the list holds. Words typed with hyphens between them find what they find
 * with blanks ("load-balancer" is Load balancer), under what is written with the hyphen itself.
 * @param commands every registered command, in registry order
 * @param recent ids of recently run commands, newest first
 * @param toAddAShape true where the list was opened by the key that adds a shape by its name (./openedFor.ts): the page says so, no other list does
 */
export function paletteSearch(commands: readonly Command[], query: string, recent: readonly string[] = [], toAddAShape = false): PaletteSearched {
  const listed = commands.filter((c) => !c.hidden && !isOutOfReach(c))
  // While nothing is typed the list opens as it does without a pack: a copied pack's shapes are no rows of it.
  if (query.trim() === '') return { rows: browseRows(listed.filter((c) => !addsCopiedShape(c)), recent), byWords: [], more: 0 }
  const [asWritten, apart] = readingsOf(query)
  const found = searchedAs(listed, asWritten, toAddAShape)
  return apart === undefined ? found : bothReadings(found, searchedAs(listed, apart, toAddAShape), apart)
}

/** The rows of the palette alone, for whoever has no line to say how many more there are. */
export function paletteRows(...asked: Parameters<typeof paletteSearch>): PaletteRow[] {
  const { rows, byWords } = paletteSearch(...asked)
  return withByWords(rows, byWords)
}

/**
 * The index of the command row to highlight after moving `step` rows from `from` (headings cannot be
 * highlighted, so the move carries on past them), or -1 when the list has no command.
 */
export function nextCommandIndex<Row extends { type: string }>(rows: readonly Row[], from: number, step: number): number {
  if (rows.length === 0) return -1
  const direction = step >= 0 ? 1 : -1
  const start = Math.max(0, Math.min(rows.length - 1, from + step))
  // Carry on in the direction of travel; at the end of the list, turn back to the last command before it.
  for (let i = start; i >= 0 && i < rows.length; i += direction) {
    if (rows[i].type !== 'heading') return i
  }
  for (let i = start; i >= 0 && i < rows.length; i -= direction) {
    if (rows[i].type !== 'heading') return i
  }
  return -1
}
