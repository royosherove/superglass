import { standingIn, timesIn } from '../../api/suggestedWords'

/**
 * The words in a message box that the app wrote (docs/agent.md, "The style guide"). A box keeps the stretches
 * the app wrote into it for as long as each stands whole in its text: sent as they stand, they are named with
 * the message. Once one of them was changed (a key inside it, a letter off its end, the stretch or one copy of
 * it taken out, with or without the other words of the box), nobody can say any more which letters of the box
 * the person wrote: the box's own undo puts letters back that nobody typed. Every message sent from the box is
 * then named whole as the app's, until one is sent or the app writes the box whole anew. A browser's history
 * reaches further back than that (behind a message that went, behind what the app wrote since, into another
 * drawing's box where the panel kept its field), so what a box's own history puts back is marked at that
 * moment as well, in a browser that says where a change of the text came from (`fromTheBoxItself`).
 */
export interface AppsWords {
  /** The stretches the app wrote that stand whole in the box's text. */
  readonly standing: readonly string[]
  /** Whether a stretch of the app's was changed, or the box's own history put letters back, since the box's last message went or the app wrote the box whole anew. */
  readonly changed: boolean
}

/** The app's words in a box that holds none. */
export const NONE_OF_THE_APPS: AppsWords = { standing: [], changed: false }

/** Whether a box holds no words of the app's and none that was changed. */
export const holdsNone = (words: AppsWords): boolean => words.standing.length === 0 && !words.changed

/** The kinds of input by which a text box puts letters back that nobody typed just now: its own undo, its redo, and a Mac's yank. */
const OF_ITS_HISTORY: ReadonlySet<string> = new Set(['historyUndo', 'historyRedo', 'insertFromYank'])

/** Whether a change of a box's text came from the box's own history, by what the browser says of it (`inputType`; a browser that says nothing answers no). */
export const fromTheBoxItself = (inputType: string | undefined): boolean => inputType !== undefined && OF_ITS_HISTORY.has(inputType)

/**
 * The app's words in a box whose text was `was` and has become `text`. `written`: the stretch of it that the
 * app wrote just now, where it did. `broughtBack`: the box's own history made the text what it is. Answers
 * `before` itself where nothing of it changed.
 */
export function afterWriting(before: AppsWords, was: string, text: string, written?: string, broughtBack = false): AppsWords {
  const standing = standingIn(text, written === undefined ? before.standing : [...before.standing, written])
  // Only a box that holds just what the app wrote into it now holds no letter of an earlier change. An empty box
  // is no such box: its own undo can bring every letter back.
  const anew = text === written
  // A stretch that stands in fewer places than it did was changed, also where another copy of it still stands.
  const cut = before.standing.some((stretch) => timesIn(text, stretch) < timesIn(was, stretch))
  // Letters that the box's history put back are anybody's: the app's own may be among them.
  const changed = !anew && (before.changed || cut || (broughtBack && text.trim() !== ''))
  const same = changed === before.changed && standing.length === before.standing.length && standing.every((stretch, at) => stretch === before.standing[at])
  return same ? before : { standing, changed }
}

/** The app's words in a box whose text is the texts of two boxes, one after the other. */
export function joined(text: string, first: AppsWords, second: AppsWords): AppsWords {
  return { standing: standingIn(text, [...first.standing, ...second.standing]), changed: first.changed || second.changed }
}

/** What a message sent from the box names as the app's words: its stretches, or the whole message once one of them was changed. */
export function namedBy(words: AppsWords, message: string): readonly string[] {
  return words.changed ? [message] : words.standing
}
