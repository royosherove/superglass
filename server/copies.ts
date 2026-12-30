import { realpathSync } from 'node:fs'
import { isFoundId, isRecord } from '../src/api/fields'
import { behindOf, copiesByOriginal } from '../src/api/copiesCheck'
import type { CopiesBehind, CopiesRead } from '../src/api/copiesCheck'
import { ringOf } from '../src/api/copyOrder'
import type { Follows } from '../src/api/followSaid'
import { MOST_THINGS_OF_ORIGINALS, thingsOf } from '../src/api/originals'
import type { Originals } from '../src/api/originals'
import { samePrints } from '../src/model/copyBehind'
import { isOriginalId } from '../src/model/copyPrint'
import type { ArchDocument, ID } from '../src/model/types'
import { LIMITS } from '../src/model/validate'
import { layFile, textOf } from './keptFolder'

/**
 * WHICH DIAGRAM OF THE WORKSPACE TOOK A COPY OF WHICH: the file `.copies.json` beside the drawings,
 * `{ "town": { "g1": { "of": "bakery" } } }`. An operation that puts a copy in, or brings one up to date, writes
 * there, and nothing else does. With `"live": true` somebody asked that the copy follows its original by itself
 * (./copiesFollow.ts): it does where the drawing says so too (`copyLive`), so an undo there ends it.
 *
 * A drawing says of itself what its copies are of, and a drawing may be anybody's. So what is told of an original
 * goes by this file: `check` says of a copy that it is behind, and a change of an original names the diagrams that
 * hold a copy of it, only where the workspace noted that this diagram took one of that one.
 */

export const COPIES_FILE = '.copies.json'

/** The most bytes that the file is read to. */
const MOST_BYTES = 8 * 1024 * 1024

/** What is noted of one copy. */
interface NotedCopy {
  of: string
  live?: true
}

/** By the diagram that holds them: what is noted of each copy, by the id of the diagram inside. */
type Noted = Map<string, Map<string, NotedCopy>>

const sameNote = (a: NotedCopy | undefined, b: NotedCopy): boolean => a?.of === b.of && a.live === b.live

/** The folder as it lies: a workspace may be reached through a link, and nothing within it is read through one. */
function folderOf(dir: string): string | undefined {
  try {
    return realpathSync(dir)
  } catch {
    return undefined
  }
}

function readNoted(dir: string): Noted {
  const noted: Noted = new Map()
  const folder = folderOf(dir)
  const text = folder === undefined ? null : textOf(folder, COPIES_FILE, MOST_BYTES)
  let all: unknown
  try {
    all = text === null ? undefined : JSON.parse(text)
  } catch {
    return noted
  }
  if (!isRecord(all)) return noted
  for (const [holder, copies] of Object.entries(all)) {
    if (!isFoundId(holder) || !isRecord(copies)) continue
    const those = Object.entries(copies).flatMap(([diagram, copy]): Array<[string, NotedCopy]> => (isRecord(copy) && isOriginalId(copy.of) ? [[diagram, { of: copy.of, ...(copy.live === true && { live: true }) }]] : []))
    if (those.length > 0) noted.set(holder, new Map(those))
  }
  return noted
}

/** Writes the file whole. What cannot be written is not noted: the change that it is about stands all the same. */
function writeNoted(dir: string, noted: Noted): void {
  const folder = folderOf(dir)
  if (folder === undefined) return
  const lines = [...noted].filter(([, copies]) => copies.size > 0).map(([holder, copies]) => `  ${JSON.stringify(holder)}: { ${[...copies].map(([diagram, copy]) => `${JSON.stringify(diagram)}: ${JSON.stringify(copy)}`).join(', ')} }`)
  const text = lines.length === 0 ? '{}\n' : `{\n${lines.join(',\n')}\n}\n`
  if (Buffer.byteLength(text) > MOST_BYTES) return
  try {
    layFile(folder, COPIES_FILE, text)
  } catch {
    // The folder takes no file: the drawing was written, and its copies are told of nothing.
  }
}

/** The originals that a diagram took copies of. */
const tookFrom = (dir: string, holder: string): Set<string> => new Set([...(readNoted(dir).get(holder)?.values() ?? [])].map(({ of }) => of))

/** By the diagram that holds them: the originals of the copies that were asked to follow. */
export const liveOriginals = (dir: string): Map<string, string[]> =>
  new Map([...readNoted(dir)].flatMap(([holder, copies]) => {
    const live = [...new Set([...copies.values()].flatMap(({ of, live: follows }) => (follows ? [of] : [])))]
    return live.length === 0 ? [] : [[holder, live] as const]
  }))

/** The copies in a drawing that follow their originals: the workspace noted that somebody asked for it, and the drawing says so too. */
export function followingIn(dir: string, holder: string, doc: ArchDocument): ReadonlySet<ID> {
  const set = Object.values(doc.diagrams ?? {}).filter(({ copyLive }) => copyLive)
  const copies = set.length === 0 ? undefined : readNoted(dir).get(holder)
  return new Set(set.flatMap(({ id, copyOf }) => (copies?.get(id)?.live && copies.get(id)?.of === copyOf ? [id] : [])))
}

/** For one look: the way from a diagram over an original back to itself, by the copies that follow; undefined where there is none. The pairs are read once. */
export function followedRings(dir: string, holder: string): (original: string) => string[] | undefined {
  let originals: Map<string, string[]> | undefined
  return (original) => ringOf(holder, (originals ??= liveOriginals(dir)).set(holder, [original]), () => true)
}

/** The diagrams that took a copy of this one, in the order of their ids. */
export const holdersOf = (dir: string, original: string): string[] =>
  [...readNoted(dir)].flatMap(([holder, copies]) => (holder !== original && [...copies.values()].some(({ of }) => of === original) ? [holder] : [])).sort()

/**
 * Notes the copies that a diagram holds of the originals that were read for its batch. `anew`: the diagram is another
 * than the one that had this id, so what was noted of that one goes. `follows`: which copies the batch had follow their
 * originals, or no longer.
 */
export function noteCopies(dir: string, holder: string, doc: ArchDocument, originals: Originals | undefined, { anew = false, follows = [] }: { anew?: boolean; follows?: readonly Follows[] } = {}): void {
  const asked = new Map(follows.map(({ diagram, live }) => [diagram, live]))
  const read = (of: string): boolean => {
    const found = originals?.read.get(of)
    return found !== undefined && 'doc' in found
  }
  const wrote = [...copiesByOriginal(doc)].flatMap(([of, copies]) => copies.flatMap((copy) => (read(of) || asked.has(copy.id) ? [{ of, copy }] : [])))
  if (wrote.length === 0 && !anew) return
  const noted = readNoted(dir)
  const before = noted.get(holder)
  if (wrote.length === 0 && before === undefined) return
  const those = new Map(anew ? [] : before)
  for (const { of, copy: { id, copyLive } } of wrote) {
    const was = those.get(id)
    // A copy that only stops following was not taken here now.
    if (!read(of) && was?.of !== of) continue
    const live = copyLive && (asked.get(id) ?? (was?.of === of && was.live))
    those.set(id, { of, ...(live && { live }) })
  }
  // A copy that was taken out stays noted, since undo may bring it back, but not without end.
  if (those.size > LIMITS.diagrams) for (const id of those.keys()) if (!Object.hasOwn(doc.diagrams ?? {}, id)) those.delete(id)
  if (before && before.size === those.size && [...those].every(([id, copy]) => sameNote(before.get(id), copy))) return
  noted.set(holder, those)
  writeNoted(dir, noted)
}

/**
 * Forgets what a diagram took and which copies follow it, where the diagram itself goes or a new one gets its id: nobody
 * asked for a copy to follow that one.
 */
export function forgetCopies(dir: string, id: string): void {
  const noted = readNoted(dir)
  let turned = noted.delete(id)
  for (const copies of noted.values()) {
    for (const [diagram, { of, live }] of copies) {
      if (of !== id || !live) continue
      copies.set(diagram, { of })
      turned = true
    }
  }
  if (turned) writeNoted(dir, noted)
}

/** The originals of the copies in a drawing that this workspace did not note. */
export function notNoted(dir: string, holder: string, doc: ArchDocument): string[] {
  const all = [...copiesByOriginal(doc).keys()]
  const took = all.length === 0 ? new Set<string>() : tookFrom(dir, holder)
  return all.filter((of) => !took.has(of))
}

type Read = { doc: ArchDocument } | { unreadable: string }

/** Reads one diagram of the workspace; null where it has none of that id. */
type ReadOne = (id: string) => Promise<Read | null>

/** The folder of the drawings, for one look at the copies in it. */
export interface CopiesFolder {
  /** Which diagrams lie in it. */
  list: () => Promise<{ has: (id: string) => boolean }>
  read: ReadOne
  /** How many bytes are read for a diagram. */
  bytes: (id: string) => Promise<number>
}

/** How many bytes of a drawing's file count as one shape: about what the file of a plain drawing holds for each. */
const BYTES_OF_A_THING = 300

/** A diagram that was read, and what it counts against the bound of a look: its shapes and connectors, or its bytes where those say more. */
type Weighed = Read & { weight: number }

/** Reads the diagrams of one look: the folder is listed once, and nothing is looked for that does not lie in it. */
function weighing({ list, read, bytes }: CopiesFolder): (id: string) => Promise<Weighed | null> {
  let lying: ReturnType<CopiesFolder['list']> | undefined
  return async (id) => {
    if (!(await (lying ??= list())).has(id)) return null
    const one = await read(id)
    return one && { ...one, weight: Math.max((await bytes(id)) / BYTES_OF_A_THING, 'doc' in one ? thingsOf(one.doc) : 0) }
  }
}

/** The originals that the check of a drawing tells of, each read once; undefined where it holds no copy that is told of. */
export async function originalsTold(dir: string, holder: string, doc: ArchDocument, folder: CopiesFolder): Promise<CopiesRead | undefined> {
  const all = [...copiesByOriginal(doc).keys()]
  if (all.length === 0) return undefined
  const follows = followingIn(dir, holder, doc)
  const unasked = Object.values(doc.diagrams ?? {}).flatMap(({ id, copyLive }) => (copyLive && !follows.has(id) ? [id] : []))
  const took = tookFrom(dir, holder)
  const told = all.filter((of) => took.has(of) && of !== holder && isFoundId(of))
  if (told.length + unasked.length === 0) return undefined
  const read = weighing(folder)
  const found: Array<[string, Read]> = []
  const unread: string[] = []
  let things = 0
  for (const of of told) {
    if (things > MOST_THINGS_OF_ORIGINALS) {
      unread.push(of)
      continue
    }
    const one = await read(of)
    if (!one) continue
    things += one.weight
    found.push([of, one])
  }
  return { itself: holder, read: new Map(found), told: new Set(told), unread, follows, unasked, ring: followedRings(dir, holder) }
}

/** Which diagrams hold a copy of `original` that is behind it, those where each such copy follows it apart, after a change from `before` to `after`; undefined where none is. `before`: undefined where no diagram had its id. */
export async function copiesBehind(dir: string, original: string, before: ArchDocument | undefined, after: ArchDocument, folder: CopiesFolder): Promise<CopiesBehind | undefined> {
  // Two diagrams that hold copies of each other are not brought up to date: each would grow at every update.
  const itsOwn = copiesByOriginal(after)
  const holders = holdersOf(dir, original).filter((holder) => !itsOwn.has(holder))
  // A change of places and looks alone leaves every copy as it was.
  if (holders.length === 0 || (before !== undefined && samePrints(before, after))) return undefined
  const read = weighing(folder)
  const behind: string[] = []
  const follow: string[] = []
  let things = 0
  let notRead = 0
  for (const holder of holders) {
    if (things > MOST_THINGS_OF_ORIGINALS) {
      notRead += 1
      continue
    }
    const one = await read(holder)
    if (!one) continue
    things += one.weight
    if (!('doc' in one)) continue
    things += thingsOf(after)
    const late = behindOf(one.doc, copiesByOriginal(one.doc).get(original) ?? [], after).behind
    if (late.length === 0) continue
    const follows = followingIn(dir, holder, one.doc)
    if (late.every(({ id }) => follows.has(id))) follow.push(holder)
    else behind.push(holder)
  }
  return behind.length + follow.length === 0 ? undefined : { behind, ...(follow.length > 0 && { follow }), ...(notRead > 0 && { notRead }) }
}
