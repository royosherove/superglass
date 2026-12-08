import type { Command } from './registry'

/**
 * Presentation-only facts about commands that the registry's `Command` shape has no room for:
 * what the palette shows next to a title, and which commands the cheat sheet folds into one row.
 *
 * They live in a side table keyed by command id (rather than as extra properties on the command objects) so
 * they survive a command being re-registered and never leak into code that only knows the registry contract.
 */

export interface CommandFamily {
  /** Shared by every member: 'edit.nudge'. */
  id: string
  /** What the family does as a whole, shown once in the cheat sheet: 'Nudge the selection'. */
  title: string
}

export interface CommandMeta {
  /**
   * Commands that differ only in direction or number belong to a family. The cheat sheet shows a family as a
   * single row ("Nudge the selection  ← → ↑ ↓") instead of one row per member.
   */
  family?: CommandFamily
  /** A short description shown, muted, after the title in the palette. A function is read when the row is drawn. */
  hint?: string | (() => string | undefined)
  /** A colour chip shown before the title in the palette (fill, line and background commands). */
  swatch?: string
  /**
   * Other names the command is asked for by, when its title is a sentence about it: "Chat with an agent" is what
   * people call "agent". The palette treats one of these typed out whole as it would the title itself, so the
   * command leads the list instead of trailing every shape that has the word in its name. Keywords are for words
   * that describe a command; this is for the few words that ARE the command to the person typing. One word each:
   * every typed word must be a whole name, so a name of several words ("getting started") never counts.
   */
  names?: readonly string[]
  /**
   * What the cheat sheet calls the command when its title names only one of its two ways: a switch titled
   * "Show layer" also hides it, and a sheet (which has no check mark to show the state) says "Show or hide the
   * layer".
   */
  sheetTitle?: string
  /**
   * Why the command cannot run right now, as an instruction: "Select a shape first". The palette shows it on
   * the greyed row, so a row that does nothing on Enter says what it is waiting for. A function is read when
   * the row is drawn, and only while the command is disabled.
   */
  unavailable?: string | (() => string | undefined)
  /**
   * The interface the command belongs to, when it is not both (`onlyIn` in ./interface.ts sets it). In the other
   * one the command is disabled and says so, and the cheat sheet leaves its keys out: there they run something
   * else, or nothing.
   */
  only?: 'factory' | 'basic'
  /**
   * The AI factory view the command is the own command of (`registerViewCommands` in defs/factory.ts sets it):
   * it runs only while that view is open, and the cheat sheet lists it only then.
   */
  view?: 'build' | 'story' | 'simulate' | 'observe' | 'bottleneck' | 'movie' | 'phases'
  /**
   * Whether the command's keys rest: where this answers yes they still run the command and nothing prints them
   * (a menu's row, a button, a tip, the list of commands, the sheet of keys), because another command leads on
   * them there. Read each time a key is printed.
   */
  keyRests?: () => boolean
}

/** A command as it is written in `defs/`: the registry's shape plus optional presentation facts. */
export interface CommandDef extends Command {
  meta?: CommandMeta
}

const table = new Map<string, CommandMeta>()

export function commandMeta(id: string): CommandMeta | undefined {
  return table.get(id)
}

/** The palette's description for a command right now, if it has one. */
export function commandHint(id: string): string | undefined {
  const hint = table.get(id)?.hint
  if (typeof hint !== 'function') return hint
  try {
    return hint()
  } catch {
    return undefined
  }
}

/** Why a disabled command cannot run right now, when it says. */
export function commandUnavailable(id: string): string | undefined {
  const reason = table.get(id)?.unavailable
  if (typeof reason !== 'function') return reason
  try {
    return reason()
  } catch {
    return undefined
  }
}

/** Whether a command's keys rest right now (`CommandMeta.keyRests`): whatever prints a command's keys asks here first, and prints none. */
export function keysRest(id: string): boolean {
  return table.get(id)?.keyRests?.() === true
}

/** Drops what the side table holds for commands that the registry has forgotten (`unregisterCommands`). */
export function forgetCommandMeta(ids: readonly string[]): void {
  for (const id of ids) table.delete(id)
}

/** Files the presentation facts in the side table and returns the plain commands for the registry. */
export function splitDefs(defs: readonly CommandDef[]): Command[] {
  return defs.map((def) => {
    const { meta, ...command } = def
    if (meta) table.set(def.id, meta)
    else table.delete(def.id)
    return command
  })
}
