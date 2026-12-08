import { keysRest } from './meta'
import { canonicalChord } from './registry'
import type { Command } from './registry'

/**
 * Hidden twins: the same command on another key, kept apart because it runs under other conditions.
 * `run.stepForward.page` is Next step on Page Down, only while nothing is selected (Page Down lowers a selected
 * shape); `help.palette.fromField` is the palette's Mod+K from inside a text field. A twin is hidden, so it is
 * listed nowhere, but its key is one of the command's keys to the person reading a list of shortcuts: the cheat
 * sheet and the palette print it with the command it is a twin of.
 *
 * A twin is a hidden command with the same title and group whose id adds one word to the other's.
 */

/** The chords of the hidden twins of each listed command, by that command's id. */
export function twinChords(commands: readonly Command[]): Map<string, string[]> {
  const listed = new Map(commands.filter((c) => !c.hidden).map((c) => [c.id, c]))
  const twins = new Map<string, string[]>()
  for (const twin of commands) {
    if (!twin.hidden || !twin.keys?.length) continue
    const base = listed.get(twin.id.slice(0, twin.id.lastIndexOf('.')))
    if (!base || base.title !== twin.title || base.group !== twin.group) continue
    twins.set(base.id, [...(twins.get(base.id) ?? []), ...twin.keys])
  }
  return twins
}

/** A command's chords and its twins', each chord once, its own first; none while its keys rest (./meta.ts). */
export function withTwins(command: Command, twins: ReadonlyMap<string, string[]>): string[] {
  if (keysRest(command.id)) return []
  const chords: string[] = []
  const seen = new Set<string>()
  for (const chord of [...(command.keys ?? []), ...(twins.get(command.id) ?? [])]) {
    const canonical = canonicalChord(chord)
    if (seen.has(canonical)) continue
    seen.add(canonical)
    chords.push(chord)
  }
  return chords
}
