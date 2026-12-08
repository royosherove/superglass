import { nameKey } from '../model/shapeFilter'
import type { ID } from '../model/types'
import { runRound } from './explained'
import type { RunOfWords } from './explained'
import type { DocumentIndex, Index, Item } from './items'

/**
 * What a typing finds among the items of ./items.ts, at a key: ONE pass over them, each asked by `indexOf` alone.
 *
 * HOW IT MATCHES. Each typed word is found IN THE NAME, as an unbroken run anywhere in it and whatever the
 * capitals ("pay", "ment" and "PAY" find "Payment service"), or it BEGINS A WORD OF WHAT THE SHAPE IS ("db",
 * "cylinder", "s3"), or, failing both, it BEGINS A WORD OF THE EXPLANATION THE SHAPE SHOWS (prose holds "in"
 * and "an" inside nearly every word, so letters inside a word of it find nothing). An item is found where every
 * word is, one way or another ("s3 logs" is the S3 bucket called "Logs"). Letters scattered through a name find
 * nothing: "tile" is not "Client files".
 *
 * THE LADDER says how well: the lower the rung, the better. It is read the same for an item's name and for a
 * command's title (src/commands/palette/onDrawing.ts), which is how the list of commands knows who leads.
 */

/**
 * 1: the name IS the typing. 2: it begins with the typing. Else word by word, the rung of the weakest word:
 * 3: the word begins a word of the name; 4: it stands inside a word of it; 5 (items alone): it is found only by
 * what the shape is; 6 (items alone): it is found only in the explanation the shape shows.
 */
export type Rung = 1 | 2 | 3 | 4 | 5 | 6

/** The rung of an item that a typed word finds by its explanation alone: under every hit by a name or by what a shape is. */
export const BY_EXPLANATION = 6

/** The last rung on which every typed word begins a word of the name: on the next a word stands inside one. */
export const BY_A_BEGINNING = 3

/** A stretch of a name that was typed: from a letter up to, not including, another. */
export type Run = readonly [from: number, to: number]

export interface Found {
  item: Item
  rung: Rung
  /** The typed parts of the name, in the order they stand; none where the name's letters cannot be counted off its key. */
  runs: readonly Run[]
  /** What the shape is, in the words that found it, where the name does not hold everything typed. */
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
}

export interface Listed {
  rows: Found[]
  /** How many were found in all. */
  total: number
  /** How many of them a name or what the shape is found: the others were found by an explanation alone. */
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
 * The rung of a name, or of a command's title, for a typing: 1 to 4, or null where a typed word is not in it.
 * @param key the name as it is compared (`nameKey`)
 * @param typed the typing as it is compared (`asTyped`); not empty
 */
export function nameRung(key: string, typed: string): 1 | 2 | 3 | 4 | null {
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

/** An item as a typing finds it and how far down the list it stands for it (the less the better); null where a word is found nowhere. */
function foundBy(item: Item, typed: string, words: readonly string[]): { found: Omit<Found, 'away'>; order: number } | null {
  // A name whose lower case has another count of letters (a few scripts) is found, and no part of it is marked.
  const counted = item.key.length === item.name.length
  if (item.key !== '' && (item.key === typed || item.key.startsWith(typed))) {
    return { found: { item, rung: item.key === typed ? 1 : 2, runs: counted ? [[0, typed.length]] : [] }, order: item.key === typed ? 1 : 2 }
  }
  let rung: 3 | 4 | 5 | typeof BY_EXPLANATION = 3
  let kind = -1
  let explained: RunOfWords | undefined
  const runs: Run[] = []
  for (const word of words) {
    const place = placeIn(item.key, word)
    if (place) {
      runs.push([place.at, place.at + word.length])
      if (!place.begins && rung === 3) rung = 4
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
    if (!explanation || !there?.begins) return null
    rung = BY_EXPLANATION
    explained ??= runRound(explanation, there.at, word.length)
  }
  // Found by what it is alone: the nearer the word a person means by it (./items.ts lists them so), the higher.
  const also = kind >= 0 ? item.kinds[kind].said : undefined
  return { found: { item, rung, runs: counted ? joined(runs) : [], ...(also ? { also } : {}), ...(explained ? { explained } : {}) }, order: rung + (kind + 1) / 100 }
}

/** The rows that are answered: those that cannot be gone to last, then the cut. */
function listed(found: ReadonlyArray<Omit<Found, 'away'>>, { limit, away }: FindOptions): Listed {
  const rows = found.map((one) => ({ ...one, away: away(one.item.id) }))
  const named = rows.filter((row) => row.rung !== BY_EXPLANATION).length
  return { rows: [...rows.filter((row) => !row.away), ...rows.filter((row) => row.away)].slice(0, limit), total: rows.length, named }
}

/** What a typing finds among items, the best first: by the ladder, and among equals in the order the items stand in. */
function foundAmong(items: readonly Item[], typed: string): Array<Omit<Found, 'away'>> {
  const asked = asTyped(typed)
  const words = asked.split(' ')
  const found = items.flatMap((item, read) => {
    const one = foundBy(item, asked, words)
    return one ? [{ ...one, read }] : []
  })
  found.sort((a, b) => a.order - b.order || a.read - b.read)
  return found.map((one) => one.found)
}

/**
 * What a typing finds in the open diagram, the best first: by the ladder, and among equals in the order a person
 * reads the diagram.
 * @param typed what was typed, as it was typed; something
 */
export function findItems(index: Index, typed: string, options: FindOptions): Listed {
  return listed(foundAmong(index.items, typed), options)
}

/**
 * What a typing finds in the document's other drawings, the best first: by the same ladder, and among equals the
 * drawing nearest the top first. None is said to be out of hand: what keeps a hand from a shape is known once
 * its drawing is open.
 * @param limit how many rows are answered at the most
 */
export function findElsewhere(index: Pick<DocumentIndex, 'elsewhere'>, typed: string, limit: number): Listed {
  return listed(foundAmong(index.elsewhere, typed), { limit, away: () => false })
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
