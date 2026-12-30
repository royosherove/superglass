import { showId } from './fields'
import { NONE_MADE } from './refusedEnds'

/** The way on where a door can only make a diagram, and not replace one. */
export const GIVE_ANOTHER_ID = 'Give another id.'

/**
 * What is said of a new diagram whose id another diagram of the workspace has. Each door that can put the new one
 * in its place says `way` in its own words: an option, a field.
 */
export const takenSaid = (id: string, way: string = GIVE_ANOTHER_ID): string => `A diagram called ${showId(id)} is in the workspace already. ${way} ${NONE_MADE}`

/** The line of a new diagram that was given no id, where the one made from its name was `taken`: the one that it got. None where that one was free. */
export const otherIdSaid = ({ id, taken }: { id: string; taken?: string }): string[] => (taken === undefined ? [] : [`${showId(taken)} was taken, so this one is ${showId(id)}.`])
