import { closest, distance, showId } from './fields'

/** What is said of an id that no diagram has: the nearest id that one has, where it is a letter away, and how the door that was asked lists them. */
export interface WaysOn {
  near?: string
  way?: string
}

/** The shortest id that another is offered for: of two letters every other is a letter away. */
const LETTERS_LEAST = 3

/** The id among those of the workspace that is one letter away from what was written, or none. One that a message cuts, or writes out for a mark that nobody sees, could not be copied from it and is not offered. */
export function aLetterAway(written: string, ids: readonly string[]): string | undefined {
  if (written.length < LETTERS_LEAST) return undefined
  const [near] = closest(written, ids.filter((id) => id !== written && showId(id) === `"${id}"`), 1)
  return near !== undefined && distance(written, near) <= 1 ? near : undefined
}

export const noDiagramSaid = (id: string, { near, way }: WaysOn = {}): string =>
  `There is no diagram called ${showId(id)} in the workspace.${way === undefined ? '' : ` ${way}`}${near === undefined ? '' : ` Did you mean ${showId(near)}?`}`
