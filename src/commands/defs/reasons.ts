import type { CommandDef } from '../meta'

/**
 * Why a command cannot run right now, for the commands that are greyed out for one of a few common reasons.
 * The palette shows it on the greyed row, so a row that does nothing on Enter says what it is waiting for
 * ("Select a shape first") instead of just looking dead.
 *
 * Kept in one table rather than on each command: the reasons are few and shared by whole families. Only a
 * command whose `enabled` can fail in ONE way belongs here, because an entry is one sentence whatever the state:
 * "Select a shape first" on a row whose shape is selected (it is locked, or not turned) asks for what is already
 * there. A command that can be greyed for several reasons says which one in its own `meta.unavailable`, next to
 * its `enabled` (Straighten, Paste style, Change shape to…), and that one is kept.
 *
 * Every pattern names its commands: there is no catch-all for a group, so a new command gets no reason until
 * someone has read its `enabled`, never a wrong one. reasons.test.ts holds each sentence against the state of the
 * app in some two dozen selections.
 */
/** Three sentences that commands with a reason of their own say as well: each is declared here, once. The third is said with the key that shows the interface after it. */
export const ONE_LAYER = 'The diagram has only one layer'
export const SWITCH_TO_3D = 'Switch to the 3D view first'
export const SHOW_INTERFACE = 'Show the interface first'

const REASONS: Array<[pattern: RegExp, reason: string]> = [
  [/^edit\.undo$/, 'There is nothing to undo yet'],
  [/^edit\.redo$/, 'There is nothing to redo'],
  [/^edit\.delete$/, 'Select a shape or a connector first'],
  [/^edit\.cut$/, 'Select a shape that is not locked first'],
  [/^edit\.(copy|duplicate|lock)$/, 'Select a shape first'],
  [/^edit\.nudge(Big)?\./, 'Select a shape first'],
  [/^edit\.text$/, 'Select one shape or one connector first'],
  [/^edit\.unlockAll$/, 'No shape is locked'],
  [/^select\.none$/, 'Nothing is selected'],
  [/^select\.(all|left|right|up|down|add)$/, 'The diagram has no shapes yet'],
  [/^select\.(connectors|sameKind)$/, 'Select a shape first'],
  [/^select\.layer$/, 'The active layer is hidden, locked or dimmed'],
  [/^arrange\.align/, 'Select two shapes or more first'],
  [/^arrange\.distribute/, 'Select three shapes or more first'],
  [/^arrange\.matchSize$/, 'Select two shapes or more first'],
  [/^arrange\.dropToLayer$/, 'Select a shape that is lifted off its layer first'],
  [/^arrange\.(rotateCw|rotateCcw)$/, 'Select a shape first'],
  [/^style\.(line\.|cycleDash$|cycleRouting$|cycleArrows$|noTextBackground$)/, 'Select a connector first'],
  [/^style\.zoneDash$/, 'Select a zone first'],
  [/^shape\.setState$/, 'Select a shape first'],
  [/^style\.reverse$/, 'Select a connector, or two shapes that a connector joins'],
  [/^style\.(copy|fontLarger|fontSmaller)$/, 'Select a shape or a connector first'],
  [/^style\.(bold|italic)$/, 'Select a shape first'],
  [/^style\.fill\./, 'Select a shape first'],
  [/^insert\.connector$/, 'Select two shapes or more first'],
  [/^layer\.send(Up|Down)$/, 'Select a shape first'],
  [/^layer\.(up|reorderUp)$/, 'This is the top layer'],
  [/^layer\.(down|reorderDown)$/, 'This is the bottom layer'],
  [/^layer\.(solo|delete)$/, ONE_LAYER],
  [/^layer\.showAll$/, 'Every layer is showing'],
  [/^layer\.spreadMore$/, 'The layers are as far apart as they go'],
  [/^layer\.spreadLess$/, 'The layers are as close together as they go'],
  [/^diagram\.open$/, 'Select one shape first'],
  [/^diagram\.(close|root|rename)$/, 'No diagram inside a shape is open'],
  [/^diagram\.create$/, 'Select one shape that has no diagram inside yet'],
  [/^diagram\.remove$/, 'Select a shape that has a diagram inside first'],
  [/^view\.showOnlySelection$/, 'Select the shapes to keep on the stage first'],
  [/^view\.(orbit\.|projection$)/, SWITCH_TO_3D],
  [/^view\.pan\./, 'With a shape selected the arrows nudge it instead'],
  [/^view\.saved\./, 'No view has been saved in this place yet'],
  [/^file\.(export\.|copyImage$|embed$)/, 'An export is still being made'],
  [/^agent\.stop$/, 'No agent is working on this diagram'],
]

/** The table's sentence for a command, for one that rests for the reason of another: the sentence stays in its row. */
export function reasonOf(id: string): string | undefined {
  return REASONS.find(([pattern]) => pattern.test(id))?.[1]
}

/** The same commands, each greyed-out-for-a-common-reason one now saying why. */
export function withReasons(defs: readonly CommandDef[]): CommandDef[] {
  return defs.map((def) => {
    if (!def.enabled || def.meta?.unavailable) return def
    const reason = reasonOf(def.id)
    return reason ? { ...def, meta: { ...def.meta, unavailable: reason } } : def
  })
}
