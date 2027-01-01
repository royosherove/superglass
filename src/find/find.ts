import { nameKey } from '../model/shapeFilter'
import type { ID } from '../model/types'
import { runRound } from './explained'
import type { RunOfWords } from './explained'
import type { DocumentIndex, Index, Item } from './items'
import { readingsOf, typedAsOne } from './asOneWord'
import { wordSlippedFrom } from './oneSlip'

/**
 * What a typing finds among the items of ./items.ts, at a key: ONE pass over them, each asked by `indexOf` alone.
 *
 * HOW IT MATCHES. Each typed word is found IN THE NAME, as an unbroken run anywhere in it and whatever the
 * capitals ("pay", "ment" and "PAY" find "Payment service"), or it BEGINS A WORD OF WHAT THE SHAPE IS ("db",
 * "cylinder", "s3"), or, failing both, it BEGINS A WORD OF THE EXPLANATION THE SHAPE SHOWS (prose holds "in"
 * and "an" inside nearly every word, so letters inside a word of it find nothing). Where a phase draws a shape
 * by another name than it starts with, a word that the drawn name does not hold is looked for in the name it
 * starts with, as in the drawn one, before what the shape is. An item is found where every word is, one way or another ("s3 logs" is the S3 bucket called "Logs"). Letters scattered through a name find
 * nothing: "tile" is not "Client files". A typed word that is found none of these ways may be words of the name typed as one ("paymentservice").
 * Where a typing finds nothing so, one of its words may be a word of the name with one slip of the finger in it (./oneSlip.ts): "west load balancr" is "West
 * load balancer". Words typed with hyphens between them are read as they are written and as words of their own ("payment-service"), whichever finds the item better.
 *
 * THE LADDER says how well: the lower the rung, the better. It is read the same for an item's name and for a
 * command's title (src/commands/palette/onDrawing.ts), which is how the list of commands knows who leads.
 */

/**
 * 1: the name IS the typing. 2: it begins with the typing. Else word by word, the rung of the weakest word:
 * 3: the word begins a word of the name; 4: it stands inside a word of it; 5 (items alone): it is found only by
 * what the shape is; 6 (items alone): it is found only in the explanation the shape shows; 7 (items alone): it is
 * words of the name typed as one; 8 (items alone): one typed word is a word of the name with a slip in it.
 */
export type Rung = 1 | 2 | 3 | 4 | 5 | 6 | 7 | 8

/** The rung of an item that a typed word finds by its explanation alone: under every hit by a name or by what a shape is. */
export const BY_EXPLANATION = 6

/** The rung of an item that words of its name typed as one find: under everything that is found without them. */
const BY_WORDS_AS_ONE = 7

/** The rung of an item whose name has a typed word but for one slip: no such item is found where the drawing holds what was typed. */
export const BY_A_SLIP = 8

/** The last rung on which every typed word begins a word of the name: on the next a word stands inside one. */
export const BY_A_BEGINNING = 3

/** A stretch of a name that was typed: from a letter up to, not including, another. */
export type Run = readonly [from: number, to: number]

export interface Found {
  item: Item
  rung: Rung
  /** The typed parts of the name, in the order they stand; none where the name's letters cannot be counted off its key. */
  runs: readonly Run[]
  /** The name the shape starts with or what the shape is, in the words that found it, where the name does not hold everything typed. */
  also?: string
  /** The run of words of its explanation round the first typed word found there alone. */
  explained?: RunOfWords
  /** True for an item that cannot be gone to (./words.ts says why in its row): it is listed last. */
  away: boolean
}

export interface FindOptions {
  /** How many rows are answered at the most. */
  limit: number
  /** Whether an item cannot be gone to. Read BEFORE the cut to `limit`: rows that cannot be gone to never hide one that can. */
  away: (id: ID) => boolean
  /** True where a name that was typed with a slip is not looked for. */
  asTypedOnly?: boolean
}

export interface Listed {
  rows: Found[]
  /** How many were found in all. */
  total: number
  /** How many of them a name or what the shape is found: the others were found by an explanation, or by words of a name typed as one. */
  named: number
}

const ARTICLE = /^(?:the|an?) (?=.)/

/** A typing as it is compared: one space between its words, lower case, and "the", "a" or "an" at its head left out where something follows. */
export function asTyped(typed: string): string {
  return nameKey(typed).replace(ARTICLE, '')
}

const LETTER = /[\p{L}\p{N}]/u

/** Where a typed word stands in a name, and whether it begins a word there; the first place that begins one, else the first. */
function placeIn(key: string, word: string): { at: number; begins: boolean } | null {
  let first = -1
  for (let at = key.indexOf(word); at >= 0; at = key.indexOf(word, at + 1)) {
    if (at === 0 || !LETTER.test(key[at - 1])) return { at, begins: true }
    if (first < 0) first = at
  }
  return first < 0 ? null : { at: first, begins: false }
}

/**
 * The rung of a name, or of a command's title, for a typing: 1 to 4, or null where a typed word is not in it, read as it is written or with its hyphens as
 * breaks between words.
 * @param key the name as it is compared (`nameKey`)
 * @param typed the typing as it is compared (`asTyped`); not empty
 */
export function nameRung(key: string, typed: string): 1 | 2 | 3 | 4 | null {
  const [asWritten, apart] = readingsOf(typed)
  return rungOfReading(key, asWritten) ?? (apart === undefined ? null : rungOfReading(key, apart))
}

/** Whether a name has every typed word, one of them with a slip in it. Both as they are compared. */
export function isNamedWithASlip(key: string, typed: string): boolean {
  return readingsOf(typed).some((said) => {
    const unfound = said?.split(' ').filter((word) => !placeIn(key, word)) ?? []
    return unfound.length === 1 && wordSlippedFrom(key, unfound[0]) !== undefined
  })
}

/** That rung for one reading of a typing. */
function rungOfReading(key: string, typed: string): 1 | 2 | 3 | 4 | null {
  if (key === typed) return 1
  if (key.startsWith(typed)) return 2
  let weakest: 3 | 4 = 3
  for (const word of typed.split(' ')) {
    const place = placeIn(key, word)
    if (!place) return null
    if (!place.begins) weakest = 4
  }
  return weakest
}

/** The parts of a name that a typed word is, where it is words of the name typed as one; null where it is not. */
const partsAsOne = (word: string, key: string): Run[] | null => typedAsOne(word, key)?.map((at): Run => [at, at + 1]) ?? null

/** The typed parts of a name, joined where they touch. */
function joined(runs: Run[]): Run[] {
  const out: Array<[number, number]> = []
  for (const [from, to] of [...runs].sort((a, b) => a[0] - b[0])) {
    const last = out.at(-1)
    if (last && from <= last[1]) last[1] = Math.max(last[1], to)
    else out.push([from, to])
  }
  return out
}

/** Where an item stands that the name it starts with found: under every one whose drawn name says the typing as well, over the next rung. */
const UNDER_DRAWN = 0.5

/** The rung of a typing that is a name, or that one begins with; null where it is neither. */
const headRung = (key: string, typed: string): 1 | 2 | null => (key === '' ? null : key === typed ? 1 : key.startsWith(typed) ? 2 : null)

/** An item as a typing finds it, and how far down the list it stands for it: the less the better. */
interface Standing {
  found: Omit<Found, 'away'>
  order: number
}

/** True where a part of an item's name can be marked: a name whose lower case has another count of letters (a few scripts) is found, and no part of it is marked. */
const isCounted = (item: Item): boolean => item.key.length === item.name.length

/** An item whose name is the typing or begins with it: the drawn name, else the one it starts with where the drawn one does not hold the typing. */
function foundByHead(item: Item, typed: string): Standing | null {
  const head = headRung(item.key, typed)
  if (head !== null) return { found: { item, rung: head, runs: isCounted(item) ? [[0, typed.length]] : [] }, order: head }
  const { startsAs } = item
  const before = startsAs && nameRung(item.key, typed) === null ? headRung(startsAs.key, typed) : null
  return startsAs && before !== null ? { found: { item, rung: before, runs: [], also: startsAs.name }, order: before + UNDER_DRAWN } : null
}

/** An item whose name, as it is drawn or as it starts, has the typed word `slipped` but for one slip: as the typing finds it with that word put right, under everything that is found as it is typed. */
function foundByASlip(item: Item, words: readonly string[], slipped: string): Standing | null {
  const meant = wordSlippedFrom(item.key, slipped) ?? (item.startsAs && wordSlippedFrom(item.startsAs.key, slipped))
  if (meant === undefined) return null
  const right = words.map((word) => (word === slipped ? meant : word))
  const one = foundBy(item, right.join(' '), right, false)
  return one && { found: { ...one.found, rung: BY_A_SLIP }, order: BY_A_SLIP + one.order / 10 }
}

/**
 * An item as a typing finds it; null where a word is found nowhere.
 * @param slips whether one of the words may be a word of its name with a slip in it
 */
function foundBy(item: Item, typed: string, words: readonly string[], slips: boolean): Standing | null {
  const byHead = foundByHead(item, typed)
  if (byHead) return byHead
  const { startsAs } = item
  let rung: 3 | 4 | 5 | typeof BY_EXPLANATION | typeof BY_WORDS_AS_ONE = 3
  let kind = -1
  let byStart = false
  let explained: RunOfWords | undefined
  const runs: Run[] = []
  for (const word of words) {
    const place = placeIn(item.key, word)
    if (place) {
      runs.push([place.at, place.at + word.length])
      if (!place.begins && rung === 3) rung = 4
      continue
    }
    const inStart = startsAs ? placeIn(startsAs.key, word) : null
    if (inStart) {
      byStart = true
      if (!inStart.begins && rung === 3) rung = 4
      continue
    }
    const by = item.kinds.findIndex((one) => one.starts.includes(` ${word}`))
    if (by >= 0) {
      if (rung < 5) rung = 5
      kind = Math.max(kind, by)
      continue
    }
    const explanation = item.explained
    const there = explanation ? placeIn(explanation.key, word) : null
    if (explanation && there?.begins) {
      if (rung < BY_EXPLANATION) rung = BY_EXPLANATION
      explained ??= runRound(explanation, there.at, word.length)
      continue
    }
    const parts = partsAsOne(word, item.key)
    if (!parts && !(startsAs && partsAsOne(word, startsAs.key))) return slips ? foundByASlip(item, words, word) : null
    rung = BY_WORDS_AS_ONE
    if (parts) runs.push(...parts)
    else byStart = true
  }
  // Found by what it is alone: the nearer the word a person means by it (./items.ts lists them so), the higher.
  const also = [byStart ? startsAs?.name : undefined, item.kinds[kind]?.said].filter((said) => said !== undefined).join(', ')
  return { found: { item, rung, runs: isCounted(item) ? joined(runs) : [], ...(also ? { also } : {}), ...(explained ? { explained } : {}) }, order: rung + (kind + 1) / 100 + (byStart ? UNDER_DRAWN : 0) }
}

/** The rows that are answered: those that cannot be gone to last, then the cut. */
function listed(found: ReadonlyArray<Omit<Found, 'away'>>, { limit, away }: FindOptions): Listed {
  const rows = found.map((one) => ({ ...one, away: away(one.item.id) }))
  const named = rows.filter((row) => row.rung < BY_EXPLANATION).length
  return { rows: [...rows.filter((row) => !row.away), ...rows.filter((row) => row.away)].slice(0, limit), total: rows.length, named }
}

/**
 * What a typing finds among items, the best first: by the ladder; among equals those that it finds as it is written before those that it finds with its
 * hyphens read as breaks between words, and then in the order the items stand in.
 * @param slips whether a word of a name may be typed with a slip
 */
function foundReading(items: readonly Item[], typed: string, slips: boolean): Array<Omit<Found, 'away'>> {
  const readings = readingsOf(asTyped(typed)).flatMap((said, reading) => (said === undefined ? [] : [{ said, words: said.split(' '), reading }]))
  const found = items.flatMap((item, read) => {
    const ways = readings.flatMap(({ said, words, reading }) => {
      const one = foundBy(item, said, words, slips)
      return one ? [{ ...one, reading, read }] : []
    })
    return ways.length > 1 && ways[1].order < ways[0].order ? [ways[1]] : ways.slice(0, 1)
  })
  found.sort((a, b) => a.order - b.order || a.reading - b.reading || a.read - b.read)
  return found.map((one) => one.found)
}

/** What a typing finds among items as it is typed; where that is nothing, the names that it is with one slip, unless they are not looked for. */
function foundAmong(items: readonly Item[], typed: string, { asTypedOnly }: Pick<FindOptions, 'asTypedOnly'>): Array<Omit<Found, 'away'>> {
  const found = foundReading(items, typed, false)
  return found.length > 0 || asTypedOnly ? found : foundReading(items, typed, true)
}

/**
 * What a typing finds in the open diagram, the best first: by the ladder, and among equals in the order a person
 * reads the diagram.
 * @param typed what was typed, as it was typed; something
 */
export function findItems(index: Index, typed: string, options: FindOptions): Listed {
  return listed(foundAmong(index.items, typed, options), options)
}

/**
 * What a typing finds in the document's other drawings, the best first: by the same ladder, and among equals the
 * drawing nearest the top first. None is said to be out of hand: what keeps a hand from a shape is known once
 * its drawing is open.
 * @param limit how many rows are answered at the most
 * @param asTypedOnly true where a name that was typed with a slip is not looked for
 */
export function findElsewhere(index: Pick<DocumentIndex, 'elsewhere'>, typed: string, limit: number, asTypedOnly = false): Listed {
  return listed(foundAmong(index.elsewhere, typed, { asTypedOnly }), { limit, away: () => false })
}

/**
 * Every item, in the order a person reads the diagram: what a dialog lists before anything is typed. Nothing of
 * a name was typed, so each stands on the last rung.
 */
export function everyItem(index: Index, options: FindOptions): Listed {
  return listed(
    index.items.map((item) => ({ item, rung: 5, runs: [] })),
    options,
  )
}
