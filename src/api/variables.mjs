import { TECH } from '../name.mjs'

/**
 * The variables of the environment: those that a person sets, and those that the repository's own checks, walks
 * and tests read. The name of each is a head that follows the technical word of the declaration, with the
 * variable's own name behind it, and each is read under today's word and under every earlier one, today's first.
 * No other module asks which heads are read. A help and a sentence ask it for a name as it is written.
 *
 * It reads no environment by itself: a caller hands it the one that it has, and a default is laid in that one.
 * A plain module, so that the server, the command line, a config and a script load the same reader as it stands.
 */

/** The variables that a person sets, each by the name behind the head. */
export const VARIABLES = Object.freeze(['SERVER', 'DIR', 'PORT', 'NO_BROWSER', 'AGENT_CONFIG', 'AGENT_THROUGH', 'HOSTED', 'HOSTED_ADD', 'MAX_FILES', 'CHROMIUM_ARGS', 'HEAR_URL', 'HEAR_MODEL', 'ELEVENLABS_API_KEY', 'ELEVENLABS_URL', 'CARTESIA_API_KEY', 'CARTESIA_URL', 'NO_UPDATE_CHECK'])

/** The variables that the repository's own checks, walks and tests read, each by the name behind the head: a person who runs the product sets none of them. */
export const CHECKS_VARIABLES = Object.freeze(['ANGLE', 'PICTURES_ANGLE', 'E2E_PORT', 'VITE_CACHE', 'AGENT', 'BOOT_TIMEOUT', 'ROOM', 'ROOM_MAIN', 'ROOM_SIGHT', 'ROOM_HEAPS', 'WALK_ONLY', 'TUTORIALS_ONLY', 'SMOKE_BUNDLE', 'TEST_APP', 'BUILT_SERVER', 'FAKE_WRITES', 'FAKE_SET', 'FAKE_LEAKS'])

/** Every name of this variable, today's word first. */
export function variableNames(name) {
  return TECH.variable.read.map((head) => head + name)
}

/** The name of this variable as it is written today, by which a help and a sentence say it: the head that the declaration writes, with the variable's own name behind it. */
export function variableWritten(name) {
  return TECH.variable.written + name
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
 * A default is laid under the name that is written today, and only where the variable is set under none of its
 * names, whatever a name that is set says.
 */
export function variableDefault(env, name, value) {
  if (variableSet(env, name) === undefined) env[variableWritten(name)] = value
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

/**
 * Those variables said in one line: for each, its names that are set to different values, which of them are not
 * used, and what to do about them. The line names names alone, never a value. Nothing where no variable is set so.
 */
export function setTwiceSaid(env) {
  const said = setTwice(env).map(({ taken, left }) => {
    const one = left.length === 1
    return `${[taken, ...left].join(' and ')} are set to different values. ${left.join(' and ')} ${one ? 'is' : 'are'} not used: take ${one ? 'it' : 'them'} out, or set ${one ? 'it' : 'them'} to the same value.`
  })
  return said.length > 0 ? `Note: ${said.join(' ')}` : undefined
}
