/**
 * Whether a program is acting on this tab right now: an agent or a script whose actions on the view came
 * through the server (`applyUiActions` of ./uiActions.ts). What a program selects is not a person's doing, and
 * the store that holds the selection is told nothing of who asks: whoever needs to tell the two apart asks here.
 */

let acting = 0

/** A program's actions begin: call what is returned when they are over, once. */
export function programBegins(): () => void {
  acting++
  let over = false
  return () => {
    if (over) return
    over = true
    acting--
  }
}

export function aProgramActs(): boolean {
  return acting > 0
}
