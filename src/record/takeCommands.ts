import { isUsableId } from '../model/validate'
import { countAt, TAKE_MOST_MS } from './take'
import type { At, Take, TakeCommand } from './take'

/**
 * The commands of a take: which were chosen while it ran (the track `commands` of ./take.ts, which the recorder
 * notes). Pure. A take that is kept writes them as a track of its own (./takeWritten.ts).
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
   * that runs several at once its first. At the bound the track takes no more. A command whose id the file of a
   * take does not hold (./takeWritten.ts reads an id by the same rule) takes its place between the two looks
   * and is not noted: a take that is kept holds every command that it held before.
   */
  chosen: (ms: number, command: TakeCommand) => void
  /** The recorder looked at the stage: the next command that is chosen stands. */
  looked: () => void
}

/** What a chord names beside its key where the press types nothing: Ctrl, Cmd (or Ctrl off a Mac) and Alt. Shift is not among them. */
const HELD_SO_NOTHING_IS_TYPED = new Set(['Mod', 'Ctrl', 'Alt'])

/** The one key that types a sign and that a chord writes with a name: the blank. */
const BLANK_KEY = 'Space'

/**
 * Whether a chord, as the registry of commands writes one ('V', 'Shift+L', 'Mod+K', 'Space', 'Escape'), is one key
 * that types a sign: a letter, a digit, a mark or the blank, with no Ctrl, Cmd or Alt held. Shift does not change
 * that: a capital and a mark of the upper row are typed signs. The recorder notes no command that such a key ran
 * (./recorder.ts): a take holds the commands that were chosen and not what was typed on the page.
 */
export function typesASign(chord: string): boolean {
  const held = chord.split('+')
  const key = held.pop() ?? ''
  return (key === BLANK_KEY || [...key].length === 1) && !held.some((name) => HELD_SO_NOTHING_IS_TYPED.has(name))
}

export function noteCommands(): CommandsNoted {
  const track: Array<At<TakeCommand>> = []
  let taken = false
  return {
    track,
    chosen(ms, command) {
      if (taken || track.length >= TAKE_COMMANDS_MOST) return
      taken = true
      if (isUsableId(command.id)) track.push({ ms: Math.floor(ms), is: command })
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
