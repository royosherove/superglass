import { fold } from '../commands/fuzzy'
import type { StepsAside } from '../commands/palette/stepsAside'
import { RUN_THE_WALKS } from './shapeMoves'

/**
 * Which typing a new shape takes from another row in the list of commands: each typing of the shape, and each
 * typing of another shape that it may answer, is asked of each of the four lists by both doors with the shape
 * in it, and without the shape only where the shape leads. One line says the typings that share what led and
 * where, what led, and what kind of row that is. Under it stands the line that keeps the older row first, ready
 * to type: a pair of the table of pairs; and, where both are shapes of cloud packs and the walks of those packs
 * hold the lists that moved, the line of the table of the pack that says the move instead. Where the asker can
 * lay a pair behind the table of pairs, each pair is laid and the typings of its line are asked once more: the
 * line says whether the pair keeps the older row. This file loads no list: whoever asks hands the askings.
 * Nothing is written.
 */

/** The four lists of commands, each with the interface and the state that make it and the words that say it in a line. */
export const LISTS = [
  { shell: 'full', state: 'B0', said: 'the classic UI in AI factory' },
  { shell: 'full', state: 'BASIC', said: 'the classic UI in Basic' },
  { shell: 'lean', state: 'B0', said: 'the simple UI in AI factory' },
  { shell: 'lean', state: 'BASIC', said: 'the simple UI in Basic' },
] as const

export type List = (typeof LISTS)[number]

/** The two doors of a list, each with the words that say it in a line: the key that adds a shape by its name, and any other. */
const DOORS = [
  { toAddAShape: false, said: 'opened by any other door' },
  { toAddAShape: true, said: 'opened to add a shape' },
] as const

/** The typings that are asked for one shape at the most, its own first. */
export const TYPINGS_MOST = 400

/** The table of pairs and the table of the cloud packs, as a line names them. */
const PAIRS = 'STEPS_ASIDE (src/commands/palette/stepsAside.ts)'
const TABLE = 'WITHIN_THE_PACK (src/commands/palette/makerPacksWalks.ts)'

const WHEN: StepsAside['when'] = 'whether or not the other can run'

/** The words of what is said, in small letters. */
const wordsOf = (said: string): string[] => [...new Set(fold(said).split(/[^\p{L}\p{N}]+/u).filter((word) => word !== ''))]

/**
 * The typings of two words that a shape says of itself, each once: a word of its hint with a word of its name
 * or its label, both whole, in either order. The shape answers such a typing where a row led that holds both
 * words too.
 */
export function typingsOfTwoWords(shape: { name: string; label: string; hint: string }): string[] {
  const named = wordsOf(`${shape.name} ${shape.label}`)
  return [...new Set(wordsOf(shape.hint).flatMap((hinted) => named.filter((word) => word !== hinted).flatMap((word) => [`${hinted} ${word}`, `${word} ${hinted}`])))]
}

/** A row of a list: a command by its id and its title, with the id of its shape where it adds one. */
export interface Row {
  id: string
  title: string
  shape?: string
}

/** What a typing led to without the new shape: the first row, and the row that Enter runs; no `to` where nothing led. */
export interface Led {
  first?: Row
  to?: Row
}

/** A pair as a line says it: a row of the table of pairs without its why. */
export type Pair = Omit<StepsAside, 'why'>

/** What the lines are made from: the command of the shape, its typings and those that it shares, and the askings. */
export interface ListsAsked {
  draft: Row
  typings: readonly string[]
  /** The typings of two words that the shape says of itself and that are on the way to no name: the walks of the cloud packs ask none of them. */
  ofTwoWords: readonly string[]
  shared: readonly string[]
  /** What a typing leads to in a list with the shape in it. */
  leads: (list: List, toAddAShape: boolean, typed: string) => Row | undefined
  /** What the typing led to in the same list without the shape. */
  led: (list: List, toAddAShape: boolean, typed: string) => Led
  /** Whether the shape only took the row as every shape does whose name was begun after the key that adds a shape: that is no move. */
  begunAfterTheKey: (toAddAShape: boolean, typed: string, first: Row | undefined) => boolean
  ofACloudPack: (shape: string) => boolean
  cameAfterTheCloudPacks: (shape: string) => boolean
  /** What `ask` answers while one pair lies behind the table of pairs; left out where no pair can be laid: a line then says that its pair was not tried. */
  withThePair?: <T>(pair: Pair, ask: () => T) => T
}

/** What kind of row led, and what the walks of the cloud packs make of it for a new shape of such a pack. */
const KINDS = {
  cloud: { said: 'a shape of a cloud pack led', walks: 'the walks of the cloud packs read it' },
  other: { said: 'another row led', walks: 'the walks of the cloud packs read it' },
  later: { said: 'a shape led that came after the cloud packs', walks: 'no walk reads it and no row turns red' },
} as const

/** What a line of typings of two words says in place of what the walks read. */
const NO_WALK_READS = 'no walk reads a typing of two words and no row turns red'

const quoted = (said: string): string => `'${said.replaceAll('\\', '\\\\').replaceAll("'", "\\'")}'`
const each = (said: readonly string[]): string => `[${said.map(quoted).join(', ')}]`

/** The place of a list opened by a door, among all of them. */
const placeOf = (list: number, door: number): number => list * DOORS.length + door
const EVERYWHERE = LISTS.length * DOORS.length
const inBasic = (place: number): boolean => LISTS[Math.floor(place / DOORS.length)].state === 'BASIC'

/** Where a typing moved: said short where all four lists moved by both doors, else which lists by which door. */
function where(places: readonly number[]): string {
  if (places.length === EVERYWHERE) return 'in all four lists by both doors'
  const lists = (doors: readonly number[]): string[] => LISTS.filter((_, list) => DOORS.every((_, door) => places.includes(placeOf(list, door)) === doors.includes(door))).map((list) => list.said)
  const groups = [
    { lists: lists([0, 1]), by: 'by both doors' },
    { lists: lists([0]), by: DOORS[0].said },
    { lists: lists([1]), by: DOORS[1].said },
  ]
  return `in ${groups.filter((group) => group.lists.length > 0).map((group) => `${group.lists.join(' and ')} ${group.by}`).join('; ')}`
}

/** The part of the table of the cloud packs that holds these places: all four lists by both doors, or the two lists of Basic alone by both doors. */
function partOf(places: readonly number[]): 'inTheLists' | 'inBasicToo' | undefined {
  if (places.length === EVERYWHERE) return 'inTheLists'
  return places.length === EVERYWHERE / 2 && places.every(inBasic) ? 'inBasicToo' : undefined
}

/** The pair that keeps a line: it ends with the typings of the line that begin no other typing of the line, and holds in Basic too where a list of Basic moved. */
function pairOf(draft: Row, led: Row, typed: readonly string[], places: readonly number[]): Pair {
  const upTo = typed.filter((one) => !typed.some((other) => other !== one && other.startsWith(one)))
  return { aside: draft.id, for: led.id, when: WHEN, upTo, ...(places.some(inBasic) ? { inBasicToo: true as const } : {}) }
}

/** A pair as a row of the table of pairs, without its why. */
const asARow = (pair: Pair): string => `{ aside: ${quoted(pair.aside)}, for: ${quoted(pair.for)}, when: ${quoted(pair.when)}, upTo: ${each(pair.upTo ?? [])}${pair.inBasicToo ? ', inBasicToo: true' : ''} }`

/** The lines of the typings that the shape takes from another row, each with the line that keeps it, then what was asked, and the two lines that end them. */
export function listsLines({ draft, typings, ofTwoWords, shared, leads, led, begunAfterTheKey, ofACloudPack, cameAfterTheCloudPacks, withThePair }: ListsAsked): string[] {
  const all = [...typings, ...ofTwoWords, ...shared]
  const asked = all.slice(0, TYPINGS_MOST)
  const taken = new Map<string, Map<string, { row: Row; places: number[] }>>()
  let made = 0
  LISTS.forEach((list, at) => {
    DOORS.forEach(({ toAddAShape }, door) => {
      for (const typed of asked) {
        made += 1
        if (leads(list, toAddAShape, typed)?.id !== draft.id) continue
        made += 1
        const was = led(list, toAddAShape, typed)
        if (was.to === undefined || begunAfterTheKey(toAddAShape, typed, was.first)) continue
        const from = taken.get(typed) ?? new Map<string, { row: Row; places: number[] }>()
        const row = from.get(was.to.id) ?? { row: was.to, places: [] }
        row.places.push(placeOf(at, door))
        taken.set(typed, from.set(was.to.id, row))
      }
    })
  })
  const twoWords = new Set(ofTwoWords)
  const moved = new Map<string, { led: Row; places: number[]; typed: string[]; unread: boolean }>()
  for (const typed of asked) {
    for (const { row, places } of taken.get(typed)?.values() ?? []) {
      const unread = twoWords.has(typed)
      const key = `${row.id} ${places.join(' ')} ${unread}`
      const line = moved.get(key) ?? { led: row, places, typed: [], unread }
      line.typed.push(typed)
      moved.set(key, line)
    }
  }
  const ofACloud = (row: Row): boolean => row.shape !== undefined && ofACloudPack(row.shape)
  const kindOf = (row: Row): keyof typeof KINDS => (ofACloud(row) ? 'cloud' : row.shape !== undefined && cameAfterTheCloudPacks(row.shape) ? 'later' : 'other')
  const own = Math.min(typings.length + ofTwoWords.length, asked.length)
  const two = Math.max(0, own - typings.length)
  /** The pair of a line, laid: each typing of the line is asked again in each list of the line, and the pair keeps where the older row leads for all of them. */
  const tried = (pair: Pair, line: { led: Row; places: number[]; typed: string[] }): string => {
    if (withThePair === undefined) return 'not tried'
    const lost = withThePair(pair, () =>
      line.places.flatMap((place) =>
        line.typed.flatMap((typed) => {
          made += 1
          const to = leads(LISTS[Math.floor(place / DOORS.length)], DOORS[place % DOORS.length].toAddAShape, typed)
          return to?.id === line.led.id ? [] : [{ place, typed, to }]
        }),
      ),
    )
    if (lost.length === 0) return 'KEPT'
    const [{ typed, to }] = lost
    return `NOT KEPT BY THIS PAIR ALONE ${where([...new Set(lost.map((one) => one.place))])}: "${typed}" leads to ${to === undefined ? 'no row' : to.id === draft.id ? 'this shape' : `${to.title} (${to.id})`} there`
  }
  const above = [...moved.values()].flatMap((line) => {
    const kind = KINDS[kindOf(line.led)]
    const part = ofACloud(draft) && ofACloud(line.led) && !line.unread ? partOf(line.places) : undefined
    const shape = line.led.shape
    const pair = pairOf(draft, line.led, line.typed, line.places)
    return [
      `lists: ${line.typed.map((typed) => `"${typed}"`).join(', ')}: ${where(line.places)}: ${line.led.title} (${line.led.id}) -> this shape: ${ofACloud(draft) ? `${kind.said}: ${line.unread ? NO_WALK_READS : kind.walks}` : kind.said}.`,
      `lists: to keep it, a pair of ${PAIRS} without its why: ${asARow(pair)}: the older row keeps its place and this shape stands under it: ${tried(pair, line)}.`,
      ...(part && shape !== undefined ? [`lists: or, to say the move in place of keeping the row, a line of ${part} of ${TABLE}: ${quoted(shape)}: ${each([...line.typed].sort())},`] : []),
    ]
  })
  return [
    ...above,
    ...(asked.length < all.length ? [`lists: STOPPED: ${asked.length} of ${all.length} typings were asked, those of this shape first: the rest was not asked.`] : []),
    `lists: ${asked.length} typings asked in ${LISTS.length} lists by ${DOORS.length} doors, ${own} of this shape${two > 0 ? `, ${two} of them of two words that it says of itself,` : ''} and ${asked.length - own} of other shapes that it may answer: ${made} lists made: ${moved.size === 0 ? 'no typing is taken from another row' : moved.size === 1 ? 'one line of typings above' : `${moved.size} lines of typings above`}.`,
    ...(moved.size > 0 ? ['lists: a typed row of a test may pin a typing that the shape takes: the command cannot know which.'] : []),
    RUN_THE_WALKS,
  ]
}
