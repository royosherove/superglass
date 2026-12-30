import { originalsFirst } from '../src/api/copyOrder'
import { liveOriginals } from './copies'
import type { ChangeEvent } from './workspace'

/**
 * THE COPIES THAT FOLLOW THEIR ORIGINALS BY THEMSELVES. A diagram that was changed and has stood still for a moment is
 * looked up among the pairs that the workspace noted as live (./copies.ts), and each diagram that holds such a copy is
 * brought up to date, once: originals before those that hold them, so that one round is enough for a copy of a copy.
 * One round runs at a time, and what it writes begins no other. A server is told of each change (`changed`); a command
 * that works on a folder runs the round at its end (`now`).
 */

/** Who made such a change, as the change events and the open tabs say it. */
export const BY_FOLLOWING = 'live'

/** How long an original stands still before its copies follow, in ms: somebody may be drawing in it. */
const STANDS_STILL_MS = 5_000

/** What became of a diagram: its copies were brought up to date, nothing was to be done, or somebody wrote it at that moment each time. */
export type HolderFollowed = 'changed' | 'same' | 'busy'

export interface FollowFolder {
  dir: string
  /** Brings the copies in `holder` that follow one of these originals up to date. */
  follow: (holder: string, originals: readonly string[]) => Promise<HolderFollowed>
}

export class CopiesFollow {
  private readonly folder: FollowFolder
  private readonly standsStill: number
  /** The changed diagrams whose copies have not followed yet, each with its clock where one runs. */
  private readonly waiting = new Map<string, ReturnType<typeof setTimeout> | null>()
  /** The diagram that is written now. */
  private writing: string | null = null
  private round: Promise<void> = Promise.resolve()

  constructor(folder: FollowFolder, standsStill = STANDS_STILL_MS) {
    this.folder = folder
    this.standsStill = standsStill
  }

  /** Hears of a change. `clock`: whether its copies follow by themselves once it stands still; else they wait for `now`. */
  heard({ id, kind, by }: Pick<ChangeEvent, 'id' | 'kind' | 'by'>, clock: boolean): void {
    if (by === BY_FOLLOWING && this.writing === id) return
    clearTimeout(this.waiting.get(id) ?? undefined)
    if (kind === 'deleted') this.waiting.delete(id)
    else this.waiting.set(id, clock ? this.clockOf(id) : null)
  }

  private clockOf(id: string): ReturnType<typeof setTimeout> {
    const clock = setTimeout(() => void this.follow([id]), this.standsStill)
    clock.unref()
    return clock
  }

  /** Has the copies of everything that was changed follow at once. */
  now(): Promise<void> {
    return this.follow([...this.waiting.keys()])
  }

  close(): void {
    for (const clock of this.waiting.values()) clearTimeout(clock ?? undefined)
    this.waiting.clear()
  }

  private follow(ids: readonly string[]): Promise<void> {
    for (const id of ids) {
      clearTimeout(this.waiting.get(id) ?? undefined)
      this.waiting.delete(id)
    }
    // A round that failed is said by the check of the diagrams: their copies are behind.
    this.round = this.round.then(() => this.goRound(ids)).catch(() => undefined)
    return this.round
  }

  private async goRound(ids: readonly string[]): Promise<void> {
    const changed = new Set(ids)
    const originals = ids.length === 0 ? new Map<string, string[]>() : liveOriginals(this.folder.dir)
    for (const holder of originalsFirst(holdersAfter(changed, originals), originals)) {
      const from = originals.get(holder)?.filter((of) => changed.has(of)) ?? []
      if (from.length === 0) continue
      this.writing = holder
      const came = await this.folder.follow(holder, from).catch(() => 'same' as const)
      this.writing = null
      if (came === 'changed') changed.add(holder)
      if (came === 'busy') for (const of of from) if (!this.waiting.has(of)) this.waiting.set(of, this.clockOf(of))
    }
  }
}

/** Every diagram that a change of these leads to over the copies that follow. */
function holdersAfter(changed: ReadonlySet<string>, originals: ReadonlyMap<string, readonly string[]>): string[] {
  const holders = new Map<string, string[]>()
  for (const [holder, all] of originals) {
    for (const of of all) {
      const those = holders.get(of)
      if (those) those.push(holder)
      else holders.set(of, [holder])
    }
  }
  const met = new Set<string>()
  const next = [...changed]
  // The list grows while it is walked.
  for (const at of next) {
    for (const holder of holders.get(at) ?? []) {
      if (met.has(holder)) continue
      met.add(holder)
      next.push(holder)
    }
  }
  return [...met]
}
