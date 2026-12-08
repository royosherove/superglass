import { useStory } from './store'

/**
 * What a box for the opening words of the scenario in hand tells the stage: the words as they are typed, which
 * the stage shows before the first step in place of the document's, and null once they are kept or dropped, or
 * the box is gone. Two boxes hold those words: "Opening words" at the start, and the head's own.
 */
export function showOpeningTyped(text: string | null): void {
  useStory.setState({ opening: text })
}
