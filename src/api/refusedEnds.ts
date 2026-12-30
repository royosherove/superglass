/** How the refusal of a new diagram ends: what came of it. */
export const NONE_MADE = 'No diagram was made.'

/** The same where the new drawing was to go in the place of one that stands. */
export const NONE_REPLACED = 'No diagram was made or replaced.'

/** How the refusal of a batch of operations ends. */
export const NONE_CHANGED = 'Nothing was changed.'

/** What a refusal says of itself as fields, beside its sentence: for a program to read. */
export interface CameOfIt {
  made?: false
  changed?: false
}

const MADE_SAID = /\b(?:nothing|no diagram) was made\b/i
const CHANGED_SAID = /\bnothing (?:was|is) (?:changed|written)\b/i

/** What was said with a sentence after it: on a line of its own where the last is a line to copy, which has no full stop. */
export const saidThen = (said: string, then: string): string => `${said}${/[.!?]$/.test(said) && !said.includes('\n') ? ' ' : '\n'}${then}`

/** What a sentence says itself: without what it holds between marks, such as the name of a diagram. A mark that is written out ends nothing. */
const inItsOwnWords = (said: string): string => said.replace(/\\./gs, '').split('"').filter((_part, at) => at % 2 === 0).join('""')

/** A refusal with its end. One that says in its own words that nothing was made, or changed, stays as it is. */
export const endedWith = (said: string, end: string): string => ((end === NONE_CHANGED ? CHANGED_SAID : MADE_SAID).test(inItsOwnWords(said)) ? said : saidThen(said, end))

/** A refusal without that end: for a door that says the refusal in words of its own, and then ends it. */
export function withoutEnd(said: string): string {
  const end = [NONE_REPLACED, NONE_MADE, NONE_CHANGED].find((one) => said.endsWith(one))
  return end === undefined ? said : said.slice(0, -end.length).trimEnd()
}
