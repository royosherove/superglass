import { countAt, TAKE_MOST_MS } from './take'
import type { At, Take, TakeCommand } from './take'

/**
 * The commands of a take: which were chosen while it ran (the track `commands` of ./take.ts, which the recorder
 * notes). Pure. They are in memory alone: a take that is kept is written without them.
 */

/** At the most this many commands are in one take: ten for each second of the longest take. */
export const TAKE_COMMANDS_MOST = (TAKE_MOST_MS / 1000) * 10

/** The track of one take while it is made. */
export interface CommandsNoted {
  /** In the order of their time, in whole milliseconds. */
  readonly track: ReadonlyArray<At<TakeCommand>>
  /**
   * A command was chosen `ms` after the press. Of several that are chosen between two looks of the recorder the
   * first alone stands: the row that a hand chose and not what followed it in the same turn, and of a script
   * that runs several at once its first. At the bound the track takes no more.
   */
  chosen: (ms: number, command: TakeCommand) => void
  /** The recorder looked at the stage: the next command that is chosen stands. */
  looked: () => void
}

export function noteCommands(): CommandsNoted {
  const track: Array<At<TakeCommand>> = []
  let taken = false
  return {
    track,
    chosen(ms, command) {
      if (taken || track.length >= TAKE_COMMANDS_MOST) return
      track.push({ ms: Math.floor(ms), is: command })
      taken = true
    },
    looked: () => void (taken = false),
  }
}

/** The command that was chosen last by `ms` after the press, with the time it was chosen at; none before the first. `looked` is told of every entry that is read. */
export function commandAt(take: Take, ms: number, looked?: () => void): At<TakeCommand> | undefined {
  const track = take.commands ?? []
  const count = countAt(track, ms, looked)
  return count === 0 ? undefined : track[count - 1]
}
