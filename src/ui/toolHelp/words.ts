import { conceptById, KINDS } from '../../model/defaults'
import { goesWithKind } from '../../model/goesWith'
import { asSentence, kindName, kindSentence } from '../../model/shapeWords'
import type { Made } from '../../model/shapeWords'

/**
 * What a button that adds a shape says of it to a pointer at rest: what the shape is, what usually goes with it
 * and how it is added (a little help for each shape of the toolbar, shown to a pointer that rests on its
 * button). The one place for these sentences. Pure: the card that shows them is HelpCard.tsx.
 */

/** The group a button stands for, as its table has it. */
export interface HelpGroup {
  name: string
  count: number
  /** What the group says of itself, where it is a pack: the pack's own sentence. */
  about?: string
}

/** The lines of the card, top to bottom. A line that is undefined is not shown and takes no room. */
export interface HelpWords {
  name: string
  is?: string
  with?: string
  add: string
  /** The group and how the rest of it is reached; for a button that stands for a group alone. */
  more?: string
  /** What the pack of the group is, in the pack's own sentence; for the button of a pack alone. */
  pack?: string
  /** The way by keys, true only while the keyboard is on the button. */
  keys: string
  /** What a screen reader hears as the button's description: the sentence, what the shape goes with and what its pack is. */
  about: string
}

const ADD = 'Click it, then click where it goes, or drag it onto the stage.'
/** A picture is chosen from a file before it is placed: no button shows it, its row of the basic shapes does. */
const ADD_PICTURE = 'Click it to choose a picture from a file.'
const KEYS = 'With the keyboard on the button: Enter picks the shape up, the Right arrow opens the group.'

/** The line the catalogue itself has for a shape: its concept's, else its outline's. */
function catalogueLine(made: Made): string {
  return conceptById(made.concept)?.hint ?? KINDS[made.kind].hint
}

/**
 * What the shape is, in one sentence: the very sentence the stage's card "What … is" says of every shape but a
 * named product, whose card says two (src/model/productFacts.ts). A text, a sticky note
 * and a picture speak for themselves on the stage and say nothing there; on a button they say the catalogue's line.
 */
function isSentence(made: Made): string | undefined {
  return kindSentence(made) || asSentence(catalogueLine(made)) || undefined
}

/**
 * "Usually goes with: Memory, Sandbox, Trigger, Model, Tools.": the offers that stand beside a new shape of the
 * kind. Undefined for a kind the table has no row for. The card's line, and by itself the line under an open
 * group's tiles.
 */
export function withSentence(made: Made): string | undefined {
  const offered = goesWithKind(made).filter((row) => row.first)
  return offered.length === 0 ? undefined : `Usually goes with: ${offered.map((row) => row.says).join(', ')}.`
}

/** The card's lines for a kind of shape; with `group`, for the button that stands for the group and adds that shape. */
export function helpWords(made: Made, group?: HelpGroup): HelpWords {
  const is = isSentence(made)
  const goesWith = withSentence(made)
  return {
    name: kindName(made),
    is,
    with: goesWith,
    add: made.kind === 'image' ? ADD_PICTURE : ADD,
    more: group && `One of ${group.count} in ${group.name}. Hold or right-click for all.`,
    pack: group?.about,
    keys: KEYS,
    about: [is, goesWith, group?.about].filter((line) => line !== undefined).join(' '),
  }
}
