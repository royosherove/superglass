/**
 * Runs once the click or the key that asked for it is over. Where several ways lead on, `story.addStep` puts the
 * keyboard in the rows under its button, and a new caption takes the cursor; the kit hands the keyboard back to
 * the stage as a click ends, from whatever that click left it on (src/ui/kit/focus.ts, rule 1), so a command run
 * inside the click would lose it again. A list that closes hands the keyboard to its own button in the same
 * breath: what is to follow that runs after it too.
 */
export function afterClick(run: () => void): void {
  window.setTimeout(run, 0)
}
