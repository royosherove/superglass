import { randomBytes } from 'node:crypto'
import type { Extension } from '../../src/extend/format'
import type { PackDownload } from '../../src/extend/packs/source'
import { sha256Of } from '../linkedCopies'
import { LOOK_LIMITS } from './look'
import type { MemoryPack } from './look'
import { NOT_TRIED } from './lookAddress'
import { toAdd } from './membersWithInstall'
import type { MemberOfPlan } from './membersWithInstall'
import { startInstall, writePack } from './write'
import type { CameFrom, Planned } from './write'

/**
 * An install of packs that an answer of this server showed: the second request of `POST /api/pack-install`.
 *
 * - A WRITE IS BOUND TO A PLAN THAT THIS SERVER MADE. The answer of a plan hands out one random word, and the
 *   server keeps for it, in memory alone, the folder at the commit of the plan and what the plan said an
 *   install would write (`keepShown`). A request that installs names a word and no address and no commit.
 * - A WORD IS GOOD ONCE, for `SHOWN_FOR_MS`, at the workspace whose plan made it, and `SHOWN_AT_MOST` are kept:
 *   the oldest goes.
 * - ONLY WHAT WAS SHOWN IS WRITTEN. The request ticks packs of the plan by their ids (`offeredTo`). The zip of
 *   the kept commit is looked at again and the plan made anew, and a pack is written only where the new plan
 *   says of every ticked pack what the kept one said, of the same card and the same files (`stillAsShown`).
 *   One pack that differs refuses them all. A tick may also say that the views and rules of its pack are added:
 *   what the plan showed of each is kept beside, and is asked once the packs stand (./membersWithInstall.ts).
 *   A pack that is installed as it is can be ticked for that alone: no file of it is written.
 * - THE WRITER IS THE WRITER OF THE COMMAND (`startInstall` and `writePack` of ./write.ts), handed packs of
 *   the new look. Of a request, only the comparison of an id reaches it: no letter becomes part of a path.
 */

/** How many plans the server keeps a word for. */
export const SHOWN_AT_MOST = 8
/** How long a word is good. */
export const SHOWN_FOR_MS = 10 * 60 * 1000

/** What a plan says an install does with one pack: `same` writes nothing, and `replaces` is the pack that stands under that name where it is replaced, or null. */
export interface Offered {
  id: string
  does: 'install' | 'replace' | 'same'
  replaces: string | null
  /** What the plan was made from, as one SHA-256 (`sumOf`). It is kept with the word and stands in no answer. */
  sum: string
}

/** A pack of a look that a request can tick, with what the plan says of it. */
export interface Offer {
  said: Offered
  pack: MemoryPack
}

/** What a plan showed, as it is kept for its word. It holds no file of a pack. */
export interface Shown {
  /** The workspace that the plan was made for: the word is good there and nowhere else. */
  workspace: string
  /** The folder, or the repository whole, at the commit of the plan, as the reader of addresses wrote it. */
  download: PackDownload
  /** Where the packs come from, as the plan answered it. */
  from: string
  offered: Offered[]
  /** What the plan showed of the views and rules of each pack, by the id of the pack. It stands in no answer as it is kept. */
  members: ReadonlyMap<string, readonly MemberOfPlan[]>
  /** What the workspace kept under the ids of those views and rules. */
  read: readonly Extension[]
}

/** A pack of a plan that a request ticks, with what the plan said an install does with it. */
export interface Tick {
  id: string
  does: Offered['does']
  /** True where the views and rules of the pack are added too. */
  extensions?: true
}

const kept = new Map<string, { shown: Shown; until: number }>()

/** One sum of what a plan shows of a pack and of what an install writes of it: the card, whole, and the name and the SHA-256 of each file, in the order of the look. */
const sumOf = ({ card, files }: MemoryPack): string => sha256Of(JSON.stringify([card, files.map((file) => [file.as, file.sha256])]))

/** Each pack of a look that the plan installs or replaces, and each that is installed as it is, in the order of the look. */
export const offersOf = (packs: readonly MemoryPack[], plan: readonly Planned[]): Offer[] =>
  packs.flatMap((pack, at) => {
    const planned = plan[at]
    if (planned.does === 'left-out') return []
    return [{ pack, said: { id: pack.row.id, does: planned.does, replaces: planned.does === 'replace' ? planned.replaces : null, sum: sumOf(pack) } }]
  })

/** Keeps what a plan showed and answers the word for it. */
export function keepShown(shown: Shown, now: number): string {
  const word = randomBytes(16).toString('base64url')
  kept.set(word, { shown, until: now + SHOWN_FOR_MS })
  if (kept.size > SHOWN_AT_MOST) kept.delete([...kept.keys()][0])
  return word
}

/** What is kept for a word that is not too old, asked at the workspace of its plan; null for any other text and at any other workspace. */
export function shownFor(word: string, workspace: string, now: number): Shown | null {
  const found = kept.get(word)
  return found !== undefined && now < found.until && found.shown.workspace === workspace ? found.shown : null
}

/** A word is good once: it is forgotten when its install begins. */
export const forget = (word: string): void => void kept.delete(word)

const isObject = (sent: unknown): sent is Record<string, unknown> => typeof sent === 'object' && sent !== null && !Array.isArray(sent)

/** One tick as a request writes it: an object with the two fields, and the third where it is `true`, and no other. One of a pack that is installed as it is has the third. */
function tickSent(sent: unknown): Tick[] {
  if (!isObject(sent)) return []
  const { id, does, extensions, ...more } = sent
  if (typeof id !== 'string' || (does !== 'install' && does !== 'replace' && does !== 'same') || Object.keys(more).length > 0) return []
  if (extensions === undefined) return does === 'same' ? [] : [{ id, does }]
  return extensions === true ? [{ id, does, extensions }] : []
}

/**
 * The word and the ticks of a request that installs; null where the object is anything but `word`, a text, and
 * `write`, a list of one tick to as many as a look takes packs, no pack twice.
 */
export function installSent(sent: Record<string, unknown>): { word: string; ticks: Tick[] } | null {
  const { word, write, ...more } = sent
  if (typeof word !== 'string' || !Array.isArray(write) || Object.keys(more).length > 0) return null
  const ticks = write.flatMap(tickSent)
  const whole = ticks.length === write.length && ticks.length >= 1 && ticks.length <= LOOK_LIMITS.packs
  return whole && new Set(ticks.map(({ id }) => id)).size === ticks.length ? { word, ticks } : null
}

/** The ticked packs as the plan showed them; null where a tick names a pack that the plan did not offer, says another `does` of it, or asks for views and rules of a pack of which the plan showed none that is added. */
export function offeredTo(ticks: readonly Tick[], { offered, members }: Pick<Shown, 'offered' | 'members'>): Offered[] | null {
  if (ticks.some(({ id, extensions }) => extensions && toAdd(members.get(id) ?? []).length === 0)) return null
  const wanted = ticks.flatMap(({ id, does }) => offered.filter((shown) => shown.id === id && shown.does === does))
  return wanted.length === ticks.length ? wanted : null
}

/**
 * The offers of the plan made anew that an install takes, in the order of the look; null where one wanted pack
 * is not offered now, by exactly one pack of the look, with the `does`, the `replaces` and the sum that were
 * shown.
 */
export function stillAsShown(wanted: readonly Offered[], now: readonly Offer[]): Offer[] | null {
  const asShown = ({ id, does, replaces, sum }: Offered): boolean => {
    const named = now.filter(({ said }) => said.id === id)
    return named.length === 1 && named[0].said.does === does && named[0].said.replaces === replaces && named[0].said.sum === sum
  }
  return wanted.every(asShown) ? now.filter(({ said }) => wanted.some(({ id }) => id === said.id)) : null
}

/** What an install wrote, in the four lists of `superglass pack install --json`, and the writer's sentence where it stopped. */
export interface Installed {
  lists: { installed: string[]; replaced: { id: string; to: string }[]; notInstalled: { id: string; why: string }[]; originNotKept: string[] }
  stopped: string | null
}

/** Writes the packs one after another, each with the note of where it came from. The first that the writer refuses ends the install: the packs after it are not tried. */
export async function install(workspace: string, offers: readonly Offer[], cameFrom: CameFrom): Promise<Installed> {
  const installing = startInstall(workspace)
  const lists: Installed['lists'] = { installed: [], replaced: [], notInstalled: [], originNotKept: [] }
  for (const [at, { pack, said }] of offers.entries()) {
    const written = await writePack(installing, pack, said.replaces, new Date(), cameFrom)
    if (!written.ok) {
      lists.notInstalled.push({ id: said.id, why: written.said }, ...offers.slice(at + 1).map((left) => ({ id: left.said.id, why: NOT_TRIED })))
      return { lists, stopped: written.said }
    }
    lists.installed.push(said.id)
    if (written.moved !== null) lists.replaced.push({ id: said.id, to: written.moved })
    if (written.originNotKept) lists.originNotKept.push(said.id)
  }
  return { lists, stopped: null }
}
