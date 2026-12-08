/**
 * Every word of "Change shape…": the command's row in the list, the dialog and the message afterwards. One
 * place, so that the list, the doors, the dialog and their tests say the same. Why the command is greyed is
 * said in the words of "Change shape to …" (commands/defs/style.ts).
 */

export const TITLE = 'Change shape…'
export const HINT = 'Another shape in its place: it keeps its connectors and the name you typed'
export const KEYWORDS = 'turn into become convert make it a kind concept type swap agent queue library all shapes'

/** What the list of the dialog is called. */
export const LIST = 'Every shape'

export function dialogTitle(names: readonly string[]): string {
  return `Change the shape of ${names.length === 1 ? names[0] : `${names.length} shapes`}`
}

/** Under the title: what the selected shapes are now. `kind` is null where they are of several sorts. */
export function nowLine(kind: string | null): string {
  return kind === null ? 'Now: shapes of several sorts' : `Now: ${kind}`
}

/** Under the title where the list is the basic shapes alone: one of the selected shapes is a zone, a text, a note or a picture. */
export const OUTLINES_ONLY = 'A zone, a text, a note and a picture change to a basic shape only.'

/** Said when shapes were changed, by their names; `undo` is the key that turns them back, where there is one. */
export function changedToast(names: readonly string[], to: string, undo: string | undefined): string {
  const one = names.length === 1
  return `${one ? names[0] : `${names.length} shapes`} changed to ${to}. ${undo ?? 'Undo'} turns ${one ? 'it' : 'them'} back.`
}
