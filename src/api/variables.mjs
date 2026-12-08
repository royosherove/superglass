import { TECH } from '../name.mjs'

/**
 * The variables of the environment that a person sets. The name of each is a head that follows the technical
 * word of the declaration, with the variable's own name behind it, and each is read under today's word and under
 * every earlier one, today's first. No other module asks which heads are read.
 *
 * It reads no environment by itself: a caller hands it the one that it has. A plain module, so that the server,
 * the command line and a script load the same reader as it stands.
 */

/** The variables that a person sets, each by the name behind the head. */
export const VARIABLES = Object.freeze(['SERVER', 'DIR', 'PORT', 'NO_BROWSER', 'AGENT_CONFIG', 'AGENT_THROUGH', 'HOSTED', 'HOSTED_ADD', 'MAX_FILES', 'CHROMIUM_ARGS', 'HEAR_URL', 'HEAR_MODEL'])

/** Every name of this variable, today's word first. */
export function variableNames(name) {
  return TECH.variable.read.map((head) => head + name)
}

/**
 * The name under which this variable is set, with its value as it is: the first of its names, today's word
 * first, under which the environment holds a value, whatever that value says. Nothing where it holds none.
 */
export function variableSet(env, name) {
  for (const setAs of variableNames(name)) {
    const value = env[setAs]
    if (value !== undefined) return { setAs, value }
  }
  return undefined
}

/** The value of this variable as it is set, or nothing: what a caller makes of a value that says nothing is its own. */
export function variableValue(env, name) {
  return variableSet(env, name)?.value
}

/**
 * The variables that are set under more than one of their names to values that differ: for each, the name that
 * is taken, and the names whose other value is passed over.
 */
export function setTwice(env) {
  return VARIABLES.flatMap((name) => {
    const [taken, ...others] = variableNames(name).filter((one) => env[one] !== undefined)
    const left = others.filter((one) => env[one] !== env[taken])
    return left.length > 0 ? [{ taken, left }] : []
  })
}
