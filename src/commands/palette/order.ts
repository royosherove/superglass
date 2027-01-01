import { startsWord } from '../../find/asOneWord'
import { asTyped, BY_A_BEGINNING, nameRung } from '../../find/find'
import type { Rung } from '../../find/find'
import { conceptById, KINDS } from '../../model/defaults'
import { aWholeLabelLeads, PRODUCT_SHAPES } from '../../model/productShapes'
import { isPluralOfAName, shortNamesOf } from '../../model/shapeNameWords'
import type { ShapeKind } from '../../model/types'
import { leanInUse } from '../../store/shellChoice'
import { useUI } from '../../store/uiStore'
import { everydayWords } from '../../ui/rail/library'
import { isSetCommand } from '../defs/themes'
import { fold, matchQuery, matchWord, SCORE_EXACT, typedAsOneAt, typedWords } from '../fuzzy'
import type { QueryMatch, SearchField, WordFound } from '../fuzzy'
import { inFactory } from '../interface'
import { commandHint, commandMeta } from '../meta'
import { oldTitlesOf } from '../oldTitles'
import type { Command } from '../registry'
import { A_DEBUGGERS_WORDS, ALSO_ASKED, ALSO_SAID, ASKED_IN_BASIC_TOO, ASKED_WHILE_TICKED } from './alsoSaid'
import { STANDS_BEHIND, STEPS_ASIDE, THE_ROW_UNDER_IT } from './stepsAside'
import type { StepsAside } from './stepsAside'

/**
 * The order of the list of commands for what was typed: every rule once, with its reason. `searchRows` of
 * ./model.ts reads them in the order they apply. Three tables stand beside it, each plain words: ./alsoSaid.ts
 * (the words that are a command to the person typing), ./stepsAside.ts (the pairs) and ./firstRows.ts (what must
 * come first: what the rules are held to). They speak of the COMMANDS: what a typing finds on the drawing, and
 * whether an item of it or the first command leads the page's list, is ./onDrawing.ts.
 *
 * The first row is the product: a person who knows no shortcut types what they want and presses Enter, and the
 * shape picked lands joined to the one in hand. So the rules say what a row IS and what a person means by a word,
 * and never move a score: what was typed decides (../fuzzy.ts), and what was used last moves no row, so the same
 * words give the same first row every time on a drawing as it stands, and a demonstration can be rehearsed.
 */

/**
 * Where the list reads what a person means: the words of ./alsoSaid.ts, the everyday words of a shape, and the
 * rules that know what a row is (a shape before Basic's outline, a service typed by its name, a row that steps
 * aside, "a person" for "person"). In AI factory, and in Basic where the simple UI is in use: a new drawing of the simple UI opens in Basic, and a person types
 * there what they would type in AI factory ("s3" for the service of AWS). In the classic UI Basic's list is, to the row, what it was before them, and
 * the shapes that only an everyday word finds are laid with it (`foundByPageWords`).
 * THE ONE CONDITION: every one of those asks here, so it is turned here.
 */
export function readsWhatIsMeant(): boolean {
  return inFactory() || leanInUse()
}

// What a row is.

export interface RowIs {
  /** A service of AWS, a shape of the catalogue, one of Basic's outlines, or any other command. */
  kind: 'aws' | 'catalogue' | 'outline' | 'command'
  /** The concept the row arms: of a shape of the catalogue and of a service of AWS. */
  concept?: string
  /** The outline the row arms: of one of Basic's outlines. */
  outline?: ShapeKind
  /** True for a resource icon of AWS (a bucket, a Lambda function): of kind 'aws', and it stands last (`shelfOf`). */
  resource?: true
  /** True for the command that draws the drawing in an icon set (../defs/themes.ts): of kind 'command', and one of them is ticked (`theSetInUseLeads`). */
  iconSet?: true
}

const ARMS_CONCEPT = 'insert.concept.'
const ARMS_OUTLINE = 'insert.'
/** The set of AWS (defs/insert.ts). "AWS context" is the catalogue's own, though its id begins as theirs do. */
const OF_AWS = /^aws-(?!context$)/
/** AWS's resource icons among them (src/model/awsResources.ts). */
const OF_AWS_RESOURCES = /^aws-res-/

/** What a row is, by its command's id: the one place that reads an id. */
export function whatRowIs(id: string): RowIs {
  if (id.startsWith(ARMS_CONCEPT)) return keptRowOfShape(id)
  const outline = id.startsWith(ARMS_OUTLINE) ? id.slice(ARMS_OUTLINE.length) : ''
  if (isOutline(outline)) return { kind: 'outline', outline }
  return isSetCommand(id) ? { kind: 'command', iconSet: true } : { kind: 'command' }
}

/** What the row of a shape's command is, read from the concept that its id names. */
function rowOfShape(concept: string): RowIs {
  if (OF_AWS_RESOURCES.test(concept)) return { kind: 'aws', concept, resource: true }
  return { kind: OF_AWS.test(concept) ? 'aws' : 'catalogue', concept }
}

/** What the command of each shape is, by its id. Every caller is handed the one answer, so it is frozen. */
const SHAPE_ROWS = new Map<string, Readonly<RowIs>>()

/**
 * What the row of a shape's command is. The id alone says it, so it is read once and kept: the list asks at every key, for every command.
 * What any other row is depends on what there is right now, and is asked each time.
 */
function keptRowOfShape(id: string): Readonly<RowIs> {
  let is = SHAPE_ROWS.get(id)
  if (is === undefined) {
    is = Object.freeze(rowOfShape(id.slice(ARMS_CONCEPT.length)))
    SHAPE_ROWS.set(id, is)
  }
  return is
}

function isOutline(name: string): name is ShapeKind {
  return Object.hasOwn(KINDS, name)
}

// What a command is found by.

/** How much a match in each field counts, relative to the title. */
const AS_THE_TITLE = 1
const HINT_WEIGHT = 0.55
const KEYWORD_WEIGHT = 0.6
const GROUP_WEIGHT = 0.5

/** Where each of a command's own words stands among its fields (`foundBy` lays them there): the names come after the group. */
const TITLE = 0
const HINT = 1
const KEYWORDS = 2
const GROUP = 3
const FIRST_NAME = GROUP + 1

interface FoundBy {
  /** The command's own words: its title, second line, keywords and group, then every other name it goes by. */
  own: SearchField[]
  /** The names it goes by, as they are written: their fields stand in this order from `FIRST_NAME` on. */
  names: readonly string[]
  /** How many of `names`, the last ones, are words of ./alsoSaid.ts. */
  alsoSaid: number
  /** What a person asks for it by (`ALSO_ASKED` of ./alsoSaid.ts). No name of it and no field: each counts where it is the whole typing (`askedWhole`). */
  asked: readonly string[]
  /** The wordings of a debugger's words that mean it (`A_DEBUGGERS_WORDS` of ./alsoSaid.ts): each counts where it is the whole typing, as what it is asked by does, but not as a word that is also said. */
  debuggers: readonly string[]
  /** The everyday words of the shape the command arms, where it has some: asked last. */
  everyday?: SearchField
}

/**
 * What a command is found by. Three tables of other names, each with its own reason, and this one reader: the
 * names its definition gives it (`meta.names`), the titles it had before it was renamed (../oldTitles.ts) and,
 * where the list reads what is meant, the words of ./alsoSaid.ts. What people call the shape that it arms for short
 * is a name of it too (`namesForShort`). The everyday words of a shape (“backlog” for a
 * work queue) are the rail's own table: asked by the concept the row arms, so no word is written a second time
 * and no keyword string grows. Where the list does not read what is meant they are asked apart (`foundByPageWords`).
 */
function foundBy(command: Command, is: RowIs, withAlsoSaid: boolean): FoundBy {
  const meant = readsWhatIsMeant()
  const alsoSaid = meant && withAlsoSaid ? (ALSO_SAID[command.id] ?? []) : []
  // Where the list reads what is meant, every wording; in Basic the few that say so (`ASKED_IN_BASIC_TOO`). WHILE THE COMMAND IS TICKED, also the wordings that ask
  // for what its switch then does (`ASKED_WHILE_TICKED`: “mute” is the microphone's command only while it listens): asked here, at every key, as the second line is.
  const whileTicked = command.checked?.() === true ? (ASKED_WHILE_TICKED[command.id] ?? []) : []
  const asked = withAlsoSaid ? [...(ALSO_ASKED[command.id] ?? []), ...whileTicked].filter((wording) => meant || ASKED_IN_BASIC_TOO.includes(wording)) : []
  const debuggers = meant && withAlsoSaid ? A_DEBUGGERS_WORDS.flatMap((row) => (row.means.includes(command.id) ? row.said : [])) : []
  const names = [...(commandMeta(command.id)?.names ?? []), ...namesForShort(is), ...alsoSaid]
  const own: SearchField[] = []
  own[TITLE] = { text: command.title, weight: AS_THE_TITLE }
  own[HINT] = { text: commandHint(command.id) ?? '', weight: HINT_WEIGHT, wordStartsOnly: true }
  own[KEYWORDS] = { text: command.keywords ?? '', weight: KEYWORD_WEIGHT, wordStartsOnly: true }
  own[GROUP] = { text: command.group, weight: GROUP_WEIGHT, wordStartsOnly: true }
  // From `FIRST_NAME` on. A name the command goes by, typed out whole, is as good as its title typed out whole.
  own.push(...names.map((name) => ({ text: name, weight: AS_THE_TITLE, wholeOnly: true })))
  // A title the command had before it was renamed finds it as its title does.
  own.push(...oldTitlesOf(command.id).map((title) => ({ text: title, weight: AS_THE_TITLE })))
  const everyday = meant ? everydayField(is) : undefined
  const by = { own, names, alsoSaid: alsoSaid.length, asked, debuggers }
  return everyday ? { ...by, everyday } : by
}

/** What people call the shape that a row arms for short (`shortNamesOf`): “hub” is GitHub. */
function namesForShort({ concept }: RowIs): string[] {
  const spec = concept === undefined ? undefined : conceptById(concept)
  return spec ? shortNamesOf(spec) : []
}

/** The everyday words of the shape that a row arms, as a field: undefined where it has none. A word found by its start counts, as in the keywords. */
function everydayField({ concept }: RowIs): SearchField | undefined {
  const words = concept === undefined ? '' : everydayWords(concept)
  return words === '' ? undefined : { text: words, weight: KEYWORD_WEIGHT, wordStartsOnly: true }
}

/** What the list knows of a command before anything is matched: what its row is and what it is found by. */
export interface Known {
  command: Command
  is: RowIs
  by: FoundBy
}

/**
 * What the list knows of a command. `searchRows` of ./model.ts gathers it once for each key, whatever the rules
 * then ask: a typing is matched against it up to twice (the article), and never gathered twice.
 * @param withAlsoSaid false for the command as it is found without the words of ./alsoSaid.ts
 */
export function known(command: Command, withAlsoSaid = true): Known {
  const is = whatRowIs(command.id)
  return { command, is, by: foundBy(command, is, withAlsoSaid) }
}

/** How what was typed found a command. */
export interface How {
  match: QueryMatch
  /** True when only an everyday word of its shape found it: its own words did not, or by scattered letters alone. */
  everyday: boolean
  /** True when what was typed is the command's title or another name of it, whole. */
  typedWhole: boolean
  /** True when a word of ./alsoSaid.ts counted for it: without that word it is found another way, or not at all. */
  alsoSaid: boolean
  is: RowIs
  /** The other name or everyday word that found it, where its title does not show why it is listed. */
  also?: string
}

/**
 * Typed whole: one word that is the title or another name (the match's full score, read before any penalty: a
 * greyed row stands a point lower in the sort); several words, the title letter for letter as the list compares.
 */
function isTypedWhole(match: QueryMatch, command: Command, typed: string): boolean {
  const words = typedWords(typed)
  return words.length === 1 ? match.score === SCORE_EXACT : fold(command.title) === fold(words.join(' '))
}

/** True when a word of what was typed is found in the field: only then can asking the field as well answer anything new. */
function hasAWordOf(typed: string, field: SearchField): boolean {
  return typedWords(typed).some((word) => matchQuery(word, [field]) !== null)
}

/** True when a word of ./alsoSaid.ts counted for a typed word: they are the last of the command's names. */
function countedAlsoSaid(match: QueryMatch, by: FoundBy): boolean {
  const after = FIRST_NAME + by.names.length
  return (match.words ?? []).some((found) => found.field >= after - by.alsoSaid && found.field < after)
}

/**
 * What was typed decides: how it found a command. Where the typing is, whole, what a person asks for the command
 * by (`askedWhole`), that; else by every word the command is found by (`foundByItsWords`).
 */
export function foundHow(one: Known, typed: string): How | null {
  return askedWhole(one, typed) ?? foundByItsWords(one, typed)
}

/**
 * “get help” is Tutorials, “open a file” is Open diagram: a wording of `ALSO_ASKED` (./alsoSaid.ts) that is the
 * WHOLE typing finds its command as its title typed whole would, and the row says the wording where its title
 * does not show it. It is asked of the typing whole and of nothing else: no word of the wording and no beginning
 * of it finds the command, so a wording changes the list of no typing but itself. It counts as a word that is
 * also said: a command of the open view that holds the words whole keeps the first row (`theViewsOwnFirst`).
 *
 * A DEBUGGER'S WORD (`A_DEBUGGERS_WORDS`) finds the commands of its row the same way, with two differences. It is NOT a word that is also said: the open view's
 * own command takes no row from it (“step out” in Story is “Next step”, not the command that deletes a step). And it finds no command WHILE THAT COMMAND TAKES
 * SOMETHING AWAY (`takesAway`): “debug” is no word for clearing a breakpoint, though it is one for setting it.
 */
function askedWhole({ command, is, by }: Known, typed: string): How | undefined {
  if (by.asked.length === 0 && by.debuggers.length === 0) return undefined
  const said = asSaid(typed)
  const isSaid = (words: string) => fold(words) === said
  const asked = by.asked.find(isSaid)
  const wording = asked ?? by.debuggers.find(isSaid)
  if (wording === undefined || (asked === undefined && takesAway(command))) return undefined
  const match: QueryMatch = { score: SCORE_EXACT, positions: [], loose: false, midWord: false, words: typedWords(typed).map(() => ({ field: TITLE, whole: true, begins: true })) }
  return { match, everyday: false, typedWhole: true, alsoSaid: asked !== undefined, is, also: titleShows(command.title, wording) ? undefined : wording }
}

/** How many texts `cutAtMarks` keeps the words of: where it holds so many it is emptied, and begins anew. */
export const MOST_TEXTS_KEPT = 5000
/** The longest text whose words are kept, in letters: about twice the longest text a resource icon is found by. A longer one is cut each time. */
export const LONGEST_TEXT_KEPT = 1000
/** The words of each text that was cut, by the text. Every caller is handed the one list, so it is frozen. */
const CUT_AT_MARKS = new Map<string, readonly string[]>()

/**
 * The words of a text as a resource icon is found by them, cut at every mark: “AWS IoT: Sensor” and “aws iot: sen” are cut alike.
 * The text alone says its words, so a text is cut once and its words are kept: the list asks at every key, for every resource icon, and what was typed is the same
 * text for each of them.
 */
function cutAtMarks(text: string): readonly string[] {
  const kept = CUT_AT_MARKS.get(text)
  if (kept !== undefined) return kept
  const words = Object.freeze(fold(text).split(/[^a-z0-9]+/).filter(Boolean))
  if (text.length > LONGEST_TEXT_KEPT) return words
  if (CUT_AT_MARKS.size >= MOST_TEXTS_KEPT) CUT_AT_MARKS.clear()
  CUT_AT_MARKS.set(text, words)
  return words
}

/**
 * True when every word typed begins a word of the row's title, second line or keywords. A resource icon of AWS is
 * found so and no other way: not by initials, not by letters inside a word or scattered through its name. So a
 * typing that listed nothing, or five rows, lists what it listed before the 417 came, and they cost a search little.
 * What was typed is cut as the row is, so an icon's name typed with its colon finds it.
 */
function beginsItsWords(by: FoundBy, typed: string): boolean {
  const words = cutAtMarks(`${by.own[TITLE].text} ${by.own[HINT].text} ${by.own[KEYWORDS].text}`)
  const said = cutAtMarks(typed)
  return said.length > 0 && said.every((begun) => words.some((word) => word.startsWith(begun)))
}

/**
 * How what was typed found a command by every word the command is found by, its own words first. The everyday
 * words are asked last, by a second ask, and only for a shape that has some and that its own words did not find, or as words typed as one:
 * a row found so is a solid one. But a title that was typed as one from end to end finds its row itself: “helpdesk” is Help desk, before the
 * shapes that are only called so.
 */
function foundByItsWords(one: Known, typed: string): How | null {
  const { command, is, by } = one
  if (is.resource && !beginsItsWords(by, typed)) return null
  const own = matchQuery(typed, by.own)
  const byEveryday = !own || own.loose || (isAsOne(own) && !isWholeTitle(own, command)) ? foundByEverydayWords(one, typed) : null
  if (byEveryday) return byEveryday
  if (!own) return null
  return { match: own, everyday: false, typedWhole: isTypedWhole(own, command, typed), alsoSaid: countedAlsoSaid(own, by), is, also: alsoFoundBy(own, typed, command, by) }
}

/** True where words typed as one are all of a title, from its first letter to its last. */
const isWholeTitle = ({ positions }: QueryMatch, { title }: Command): boolean => positions[0] === 0 && positions.at(-1) === title.length - 1

/** How what was typed found a command by an everyday word of its shape, beside its own words: null where no such word was typed, or another word was found nowhere. */
function foundByEverydayWords({ command, is, by }: Known, typed: string): How | null {
  if (!by.everyday || !hasAWordOf(typed, by.everyday)) return null
  const said = matchQuery(typed, [...by.own, by.everyday])
  return said && !said.loose ? { match: said, everyday: true, typedWhole: false, alsoSaid: countedAlsoSaid(said, by), is, also: alsoFoundBy(said, typed, command, by) } : null
}

/** A shorter everyday word brings no shape to that list: "db" and "hr" begin too much. */
const FEWEST_LETTERS_OF_A_PAGE_WORD = 3

/**
 * THE CLASSIC UI'S LIST IN BASIC, which does not read what is meant: how an everyday word of three letters or more, typed from its beginning, finds a shape
 * there, one of those that the page of its pack lists after "Also found by". Such a shape is no row of the search: it is laid with its rows (`withByWords` of
 * ./model.ts), so they keep their order for it. It says the word that found it. Null for a command that arms no shape, for one that its own words find, and
 * wherever the list reads what is meant: there the shape is among the other rows.
 */
export function foundByPageWords(command: Command, typed: string): How | null {
  if (readsWhatIsMeant()) return null
  const is = whatRowIs(command.id)
  const everyday = is.resource ? undefined : everydayField(is)
  if (!everyday || !typedWords(typed).some((word) => word.length >= FEWEST_LETTERS_OF_A_PAGE_WORD && hasAWordOf(word, everyday))) return null
  const { by } = known(command)
  const own = matchQuery(typed, by.own)
  return own && !own.loose && !isAsOne(own) ? null : foundByEverydayWords({ command, is, by: { ...by, everyday } }, typed)
}

/** The word of a line of words that the letter at `at` stands in: the everyday words are cut at their spaces. */
function wordAt(words: string, at: number): string {
  const end = words.indexOf(' ', at)
  return words.slice(words.lastIndexOf(' ', at) + 1, end < 0 ? undefined : end)
}

/** The other name (as it is written) or the everyday word that counted for a typed word; undefined for its own words. */
function otherNameFor(word: string, field: number, by: FoundBy): string | undefined {
  if (by.everyday === undefined || field !== by.own.length) return by.names[field - FIRST_NAME]
  const at = matchWord(word, by.everyday.text)?.positions[0]
  return at === undefined ? undefined : wordAt(by.everyday.text, at)
}

/** True when a title shows every word of a wording: none is missing from it, or there only as scattered letters. */
function titleShows(title: string, wording: string): boolean {
  return typedWords(wording).every((word) => matchWord(word, title)?.loose === false)
}

/**
 * What the row says beside its title: the other name or the everyday word that found the command, where the title
 * does not show why it is listed (the typed word is not in it, or only as scattered letters). “also: S3” beside
 * “Amazon Simple Storage Service”, “also: backlog” beside “Work queue”: a room sees why the row came. Where the
 * list reads what is meant, as every other rule here, and of a shape found by `foundByPageWords`: in Basic
 * every other row says what it always said.
 */
function alsoFoundBy(match: QueryMatch, typed: string, command: Command, by: FoundBy): string | undefined {
  // Asked of every command found, on every key: nearly all are found by their own words alone.
  if ((!readsWhatIsMeant() && !by.everyday) || !match.words?.some((found) => found.field >= FIRST_NAME)) return undefined
  const words = typedWords(typed)
  const said = match.words.flatMap((found, index) => {
    const name = otherNameFor(words[index], found.field, by)
    return name === undefined || titleShows(command.title, words[index]) ? [] : [name]
  })
  return said.length > 0 ? [...new Set(said)].join(', ') : undefined
}

// The order.

/** What the order asks of a row of the list. */
export interface Listed {
  command: Command
  enabled: boolean
}

/** A command that was found, with its row. */
export interface Found<Row extends Listed> extends How {
  row: Row
  /** The name typed after the words of a pair whose command asks for one (“reviewer” of “arrow to the reviewer”): its dialog begins with it. */
  name?: string
}

/** Letters that merely happen to occur in a name are noise next to a real match: with one, they are dropped. */
export function solidOnly<Row extends Listed>(found: Found<Row>[]): Found<Row>[] {
  return found.some((f) => !f.match.loose) ? found.filter((f) => !f.match.loose) : found
}

/**
 * What was typed decides the order; whether a command can run right now only tips the balance between two
 * that match equally well. A command that is greyed out stays where its name puts it: with "delete" typed and
 * nothing selected the first row is Delete, greyed, and Enter does nothing. Were it to sink, Enter would run
 * the look-alike underneath ("Delete layer"), which is the one thing a launcher must never do.
 */
const DISABLED_PENALTY = 1
/**
 * A command of the other interface is another matter: nothing a person selects makes it runnable here, and its
 * look-alike underneath is the very command this interface has for the same word. "play" in AI factory is "Play
 * or pause the scenario"; "Play data flow" is still found, greyed and saying whose it is, after everything that
 * belongs here. A view's own command is in the same case while another view is open: going to its view is what
 * makes it runnable, and the open view often has a command of its own for the same word ("next", "caption").
 */
const ELSEWHERE_PENALTY = 1000

/**
 * True for a command that belongs to the interface that is not in use (`meta.only`), or to an AI factory view
 * that is not the open one (`meta.view`).
 */
function isElsewhere(command: Command): boolean {
  const meta = commandMeta(command.id)
  const { appMode, factoryView } = useUI.getState()
  if (meta?.only !== undefined && meta.only !== appMode) return true
  return meta?.view !== undefined && meta.view !== factoryView
}

/** True for a row that cannot run here because its command belongs elsewhere: it comes after everything that belongs here. */
function waitsElsewhere(found: Found<Listed>): boolean {
  return !found.row.enabled && isElsewhere(found.row.command)
}

/** What a row's score loses for not being able to run. */
function penaltyOf(found: Found<Listed>): number {
  if (found.row.enabled) return 0
  return waitsElsewhere(found) ? ELSEWHERE_PENALTY : DISABLED_PENALTY
}

/**
 * The three shelves, before any score. First everything of the app and the catalogue that its own words found.
 * Then the services of AWS, among themselves by their score: a word keeps the first rows it had before the set
 * came (the connector tool for "connect", the catalogue's Bedrock for "bedrock"). With them stands a shape that
 * only an everyday word found: what a row says of itself comes before what people also call it, so such a word
 * always lists its shape and never passes a row that has the word itself. Last what cannot run here because it
 * belongs to the other interface or to a view that is not open, and with it a command of a family that stands
 * behind until its own word is typed (`standsBehind`).
 */
const FIRST_SHELF = 0
/**
 * Right behind the first shelf: a command of a family that stands behind and CAN RUN, where a row of the first shelf is found. A family takes
 * no row from a typing that led before it came, and a service of AWS gives way to every command that could run here: both hold where the
 * family stands behind what leads and before the services. Where nothing of the first shelf is found it stays behind everything. A shape that
 * leads only where it is named has a shelf of its own (`NAMED_ONLY_SHELF`) and is never lifted.
 */
const BEHIND_WHAT_LEADS = 0.5
const AWS_SHELF = 1
const LAST_SHELF = 2
/**
 * Behind every other row: the resource icons of AWS, 417 rows that came to the list after its rows were settled. A
 * typing leads with the row it led with before they came and lists them under everything else, but for a word of their name that every other row only has
 * the letters of (`aWholeWordBeforeLetters`).
 */
const RESOURCE_SHELF = 3
/**
 * Behind every row, the resource icons too: a shape that leads only where it is named (`onlyNamed` of ./stepsAside.ts), while it is not named. A
 * typing lists first what it listed before the shape came, row for row, and the shape under all of it.
 */
const NAMED_ONLY_SHELF = 4

/** True when every word typed stands whole in a field of the match that `counts`. */
function saidWhole(match: QueryMatch, counts: (field: number) => boolean): boolean {
  const words = (match.words ?? []).filter((word) => word.field >= 0)
  return words.length > 0 && words.every((word) => word.whole && counts(word.field))
}

/** Named with what was typed: whole words of its title, also typed as one, or another name whole. */
const isNamed = (match: QueryMatch) => saidWhole(match, (field) => field === TITLE || field > GROUP)
/** Holds what was typed whole in its own words: the title, another name, the keywords, the second line. */
const holdsWhole = (match: QueryMatch) => saidWhole(match, (field) => field !== GROUP)
/** Found by whole words alone, wherever each stands: no word of what was typed is still being typed. */
const foundByWholeWords = (match: QueryMatch) => saidWhole(match, () => true)

/** A service's short name of one letter ("Q") is no reason to pass a row: a name counts from two letters on. */
const NAME_LETTERS = 2

/** What was typed, read once for a list: its words, folded, and whether it is the whole label by which a product leads (`aWholeLabelLeads`). */
interface Said {
  /** What was typed as one text, its words folded and a blank apart (`asSaid`): the whole label of a shape is held against it. */
  whole: string
  words: ReadonlySet<string>
  itsLabelLeads: (shape: string) => boolean
}

const saidOf = (typed: string): Said => ({ whole: asSaid(typed), words: new Set(typedWords(fold(typed))), itsLabelLeads: aWholeLabelLeads(typed, (shape) => conceptById(shape)?.label) })

/**
 * A service of AWS typed by its own name leads, unless a row is named with the word or a command of the app holds
 * it. "s3" and Enter arms S3, where a greyed row found by its initials stood first. Without the second half the
 * list would jump on the last letter: "inspecto" is the properties panel, and so "inspector" stays the panel.
 * A row of a family that stands behind is no such row: it takes no lead from a typing that led before it came, so
 * "waf" is AWS WAF though Cloudflare WAF is named with the word.
 * @param said what was typed (`saidOf`)
 * @returns true when the services that were typed whole stand on the first shelf
 */
function awsNameLeads(found: readonly Found<Listed>[], typed: string, said: Said): boolean {
  if (!readsWhatIsMeant() || typed.trim().length < NAME_LETTERS) return false
  if (!found.some((f) => f.is.kind === 'aws' && !f.is.resource && f.typedWhole)) return false
  return !found.some((f) => {
    if (f.is.kind === 'aws' || f.everyday || waitsElsewhere(f) || standsBehind(f, said)) return false
    return isNamed(f.match) || (f.is.kind === 'command' && f.row.enabled && holdsWhole(f.match))
  })
}

/** The family that stands behind of a command (`STANDS_BEHIND` of ./stepsAside.ts), if it is of one. */
const familyOf = (found: Found<Listed>): (typeof STANDS_BEHIND)[number] | undefined => STANDS_BEHIND.find((one) => one.commands.includes(found.row.command.id))

/**
 * True for a command of a family that stands behind (`STANDS_BEHIND` of ./stepsAside.ts) while none of the
 * family's own words is typed whole: it stands on the last shelf, after everything else that was found, so that a
 * typing that does not ask for the family leads with the rows it led with before the family came. In both
 * interfaces, and whether or not the command can run, but for a family that says it waits only while it cannot:
 * Basic's list is, to the row, what it was. A product whose label of several words is, whole, what was typed does
 * not stand behind either, where one of those words is another product's own (`aWholeLabelLeads` of
 * ../../model/productShapes.ts): “cloud cdn” is Google Cloud CDN, with Cloudflare CDN under it.
 * @param said what was typed (`saidOf`)
 */
function standsBehind(found: Found<Listed>, said: Said): boolean {
  const family = familyOf(found)
  // A family that waits only while it cannot run (a selection it needs) stands where its name puts it once it can.
  if (family === undefined || (family.whileItCannotRun && found.row.enabled)) return false
  // A family that waits for its own word and also while it cannot run: greyed, a command of it stands behind even with that word typed.
  if (family.alsoWhileItCannotRun && !found.row.enabled) return true
  if (family.words.some((word) => said.words.has(word))) return false
  // A shape that leads only where it is named: by its whole title, or by the whole label of the shape that the command adds.
  if (family.onlyNamed && (found.typedWhole || (found.is.concept !== undefined && said.whole === asSaid(conceptById(found.is.concept)?.label ?? found.is.concept)))) return false
  return found.is.concept === undefined || !said.itsLabelLeads(found.is.concept)
}

/** “AWS” and “Amazon” say whose a service is, not which one. */
const VENDOR_WORDS: ReadonlySet<string> = new Set(['aws', 'amazon'])

/**
 * True when the vendor's word is all that was typed, for a shape that is AWS's own (a service of the set, and the
 * catalogue's Bedrock, CodePipeline and SageMaker endpoint): the word leads to none of them, as in the library's
 * search and the API's, so what led for “aws” before the services were said “AWS …” leads still.
 */
function vendorWordAlone(found: Found<Listed>, said: ReadonlySet<string>): boolean {
  return said.size > 0 && [...said].every((word) => VENDOR_WORDS.has(word)) && conceptById(found.is.concept)?.aws !== undefined
}

/** True for a shape that leads only where it is named (`onlyNamed` of ./stepsAside.ts) and that what was typed does not name: no rule gives it a row. */
const waitsToBeNamed = (found: Found<Listed>, said: Said): boolean => familyOf(found)?.onlyNamed === true && standsBehind(found, said)

function shelfOf(found: Found<Listed>, awsLeads: boolean, said: Said): number {
  if (found.is.resource) return RESOURCE_SHELF
  if (waitsToBeNamed(found, said)) return NAMED_ONLY_SHELF
  if (waitsElsewhere(found) || standsBehind(found, said)) return LAST_SHELF
  if (found.everyday || vendorWordAlone(found, said.words)) return AWS_SHELF
  return found.is.kind === 'aws' && !(awsLeads && found.typedWhole) ? AWS_SHELF : FIRST_SHELF
}

/**
 * A tie-break for two rows of one title that match equally well: in AI factory the factory's shape (a concept of
 * the library: "Person") stands before Basic's outline of the same name, so that a word and Enter give the shape
 * a factory is built of. In Basic the two stand in the order of the registry, as they always did.
 */
function factoryShapeFirst(a: Found<Listed>, b: Found<Listed>): number {
  if (!readsWhatIsMeant() || a.row.command.title !== b.row.command.title) return 0
  return Number(b.is.concept !== undefined) - Number(a.is.concept !== undefined)
}

/**
 * A word that is the whole name of a shape and of a command: in Build the shape first, in every other view the
 * command. "agent" while building arms AI agent, with the chat's rows right under it; in Simulate it opens the
 * chat, and "build" there goes to Build. A tie-break and no more: two rows of equal score, both typed whole.
 */
function shapeWhileBuilding(a: Found<Listed>, b: Found<Listed>): number {
  if (!readsWhatIsMeant() || !a.typedWhole || !b.typedWhole) return 0
  const shapeFirst = Number(b.is.kind === 'catalogue') - Number(a.is.kind === 'catalogue')
  return useUI.getState().factoryView === 'build' ? shapeFirst : -shapeFirst
}

/** True when what was typed read the same letters of two rows: the same field for each of its words, at the same places. */
function readAlike(a: QueryMatch, b: QueryMatch): boolean {
  const fields = (match: QueryMatch): string => (match.words ?? []).map((word) => word.field).join()
  return fields(a) === fields(b) && a.positions.join() === b.positions.join()
}

/** The families whose commands stand among themselves in the order the table names them (`inThisOrder` of ./stepsAside.ts). */
const IN_THEIR_OWN_ORDER = STANDS_BEHIND.filter((family) => family.inThisOrder)

/**
 * The rows of such a family, where what was typed read the same letters of each and all of them can run or none can: they keep the places they have in the list
 * and stand in them in the order the family names them. A shorter title scores higher, and would lead there. No other row moves.
 */
function inTheirOwnOrder<Row extends Listed>(found: Found<Row>[]): Found<Row>[] {
  const rows = [...found]
  for (const { commands } of IN_THEIR_OWN_ORDER) {
    const places = rows.flatMap((f, at) => (commands.includes(f.row.command.id) ? [at] : []))
    const theirs = places.map((at) => rows[at])
    if (theirs.length < 2 || !theirs.every((f) => f.row.enabled === theirs[0].row.enabled && readAlike(f.match, theirs[0].match))) continue
    const named = theirs.toSorted((a, b) => commands.indexOf(a.row.command.id) - commands.indexOf(b.row.command.id))
    places.forEach((at, nth) => (rows[at] = named[nth]))
  }
  return rows
}

/**
 * The rows in their order: the shelves, then the score, then the two tie-breaks. Rows that tie stand in the order
 * of the registry (the sort keeps it), never in the order they were used last. The rows of a family that has an
 * order of its own then take it (`inTheirOwnOrder`).
 */
export function inOrder<Row extends Listed>(found: readonly Found<Row>[], typed: string): Found<Row>[] {
  const said = saidOf(typed)
  const awsLeads = awsNameLeads(found, typed, said)
  const shelved = found.map((f) => ({ found: f, shelf: shelfOf(f, awsLeads, said), score: f.match.score - penaltyOf(f) }))
  const led = shelved.some((place) => place.shelf === FIRST_SHELF)
  const placed = shelved.map((place) => (led && place.found.row.enabled && place.shelf !== NAMED_ONLY_SHELF && standsBehind(place.found, said) ? { ...place, shelf: BEHIND_WHAT_LEADS } : place))
  const sorted = placed.sort((a, b) => a.shelf - b.shelf || b.score - a.score || factoryShapeFirst(a.found, b.found) || shapeWhileBuilding(a.found, b.found))
  return inTheirOwnOrder(sorted.map((place) => place.found))
}

/** True for a match that words of a title typed as one count for (“coder” of “Code review”). */
const isAsOne = (match: QueryMatch): boolean => match.words?.some((word) => word.asOne) === true
/** How such a match stands, for the row: the last of those words is only begun, or typed to its end; undefined for every other match. */
export const asOneOf = (match: QueryMatch): 'begun' | 'whole' | undefined => (!isAsOne(match) ? undefined : match.words?.some((word) => word.asOne && !word.whole) ? 'begun' : 'whole')

/** True for a match that has the word: every word typed is, or begins, a word of the row's own words or an everyday word of its shape. */
const hasTheWord = (match: QueryMatch): boolean => match.words?.every((word) => word.field < 0 || word.begins) === true

/**
 * THE ROWS IN THEIR ORDER, THOSE FOUND BY WORDS TYPED AS ONE UNDER THOSE THAT HAVE THE WORD. What was typed may be a word of its own and, by its letters, two
 * words of another title: “builds” is a search word of CI pipeline and begins “Build station”, “dataflow” names a service of Google and is said by “Play data
 * flow”. So the rows that lead without such titles keep their places from the first on, as long as each has the word; the titles stand by their score among the
 * rows after them, which hold the letters only inside a word or as initials, or stand last whatever they say. An everyday word is less than a title: it keeps
 * its place while the title is only begun (“backl” is on the way to “backlog”, a Work queue) and gives it to one typed to a word's end (“autoscaling” is AWS
 * Auto Scaling, and no longer the shape that is also called so).
 */
export function theWordBeforeWordsAsOne<Row extends Listed>(found: readonly Found<Row>[], typed: string): Found<Row>[] {
  const asOne = found.filter((f) => isAsOne(f.match))
  const others = inOrder(found.filter((f) => !isAsOne(f.match)), typed)
  if (asOne.length === 0) return others
  const typedToAnEnd = asOne.some((f) => asOneOf(f.match) === 'whole')
  const said = saidOf(typed)
  const givesWay = (f: Found<Row>, at: number) => !hasTheWord(f.match) || (f.everyday && typedToAnEnd) || (at > 0 && shelfOf(f, false, said) >= LAST_SHELF)
  const at = others.findIndex(givesWay)
  const keep = at < 0 ? others : others.slice(0, at)
  return [...keep, ...inOrder([...others.slice(keep.length), ...asOne], typed)]
}

/** Where the words of a text begin. */
const wordStarts = (text: string): number[] => Array.from({ length: text.length }, (_, at) => at).filter((at) => startsWord(text, at))

/** True where the letters typed are the first letters of words of the title that follow one another (“ztf” of “Zoom to fit”): none between them is passed over. */
function isInitials(title: string, positions: readonly number[]): boolean {
  const starts = wordStarts(title)
  const from = starts.indexOf(positions[0])
  return from >= 0 && positions.every((at, nth) => at === starts[from + nth])
}

/** How a row that has not got the word was found: by the initials of words of its title, or by letters that stand somewhere in it. */
type Unsaid = 'initials' | 'letters'

/**
 * That, of a row where a typed word neither is nor begins a word, is not words typed as one and is no keyword of the command; undefined for every other row, and
 * for a service that was typed by its short name (“iam”).
 */
export function unsaidBy({ match, row, typedWhole }: Found<Listed>, typed: string): Unsaid | undefined {
  if (typedWhole) return undefined
  const only = (word: WordFound) => word.field >= 0 && !word.begins && !word.asOne
  if (!match.words?.some(only)) return undefined
  const keywords = typedWords(fold(row.command.keywords ?? ''))
  // What stands before a name ("a", "go to") is no word of the match: the last words typed are.
  const said = typedWords(fold(typed)).slice(-match.words.length)
  if (match.words.every((word, at) => !only(word) || keywords.includes(said[at]))) return undefined
  return isInitials(row.command.title, match.positions) ? 'initials' : 'letters'
}

/** What was typed stands in the row whole, word for word: in its title, or in another name of it or an everyday word of its shape. */
export function hasItWhole({ match }: Found<Listed>, inItsTitle = false): boolean {
  return !isAsOne(match) && saidWhole(match, (field) => field === TITLE || (!inItsTitle && field > GROUP))
}

/** A typed word is only a part of a joined word of the row's title (“mail” of “AWS WorkMail”): what that word names is another thing. */
const isInAJoinedWord = ({ match }: Found<Listed>): boolean => match.words?.some((word) => word.field === TITLE && word.inJoined) === true

/** A row that arms a shape and has a typed word only as the end of a joined word of its title (“docs” of “AWS WorkDocs”). */
export const endsAJoinedWord = ({ is, match }: Pick<Found<Listed>, 'is' | 'match'>): boolean => is.concept !== undefined && match.words?.some((word) => word.field === TITLE && word.inJoined && word.whole) === true

/** Each typed word is, whole, one of the everyday words of the shape that a row arms, and its title holds the letters (“mail” of “Email”): asked of the shape, whatever found the row. */
function isAShapesOwnWord({ is, row }: Found<Listed>, typed: string): boolean {
  if (is.concept === undefined || is.resource) return false
  const own = typedWords(fold(everydayWords(is.concept)))
  const title = fold(row.command.title)
  return typedWords(fold(typed)).every((word) => own.includes(word) && title.includes(word))
}

/**
 * A WHOLE WORD STANDS ABOVE LETTERS. A row that has what was typed whole, in its title, in another name or among the everyday words of its shape, stands above
 * every row that only has the letters somewhere: inside a word (“ads” of “Next arrowheads”), or as first letters with a word between them passed over (“kv” of
 * “Kiro for VS Code”). No shelf keeps it down: a set or a family that came later gives way to a row that has the word, not to letters. Initials
 * are more than letters: they lead over another name and an everyday word, and give way to a word of a title (“ads” is Ads
 * account, though it is also Azure Disk Storage). A row that belongs elsewhere waits, and so does a greyed one of a family that stands behind. The rows that have the word keep their order, and so do all others.
 * A resource icon of AWS passes letters and no more: where a row stands between that is found by a keyword or a begun word, the letters go under the icon instead.
 * A part of a joined word of a title is less than a word: such a row stands above letters, and under every shape that has the word among its everyday
 * words and its letters in its own title (“mail” is Email, with AWS WorkMail under it), but for one that stands behind until its own word is typed. Where the
 * word ends a joined word of a shape's title, the shape stands under every shape and service whose title has it whole (“docs” is Docs portal, with AWS
 * WorkDocs under it); a word that is only begun there (“route” of OpenRouter) moves none.
 * Read after the pairs and after what cannot run gave way: a pair puts no row of letters above a whole word, and what led by its own word or beginning leads still.
 */
export function aWholeWordBeforeLetters<Row extends Listed>(found: Found<Row>[], typed: string): Found<Row>[] {
  if (typed.trim().length < NAME_LETTERS) return found
  const said = saidOf(typed)
  const byLetters = (f: Found<Row>) => unsaidBy(f, typed) === 'letters'
  const whole = found.filter((f) => hasItWhole(f) && !waitsElsewhere(f) && (f.row.enabled || !standsBehind(f, said)))
  const strong = whole.filter((f) => !f.is.resource && hasItWhole(f, true))
  const at = found.findIndex(byLetters)
  const between = found.findIndex((f, nth) => nth > at && unsaidBy(f, typed) === undefined && !whole.includes(f))
  const icons = whole.filter((f) => f.is.resource && at >= 0 && between >= 0 && found.indexOf(f) > between)
  const lifted = above(found, whole.filter((f) => !icons.includes(f)), byLetters)
  const led = under(above(lifted, strong, (f) => unsaidBy(f, typed) !== undefined), icons, byLetters)
  if (!led.some(isInAJoinedWord)) return led
  const own = led.filter((f) => isAShapesOwnWord(f, typed) && !waitsElsewhere(f) && !standsBehind(f, said))
  const laid = above(led, own, (f) => isInAJoinedWord(f) && !own.includes(f))
  return above(laid, laid.filter((f) => isNamedShape(f, typed) || isNamedService(f, typed)), (f) => endsAJoinedWord(f) && !own.includes(f))
}

/** What a shape is called: its title, its label, the name of the shape it is drawn as and its everyday words. */
const calledOf = (concept: string, title: string): string[] => {
  const spec = conceptById(concept)
  return typedWords(fold([title, spec?.label ?? '', spec ? KINDS[spec.kind].name : '', spec?.aws?.short ?? '', everydayWords(concept)].join(' ')))
}

/** A row that arms a shape and holds a typed word only in what is said about the shape: the word begins nothing that the shape is called. */
export function isOnlyDescribed({ is, row, match, typedWhole, everyday }: Found<Listed>, typed: string): boolean {
  if (is.concept === undefined || typedWhole || everyday || !match.words?.some((word) => word.field >= HINT && word.field <= GROUP)) return false
  const called = calledOf(is.concept, row.command.title)
  return typedWords(fold(typed)).some((word) => !called.some((own) => own.startsWith(word)) && !isPluralOfAName(row.command.title, word))
}

/** A row that can run and whose title has each typed word whole, none of them as a part of a joined word. */
function titleHasIt(found: Found<Listed>): boolean {
  // "access and" is on the way to a longer name: a typed "and" that the title has not got is no word of it.
  return found.row.enabled && hasItWhole(found, true) && !isInAJoinedWord(found) && found.match.words?.every((word) => word.field === TITLE) === true
}

/** A service of AWS whose title has each typed word whole. A resource icon is none. */
const isNamedService = (found: Found<Listed>, typed: string): boolean => found.is.kind === 'aws' && !found.is.resource && titleHasIt(found) && !standsBehind(found, saidOf(typed))

/**
 * A row that arms a shape of the catalogue whose title has each typed word whole, but for a shape that names a product and for one of a family that stands
 * behind until its own word is typed: the tables of ./stepsAside.ts say what leads before those. One that stands behind until it is named is named so.
 */
export const isNamedShape = (found: Found<Listed>, typed: string): boolean => {
  const { is } = found
  if (is.kind !== 'catalogue' || is.concept === undefined || !titleHasIt(found)) return false
  return !PRODUCT_SHAPES.includes(is.concept) && (familyOf(found)?.onlyNamed === true || !standsBehind(found, saidOf(typed)))
}

/**
 * A NAME STANDS ABOVE A DESCRIPTION. A shape whose title has each typed word whole stands above every shape that holds one of them only in what is said about it:
 * “payments” is Payments and billing, with AWS Payment Cryptography under it. So it is for a shape that came later and stands behind until it is named. A
 * word that is only begun moves no row, and a service of AWS, a resource icon and a shape that names a product are lifted by none. A shape that is
 * called so, by its label or by an everyday word, is more than described and keeps its place, and so does every command.
 */
export function aNameBeforeADescription<Row extends Listed>(found: Found<Row>[], typed: string): Found<Row>[] {
  if (typed.trim().length < NAME_LETTERS) return found
  const named = found.filter((f) => isNamedShape(f, typed))
  return named.length === 0 ? found : above(found, named, (f) => isOnlyDescribed(f, typed))
}

/** A list with the rows that give way to some of its rows laid under the last of those. No other row moves. */
function under<Row extends Listed>(found: Found<Row>[], rows: readonly Found<Row>[], givesWay: (f: Found<Row>) => boolean): Found<Row>[] {
  const end = found.findLastIndex((f) => rows.includes(f)) + 1
  const head = found.slice(0, end)
  return [...head.filter((f) => !givesWay(f)), ...head.filter(givesWay), ...found.slice(end)]
}

/** A list with some of its rows laid above the first that gives way to them. Those that stood above it already stay, and no other row moves. */
function above<Row extends Listed>(found: Found<Row>[], rows: readonly Found<Row>[], givesWay: (f: Found<Row>) => boolean): Found<Row>[] {
  const at = found.findIndex(givesWay)
  if (at < 0) return found
  const under = found.slice(at)
  const lifted = under.filter((f) => rows.includes(f))
  return lifted.length === 0 ? found : [...found.slice(0, at), ...lifted, ...under.filter((f) => !rows.includes(f))]
}

/** A list with the row at `at` moved to its head: no other row moves. */
function withFirst<T>(rows: readonly T[], at: number, first: T = rows[at]): T[] {
  return [first, ...rows.slice(0, at), ...rows.slice(at + 1)]
}

/** The group of the commands of AI factory's views: each view's own, and the ones the views share. */
const OF_THE_VIEWS = 'Factory'

/**
 * True for a command of the open view that can run: one of the views' group that the open view lets run, be it
 * the view's own (“New story”) or one the views share (`run.again`, which runs the scenario again where work
 * keeps arriving). The own command of a view that is not open cannot run, so it is none.
 */
function runsInTheOpenView(found: Found<Listed>): boolean {
  return found.row.enabled && found.row.command.group === OF_THE_VIEWS
}

/** A found command as it is found without the words of ./alsoSaid.ts: itself where none counted, nothing where only they found it. */
function withoutAlsoSaid<Row extends Listed>(found: Found<Row>, typed: string): Found<Row>[] {
  if (!found.alsoSaid) return [found]
  const how = foundHow(known(found.row.command, false), typed)
  return how ? [{ ...how, row: found.row }] : []
}

/**
 * In a view the view's own word comes first: in Build the word of ./alsoSaid.ts, in every other view the command
 * of that view. Where such a word put a row first, and without the word the list would begin with a command of
 * the open view that can run and holds what was typed whole, that command keeps the first row and the word's row
 * stands right under it; no other row moves. “new” in Story is New story, as it always was: New diagram put the
 * open drawing away for a word that meant a story. “run” in Simulate is Run for a month. In Build a factory is
 * built by the list, and the word is the thing: “new” is New diagram.
 * @param listed the rows in their order
 * @param found everything that was found, before the scattered letters were dropped: the list without the words is made of it
 */
export function theViewsOwnFirst<Row extends Listed>(listed: Found<Row>[], found: readonly Found<Row>[], typed: string): Found<Row>[] {
  // A word of ./alsoSaid.ts counts only where the list reads what is meant: asked for the few typings such a word leads.
  if (!listed[0]?.alsoSaid || useUI.getState().factoryView === 'build') return listed
  const was = inOrder(solidOnly(found.flatMap((f) => withoutAlsoSaid(f, typed))), typed).at(0)
  if (!was || !runsInTheOpenView(was) || !holdsWhole(was.match)) return listed
  const at = listed.findIndex((f) => f.row.command.id === was.row.command.id)
  return at > 0 ? withFirst(listed, at) : listed
}

// A command that steps aside for another: the pairs of ./stepsAside.ts.

/**
 * True when the command a pair names takes the first place. A GREYED row gives its place only to a command that
 * can run and that every word typed found as a whole word: Enter on a greyed row does nothing, and that must not
 * turn into something nobody asked for. Found by the start of a keyword, the command that sets a start view led
 * for “rem” (its keyword “remember”) on the way to “remove”, and Enter set one. A row gives its place to a command
 * that can run as soon as that one is listed, so that the list does not jump on the last letter of “layer above”;
 * and where the words name the other and nothing else (“next layer”), also to one that cannot run now.
 */
function takesThePlace(other: Found<Listed>, first: Found<Listed>, pair: StepsAside): boolean {
  if (pair.when === 'whether or not the other can run') return true
  if (!other.row.enabled) return false
  return pair.when === 'while the other can run' || (!first.row.enabled && foundByWholeWords(other.match))
}

/** What was typed as it is compared with a pair's words: folded, its words a space apart. */
const asSaid = (typed: string): string => fold(typedWords(typed).join(' '))

/** "a" or "an", with something typed after it. */
const ARTICLE = /^an?\s+(?=\S)/i

/**
 * True while what was typed is on its way to `words` or is them: each word typed begins the word at its place.
 * “go”, “go t” and “go to” for “go to”, “ren” for “rename”; never “to” alone or “go to b”.
 */
function isOnTheWayTo(words: string, typed: string): boolean {
  const wanted = typedWords(fold(words))
  const said = typedWords(fold(typed))
  return said.length <= wanted.length && said.every((word, at) => wanted[at].startsWith(word))
}

/** A found command saying the wording of the pair that put it first, where its title does not show it. */
function sayingThePair<Row extends Listed>(found: Found<Row>, wording: string | undefined): Found<Row> {
  return wording === undefined || titleShows(found.row.command.title, wording) ? found : { ...found, also: wording }
}

/** True while the command a pair names in `unless` is listed and can run: the pair does not hold. */
function isHeldOff(pair: StepsAside, found: readonly Found<Listed>[]): boolean {
  return pair.unless !== undefined && found.some((f) => f.row.command.id === pair.unless && f.row.enabled)
}

/**
 * True while a pair holds for what was typed: in this interface, not held off, up to its wordings and from its beginning. A pair with a
 * beginning holds once the typing has gone as far as that: on the way to it the pair is not asked.
 * @param meant true where the list reads what is meant (`readsWhatIsMeant`): elsewhere a pair holds only where it says so (`inBasicToo`)
 */
export function pairHolds(pair: StepsAside, typed: string, meant: boolean, found: readonly Found<Listed>[]): boolean {
  return (meant || pair.inBasicToo === true) && !isHeldOff(pair, found) && (pair.upTo === undefined || pair.upTo.some((words) => isOnTheWayTo(words, typed))) && (pair.from === undefined || isOnTheWayTo(typed, pair.from))
}

/**
 * Where in the table a command stands that steps aside for the row under it, in a pair that holds for what was typed (`pairHolds`); -1 for
 * every other command. The table's order is the order in which such commands came.
 */
function cameLater(command: string, typed: string, meant: boolean, found: readonly Found<Listed>[]): number {
  return STEPS_ASIDE.findIndex((pair) => pair.for === THE_ROW_UNDER_IT && pair.aside === command && pairHolds(pair, typed, meant, found))
}

/**
 * The list after its one step: the first row steps aside where a pair of `STEPS_ASIDE` says so. A command that
 * only the pair's words whole find (`askedAlone`) is not in the list on the way to them: it is asked alone, as
 * those words find it, and leads as it will, so that the list does not jump on the last letter of “robot”. In
 * Basic, where the list does not read what is meant, a pair holds only where it says so (`inBasicToo`): a command
 * that is new takes there no place main gave to another, and every other row is what it was.
 * @param find one command as a typing finds it, with its row
 */
export function steppedAside<Row extends Listed>(found: Found<Row>[], typed: string, find: (command: string, typed: string) => Found<Row> | undefined): Found<Row>[] {
  const [first] = found
  if (!first) return found
  const meant = readsWhatIsMeant()
  for (const pair of STEPS_ASIDE) {
    if (pair.aside !== first.row.command.id || !pairHolds(pair, typed, meant, found)) continue
    const wording = pair.upTo?.find((words) => isOnTheWayTo(words, typed))
    // A pair for the row under it names no command: what stands under it is what led before the command came, and leads again as it was. SEVERAL such
    // commands may have come one after another and stand at the head together: they all step aside for the first row that is none of them, and stand
    // under it in the order they came (the table's), one that stood right under that row already among them.
    if (pair.for === THE_ROW_UNDER_IT) {
      const came = (f: Found<Row>) => cameLater(f.row.command.id, typed, meant, found)
      // A command of a family that stands behind led nothing before the commands came (a family command that can run stands right behind the first shelf,
      // `inOrder`): it is passed over, and stays behind the row that leads and behind those that step aside for it.
      const said = saidOf(typed)
      const led = found.findIndex((f) => came(f) < 0 && !standsBehind(f, said))
      if (led < 1 || !takesThePlace(found[led], first, pair)) continue
      let end = led + 1
      while (end < found.length && came(found[end]) >= 0) end++
      const head = found.slice(0, led)
      const late = [...head.filter((f) => came(f) >= 0), ...found.slice(led + 1, end)].sort((a, b) => came(a) - came(b))
      return [found[led], ...late, ...head.filter((f) => came(f) < 0), ...found.slice(end)]
    }
    const at = found.findIndex((f) => f.row.command.id === pair.for && takesThePlace(f, first, pair))
    if (at >= 0) return withFirst(found, at, sayingThePair(found[at], wording))
    const asked = pair.askedAlone && wording !== undefined ? find(pair.for, wording) : undefined
    if (asked && takesThePlace(asked, first, pair)) return [sayingThePair(asked, wording), ...found]
  }
  return underRowsThatWait(found, typed, meant)
}

/**
 * The step UNDER ROWS THAT WAIT, where no pair holds for the first row: every row above the first that can run is greyed, and that row is the
 * `aside` of a pair for the row under it that says so (`underRowsThatWait`) and holds for what was typed. The first row under it that can run
 * is what led before the command came: it is laid right above it and is the first that can run again, which Enter runs in the simple UI
 * (`whatCanRunFirst`). The greyed rows keep their places and no other row moves.
 */
function underRowsThatWait<Row extends Listed>(found: Found<Row>[], typed: string, meant: boolean): Found<Row>[] {
  const top = found.findIndex((f) => f.row.enabled)
  if (top < 1) return found
  const aside = found[top]
  const steps = STEPS_ASIDE.some((pair) => pair.underRowsThatWait === true && pair.for === THE_ROW_UNDER_IT && pair.aside === aside.row.command.id && pair.upTo !== undefined && pairHolds(pair, typed, meant, found))
  const at = steps ? found.findIndex((f, place) => place > top && f.row.enabled) : -1
  return at < 0 ? found : [...found.slice(0, top), found[at], ...found.slice(top, at), ...found.slice(at + 1)]
}

// A debugger's words: the table of ./alsoSaid.ts.

/**
 * A DEBUGGER'S WORD LEADS WITH THE FIRST COMMAND OF ITS ROW THAT CAN RUN AND TAKES NOTHING AWAY (`A_DEBUGGERS_WORDS` of ./alsoSaid.ts): where
 * what was typed is, whole, a wording of the table, that command goes first, and no other row moves. “debug” at a run paused at a breakpoint is “Watch this stop”;
 * with the watch window in sight it is “Jump to the next breakpoint”. Where no command of the row can run the list is what it was: its rows stand greyed as their
 * names put them. In AI factory alone, as the table.
 *
 * READ AFTER THE PAIRS (`searchRows` of ./model.ts): the watch window's two are a family that stands behind what leads, so the one that can run is not at the head
 * by its score. IT LEAVES A SHAPE OF THE CATALOGUE THAT THE TYPING NAMES WHOLE WHERE THE LIST PUT IT FIRST: in Build “step” is the shape, by the list's own
 * tie-break for a word that is a shape and a command (`shapeWhileBuilding`); in every other view that tie-break has put the command first already.
 */
export function aDebuggersWordLeads<Row extends Listed>(found: Found<Row>[], typed: string): Found<Row>[] {
  const [first] = found
  if (!first || !readsWhatIsMeant() || (first.is.kind === 'catalogue' && first.typedWhole)) return found
  const said = asSaid(typed)
  const meant = A_DEBUGGERS_WORDS.find((row) => row.said.some((words) => fold(words) === said))?.means ?? []
  for (const id of meant) {
    const at = found.findIndex((f) => f.row.command.id === id)
    if (at >= 0 && found[at].row.enabled && !takesAway(found[at].row.command)) return at > 0 ? withFirst(found, at) : found
  }
  return found
}

// A command that takes something away.

/** The verbs a title that takes something away begins with. */
const BEGINS_A_REMOVAL = ['clear', 'remove', 'delete', 'reset']
/** The verb of a title that takes a thing out, away or off: “Take every mark away”, “Take out of my shapes”. */
const TAKES = 'take'
/** The word of such a title that also asks for its command where it is typed whole. */
const OFF = 'off'
const OUT_AWAY_OR_OFF = ['out', 'away', OFF]

/**
 * THE WORDS OF TAKING AWAY, in their one place: the verbs such titles begin with, the verbs of taking away that stand among those commands' own keywords, and
 * three verbs that are a command's own word for its deed: “mend” and “clean” (up) of the command that removes the steps that cannot
 * happen, “rewrite” of the one that deletes the steps after this one. One of them typed, whole or begun, asks for a command that takes away. “off” is none of
 * them: it asks only typed whole, and only for a command whose title says it (`asksToTakeAway`). A command's own
 * verb that is not here (“straighten”, “explode”) joins the list here, by the lead's ruling, and nowhere else.
 */
const TAKING_AWAY = [...BEGINS_A_REMOVAL, TAKES, 'erase', 'discard', 'trash', 'forget', 'empty', 'unset', 'unlink', 'detach', 'unmark', 'mend', 'clean', 'rewrite']

/** A title that ends so asks before it does anything: “Remove this phase…”. */
const ASKS_FIRST = '…'
/** The app's own word, in a second line, for what a second press of the same command does: it writes back what the first took. */
const A_SECOND_PRESS = 'Again:'

/**
 * True for a command that takes something away, AS ITS ROW SAYS IT: its title begins “Clear”, “Remove”, “Delete” or “Reset”, or takes a thing out, away or off. Not one
 * that asks first, not one that a second press writes back, and not what is only put away (“Put the watch window away”). The row and nothing else: a command
 * carries no such mark, and one command may set or clear by what is selected, where only its title tells which (“Clear the breakpoint”).
 */
function takesAway(command: Command): boolean {
  if (command.title.endsWith(ASKS_FIRST) || commandHint(command.id)?.includes(A_SECOND_PRESS)) return false
  const [verb, ...rest] = typedWords(fold(command.title))
  return BEGINS_A_REMOVAL.includes(verb) || (verb === TAKES && rest.some((word) => OUT_AWAY_OR_OFF.includes(word)))
}

/**
 * True where what was typed asks for a command that takes away: a word of it is, or begins, a word of taking away (“clear”, “cle”, “remove start view”), or it is,
 * whole, the command's title or a title it had (a person who learned an old title still gets the command), or it says “off”, whole, and the command's own
 * title says “off” too (“of” and “o” ask for nothing, and “off” asks for no command whose title does not say it). THE THING'S NAME DOES NOT ASK: “flags”, “start view”
 * and “the breakpoint” name what the command would take, as “breakpoint” names what another press would set.
 * The first words of such a title typed as one ask for it as well (“deletelayer”).
 */
function asksToTakeAway(command: Command, typed: string): boolean {
  const words = typedWords(fold(typed))
  if (words.some((word) => TAKING_AWAY.some((verb) => verb.startsWith(word)))) return true
  if (words.includes(OFF) && typedWords(fold(command.title)).includes(OFF)) return true
  const said = asSaid(typed)
  return [command.title, ...oldTitlesOf(command.id)].some((title) => fold(title) === said || words.some((word) => typedAsOneAt(word, title) === 0))
}

/** A command's title as it is compared with a typing: the "…" of a title that opens a dialog aside. */
const titleSaid = (command: Command): string => asTyped(command.title.replace(/…$/, ''))

/**
 * How well a command's title says a typing, on the finder's ladder; null where a typed word is not in it.
 * @param typed the typing as it is compared (`asTyped`)
 */
export function titleRung(command: Command, typed: string): Rung | null {
  return nameRung(titleSaid(command), typed)
}

/**
 * IN THE SIMPLE UI A ROW THAT CANNOT RUN STANDS AFTER THE ROWS THAT CAN, unless its own name says what was typed. The simple UI is where a person begins, and
 * its first row is what Enter does: "s3" led there with "Go to saved view 3", greyed, found by its initials, and Enter did nothing. A row whose name is what
 * was typed, whole or on the way to it ("delete" and "del" with nothing selected), keeps its place, greyed, and says why: under it stands a look-alike
 * ("Delete layer"), which Enter must never run in its stead (`DISABLED_PENALTY`). A command of the other interface is no such row: nothing a person selects
 * makes it run here, so it waits whatever was typed. The rows that can run keep their order among themselves, and so do those that wait. The classic UI's
 * list is what it was, but where scattered letters found every row (`scatteredWaits`).
 *
 * Read before the rule under it, which still hands the first row on where a command that takes something away has come to lead.
 */
export function whatCanRunFirst<Row extends Listed>(found: Found<Row>[], typed: string): Found<Row>[] {
  if (!leanInUse()) return scatteredWaits(found)
  const said = asTyped(typed)
  const namedSo = (f: Found<Row>) => isNamed(f.match) || (titleRung(f.row.command, said) ?? Infinity) <= BY_A_BEGINNING
  const waits = (f: Found<Row>) => !f.row.enabled && (waitsElsewhere(f) || !namedSo(f))
  return [...found.filter((f) => !waits(f)), ...found.filter(waits)]
}

/**
 * Where only scattered letters found the rows, one that cannot run stands after those that can. But where a command that takes something away would come to lead
 * so, the list stays: a slip of the verb (“delte”) with nothing selected still leads with “Delete”, greyed, and Enter deletes no layer.
 */
function scatteredWaits<Row extends Listed>(found: Found<Row>[]): Found<Row>[] {
  const ready = found.filter((f) => f.row.enabled)
  if (!found[0]?.match.loose || found[0].row.enabled || ready.length === 0 || takesAway(ready[0].row.command)) return found
  return [...ready, ...found.filter((f) => !f.row.enabled)]
}

/**
 * A COMMAND THAT TAKES SOMETHING AWAY LEADS ONLY WHERE WHAT WAS TYPED ASKS FOR IT. Found any other way while it can run, it gives the
 * first row to the first command found that is none, and no other row moves: “debug” at a breakpoint led with “Clear all breakpoints”, by the shorter of two
 * strings of keywords, and Enter cleared them all, with no step of Undo. The house's own thought, said before for one command each (“a look for the thing does not
 * lead to taking it away”, ../defs/canvas.ts; “clearing is never the first answer to them”, ../defs/file.ts), here for every command and in BOTH interfaces: a
 * first row that changes something unasked is the one case Basic's list is not left as it was for (./alsoSaid.ts).
 *
 * READ AFTER the pairs and a debugger's words (`searchRows` of ./model.ts): a pair may put such a command first, and the first row is still handed on. One rule is
 * read after it, the icon sets' (`theSetInUseLeads`): the row may be handed on to a set.
 * The command that then leads may be greyed: Enter does nothing. A GREYED removal is never moved (it stays where its name puts it: `DISABLED_PENALTY`); where
 * nothing was found but by scattered letters the list is what it was (a slip of the verb, “delte”, still finds “Delete”); and where every command found takes
 * away there is none to go first: the first leads. Nothing is hidden and nothing is dropped.
 */
export function takesAwayOnlyWhereAsked<Row extends Listed>(found: Found<Row>[], typed: string): Found<Row>[] {
  const [first] = found
  if (!first || first.match.loose || !first.row.enabled || !takesAway(first.row.command) || asksToTakeAway(first.row.command, typed)) return found
  // Not to a command of the other interface that stands behind until its own word is typed: its greyed row says only where it belongs, and one that says what to do here leads.
  const at = found.findIndex((f) => !takesAway(f.row.command) && !(waitsElsewhere(f) && standsBehind(f, saidOf(typed))))
  return at > 0 ? withFirst(found, at) : found
}

// The icon sets.

/** True for the row of the icon set that the drawing is drawn in: its command is ticked. */
function isTheSetInUse(found: Found<Listed>): boolean {
  return found.is.iconSet === true && found.row.command.checked?.() === true
}

/** True when the word typed at `at` stands whole in the row's title. */
function saysOfItsTitle(found: Found<Listed>, at: number): boolean {
  const word = found.match.words?.[at]
  return word?.field === TITLE && word.whole
}

/**
 * THE ICON SET IN USE LEADS WHERE WHAT WAS TYPED NAMES NO SET. A set's command draws the whole drawing anew at once (../defs/themes.ts); the command of the set
 * that the drawing is drawn in redraws nothing and says so. “icon set”, “icon” and “theme” find every set alike, by what the sets share, and led with the
 * shortest title or the first of the registry: Enter redrew a drawing that nobody asked to redraw. So where the list leads with a set that is not in use and
 * what was typed names none, the set in use takes the first row, ticked, and no other row moves. In BOTH interfaces, as the rule above it: a first row that
 * changes something unasked.
 *
 * A TYPING NAMES A SET WHERE IT TELLS THE SETS APART, and there the order is what it was: it finds some sets and not every one (“slate”; “tiles”, which the
 * title of one set says and the second line of another), or it says a whole word of the title of the set that leads which the title of the set in use has not
 * got (“icon set factory”: “factory” is a keyword of every set and the name of one). A word that is only begun names none yet. The list is asked and no word
 * is written here: a set has a command of its own, also a set that comes while the app runs. Where only scattered letters found the sets, the list is what it was.
 *
 * READ LAST of the rules of one search (`searchRows` of ./model.ts): whichever rule put a set first, the row is still handed on.
 * @param commands what the list knows of every command it searches: how many sets there are
 */
export function theSetInUseLeads<Row extends Listed>(found: Found<Row>[], commands: readonly Known[]): Found<Row>[] {
  const [first] = found
  if (!first?.is.iconSet || first.match.loose || isTheSetInUse(first)) return found
  const at = found.findIndex(isTheSetInUse)
  if (at < 0) return found
  const namesTheFirst = (first.match.words ?? []).some((_, word) => saysOfItsTitle(first, word) && !saysOfItsTitle(found[at], word))
  const findsEverySet = found.filter((f) => f.is.iconSet).length === commands.filter((one) => one.is.iconSet).length
  return findsEverySet && !namesTheFirst ? withFirst(found, at) : found
}

/** "the", "a" or "an" before a name: “arrow to the reviewer” names the reviewer. */
const BEFORE_A_NAME = /^(?:the|an?)$/i

/** What was typed after the words of a pair whose command asks for a name. */
interface NamedAfter {
  /** The pair's words that what was typed goes on from: “arrow to” of “arrow to the reviewer”. */
  words: string
  /** The command that takes what follows them for a name. */
  command: string
  /** The name as it was typed, an article before it left out: “reviewer”. Empty while an article is all that follows the words. */
  name: string
  /** True where the words can also go on to a row of their own: “go to b” is Go to Build. */
  orARow: boolean
}

/** What follows the words of a pair whose command asks for a name, where what was typed goes on after them. */
function namedAfter(typed: string): NamedAfter | undefined {
  const said = asSaid(typed)
  for (const pair of STEPS_ASIDE) {
    const words = pair.thenAName ? pair.upTo?.find((wording) => said.startsWith(`${fold(wording)} `)) : undefined
    if (words === undefined) continue
    const after = typedWords(typed).slice(typedWords(words).length)
    const name = (BEFORE_A_NAME.test(after[0]) ? after.slice(1) : after).join(' ')
    return { words, command: pair.for, name, orARow: pair.thenAName === 'or a row of their own' }
  }
  return undefined
}

/**
 * The wordings after which a name follows for a command that asks for one, in the table's order: “go to”, “find”
 * and “where is” for the command that goes to something on the drawing, “arrow to” for the one that connects to
 * it. THE ONE EXPORTED READER of those words of ./stepsAside.ts: ./onDrawing.ts asks the finder what follows
 * them, so that no second list of them is written. In both interfaces: the words are the table's wherever they
 * are read; what the LIST does with them (`aNameAfter`) is AI factory's, as every rule here.
 * @param command the id of the command that takes the name
 */
export function wordingsANameFollows(command: string): readonly string[] {
  return STEPS_ASIDE.flatMap((pair) => (pair.thenAName !== undefined && pair.for === command ? (pair.upTo ?? []) : []))
}

/**
 * The words of a row's second line. A shape to add says that line again among its keywords (../defs/insert.ts),
 * so the field a word was found in does not tell whether the second line is all that holds it.
 */
function secondLineWords(row: Listed): Set<string> {
  return new Set(fold(commandHint(row.command.id) ?? '').split(/[^\p{L}\p{N}']+/u))
}

/**
 * True for a row that a pair's words found as its own words: it was found by more than scattered letters, and
 * each of the pair's words that it holds stands there whole, in what the row is CALLED OR FOUND BY and never
 * merely in its second line. “Go to Build” for “go to b”; not a shape whose second line says “goes”, which the
 * letters of “go” merely begin, and not one whose second line says “find” whole: after “find memory” Enter
 * never adds a “Dreaming”. A word of the title or of another name counts whatever the second line says.
 */
function isOfTheWords(found: Found<Listed>, words: string): boolean {
  const said = typedWords(fold(words))
  const held = (found.match.words ?? []).slice(0, said.length).flatMap((word, at) => (word.field >= 0 ? [{ ...word, said: said[at] }] : []))
  if (found.match.loose || held.length === 0 || !held.every((word) => word.whole)) return false
  const secondLine = secondLineWords(found.row)
  return held.every((word) => word.field === TITLE || word.field >= FIRST_NAME || !secondLine.has(word.said))
}

/**
 * “go to the reviewer”: what follows “go to” is the name of a shape, and the list knows no shape's name. Where
 * what was typed goes on after the words of a pair whose command asks for a name, the list begins with that
 * command's row as those words find it, while it can run, saying them and carrying the name: Enter opens its
 * dialog with the name in its field, so that the shape marked there is the one that was named. What was found
 * stands under it. After “go to” a wording can also name a view or a command: where a row is found that those
 * words are the own words of, the list is what it always was (“go to b” is Go to Build, and a greyed row stays
 * where its name puts it). After “arrow to”, with one shape selected, nothing but a name follows: the row leads
 * from the first letter of the name to its last. ONE search a key: the row is one command's, and is asked alone.
 * @param search the list for a typing, best first
 * @param find one command as a typing finds it, with its row
 */
export function aNameAfter<Row extends Listed>(typed: string, search: (typed: string) => Found<Row>[], find: (command: string, typed: string) => Found<Row> | undefined): Found<Row>[] {
  const found = search(typed)
  const after = readsWhatIsMeant() ? namedAfter(typed) : undefined
  if (!after || (after.orARow && found.some((f) => isOfTheWords(f, after.words)))) return found
  const named = find(after.command, after.words)
  if (!named?.row.enabled) return found
  const first = sayingThePair(named, after.words)
  return [after.name === '' ? first : { ...first, name: after.name }, ...found.filter((f) => f.row.command.id !== after.command)]
}

/** True for a row that what was typed says whole: its title or another name of it, or an everyday word of its shape. */
function isSaidWhole(found: Found<Listed>): boolean {
  return found.typedWhole || (found.everyday && holdsWhole(found.match))
}

/**
 * True when a command could be said whole by what was typed (`isSaidWhole`): it goes by exactly these words (its
 * title, another name of it or a title it had), or one of them is an everyday word of its shape. Asked before
 * anything is matched: where no command could be, the list of what follows an article is not searched at all.
 */
function couldBeSaidWhole({ by }: Known, typed: string): boolean {
  const said = asSaid(typed)
  if (by.own.some((field) => field.weight === AS_THE_TITLE && fold(field.text) === said)) return true
  const { everyday } = by
  return everyday !== undefined && typedWords(typed).some((word) => matchQuery(word, [everyday])?.words?.[0].whole === true)
}

/**
 * “a person” is “person”. Where the typing begins with "a" or "an" and the first row for what follows is said
 * whole (its title, another name of it, or an everyday word of its shape: “a backlog” is “backlog”), the article
 * is left out: the list is the list of what follows. Not "the" ("the agent" is the chat's agent in three titles),
 * and not before letters still being typed ("a p" is the list it was). ONE search a key: what follows is searched
 * only where some command could be said whole by it, and the whole typing only where its first row then is not.
 * @param commands what the list knows of every command it searches
 * @param search the list for a typing, best first
 */
export function withoutArticle<Row extends Listed>(typed: string, commands: readonly Known[], search: (typed: string) => Found<Row>[]): Found<Row>[] {
  const rest = typed.trim().replace(ARTICLE, '')
  if (readsWhatIsMeant() && rest !== typed.trim() && commands.some((command) => couldBeSaidWhole(command, rest))) {
    const named = search(rest)
    if (named[0] && isSaidWhole(named[0])) return named
  }
  return search(typed)
}

/** A letter or a digit: a title that goes on with one after what was typed has a word that is still being typed. */
const A_LETTER = /[\p{L}\p{N}]/u

/** The group of the commands that add something to a drawing. */
const ADDS_TO_A_DRAWING = 'Insert'

/**
 * Among the commands that one wording of ./alsoSaid.ts asks for alike, which lead a list one under the other: the first that adds to the drawing and can run
 * takes the first row from one that adds nothing. No other row moves.
 */
function whatAddsLeadsWhatIsAsked<Row extends Listed>(found: Found<Row>[]): Found<Row>[] {
  const isAsked = (f: Found<Row>) => f.is.kind === 'command' && f.typedWhole && f.alsoSaid
  const adds = (f: Found<Row>) => f.row.command.group === ADDS_TO_A_DRAWING
  const at = found.findIndex((f) => !isAsked(f) || (adds(f) && f.row.enabled))
  return at > 0 && isAsked(found[at]) && !adds(found[0]) ? withFirst(found, at) : found
}

/**
 * AFTER “/” THE SHAPE THAT WAS BEGUN LEADS. “/” is the key the app teaches for adding a shape by its name (./openedFor.ts). In a list opened by it a command
 * gives the first row to the first shape found that can run and whose name begins with what was typed: “data” and Enter played the data flow, by a whole word
 * further in a command's title, and laid no Database.
 *
 * A COMMAND THAT THE TYPING SAYS TO THE END OF A WORD KEEPS THE ROW: what was typed is its name whole or a word the tables give it (“chat”, “new”), or the
 * whole first word or words of its title (“open” of “Open diagram”, “use”). The app's hint says “/” finds every command too, and such a word means the
 * command; one letter more (“opencode”, “user”) is the shape. Such a command gives the row only to a shape whose name is what was typed. No other row moves.
 *
 * WHERE NO SHAPE TAKES THE ROW AND ONE WORDING ASKS FOR SEVERAL COMMANDS, THE ONE THAT ADDS TO THE DRAWING LEADS (`whatAddsLeadsWhatIsAsked`): a person who pressed
 * “/” is adding a shape, so “pack” is “My shapes…”, where the icons of a pack are placed from, and the tab of Settings that lists the packs stands right under it.
 *
 * AMONG BEGUN SHAPES THAT STAND BEHIND, THE FIRST OF THEIR TABLE TAKES THE ROW (`firstOfItsTable`): “blueprint” lays a Blueprint stage, not the shorter Blueprint end.
 *
 * READ AFTER EVERY OTHER RULE, and only where the list was opened by that key (`searchRows` of ./model.ts): a list opened any other way is for anything.
 */
export function aShapeBegunLeads<Row extends Listed>(found: Found<Row>[], typed: string): Found<Row>[] {
  const [first] = found
  if (first?.is.kind !== 'command') return found
  const said = asTyped(typed)
  const title = titleSaid(first.row.command)
  const isSaidToAWordsEnd = first.typedWhole || (title.startsWith(said) && !A_LETTER.test(title.charAt(said.length)))
  const isBegun = (name: string) => (isSaidToAWordsEnd ? name === said : name.startsWith(said))
  const heard = saidOf(typed)
  // A shape that leads only where it is named takes the row from no command by a name that is only begun.
  const begun = (f: Found<Row>): boolean => f.is.kind !== 'command' && f.row.enabled && !waitsToBeNamed(f, heard) && isBegun(asTyped(f.row.command.title))
  const at = found.findIndex(begun)
  return at > 0 ? withFirst(found, firstOfItsTable(found, at, begun)) : whatAddsLeadsWhatIsAsked(found)
}

/** Where the family of a command stands in the table of those that stand behind (`STANDS_BEHIND` of ./stepsAside.ts); -1 for a command of no such family. */
const rowBehind = (found: Found<Listed>): number => STANDS_BEHIND.findIndex((family) => family.commands.includes(found.row.command.id))

/**
 * The shapes of a pack that stand behind are found alike by the first word of their names, and the list then has the shortest name first: “blueprint” laid a
 * Blueprint end. Where the begun shape that was found first is of a family that stands behind, the begun shape whose family stands first in that table takes the
 * row: the table has a pack's shapes in the pack's own order. A begun shape of no such family keeps the row as it was found.
 * @param at where the begun shape that was found first stands
 */
function firstOfItsTable<Row extends Listed>(found: readonly Found<Row>[], at: number, begun: (one: Found<Row>) => boolean): number {
  if (rowBehind(found[at]) < 0) return at
  return found.reduce((first, one, index) => (begun(one) && rowBehind(one) >= 0 && rowBehind(one) < rowBehind(found[first]) ? index : first), at)
}

/** The words a question opens with, each as its words: what follows them is what is sought. */
const ASKS_HOW = ['how do i', 'how do you', 'how can i', 'how to'].map((opening) => opening.split(' '))

/** The marks a question ends with: at the end of its rest they are passed over, with the blanks between them. */
const ENDS_A_QUESTION = '?？.!'

/** A text without the marks a question ends with at its end. Read from the end, one character at a time: the cost grows with the text and no faster. */
function withoutEndMarks(text: string): string {
  let end = text.length
  while (end > 0 && (text[end - 1] === ' ' || ENDS_A_QUESTION.includes(text[end - 1]))) end--
  return text.slice(0, end)
}

/**
 * “how do I add a layer” asks for “add a layer”: the opening words of a question are not part of what is sought.
 * Typed before other words they are passed over, and the rest is found as if it were typed alone; typed with
 * nothing after them the typing is what it is (“how to” finds what it found). For every command and in both
 * interfaces: it speaks of what was typed, not of what a row is, so `searchRows` of ./model.ts reads it first and
 * every other rule of the commands reads what it hands on. THE DRAWING'S ITEMS HEAR THE REST TOO: the page
 * (src/ui/CommandPalette.tsx) hands it to the finder and to the rule of who leads (./onDrawing.ts), so a question
 * finds on the drawing what its rest finds, and the same row leads. The marks on a row lie on the letters of its
 * title, or of an item's name, that the rest found.
 *
 * SO A QUESTION INHERITS THE FIRST ROW OF ITS REST, AND ITS ENTER DOES WHAT THE REST'S ENTER DOES: the list shows
 * the row before Enter is pressed, with its title and its key, and that row IS the answer to “how do I …”. “how
 * do i add a layer” and Enter adds a layer exactly as “add a layer” and Enter does, as one step of Undo. A whole
 * question used to find nothing, or something unrelated, which is worse.
 *
 * A person ends a question with a mark: where the opening words were passed over, the marks at the END of the
 * rest are passed over too: “?”, the wide “？”, a full stop and “!”, however many, with the blanks between them
 * (“how do i add a layer?!” is “add a layer”); and a “¿” straight before the opening words goes with them. A
 * typing with no opening words keeps every mark, and so does one that is its opening words and marks alone.
 * @returns what was typed without the opening words of a question and its end marks, or what was typed
 */
export function withoutQuestion(typed: string): string {
  const words = typedWords(typed.trimStart().replace(/^¿+/, ''))
  const asked = ASKS_HOW.find((opening) => words.length > opening.length && opening.every((word, at) => fold(words[at]) === word))
  const rest = asked ? withoutEndMarks(words.slice(asked.length).join(' ')) : ''
  return rest === '' ? typed : rest
}
