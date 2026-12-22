import { findingsAboutRunning } from '../../../factory/words/runningFindings.ts'

/*
 * What a person reads in Build's dock of a drawing in which nothing says how work runs (src/model/saysWork.ts
 * answers that, src/factory/whileQuiet.ts says what rests): the line of the findings that are not listed and its
 * button.
 */

/** The one line Build's dock opens with while findings rest: how many findings about running the drawing are not listed. */
export function restWords(resting: number): string {
  return `${findingsAboutRunning(resting)} ${resting === 1 ? 'is' : 'are'} not listed.`
}

/** The button of that line, which lists them until another drawing is opened. */
export const LIST_THEM = 'List them'

/** The button's name for a reader of the screen, which hears it apart from its line: what a press lists. */
export function listThemName(resting: number): string {
  return `${LIST_THEM}: ${findingsAboutRunning(resting)}`
}
