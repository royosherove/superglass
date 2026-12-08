/** The variables that a person sets, each by the name behind the head that follows the technical word: see ./variables.mjs. */
export declare const VARIABLES: readonly ['SERVER', 'DIR', 'PORT', 'NO_BROWSER', 'AGENT_CONFIG', 'AGENT_THROUGH', 'HOSTED', 'HOSTED_ADD', 'MAX_FILES', 'CHROMIUM_ARGS', 'HEAR_URL', 'HEAR_MODEL']

/** One of the variables that a person sets. */
export type Variable = (typeof VARIABLES)[number]

/** An environment as a process and a command of the command line hold it. */
export type Environment = Readonly<Record<string, string | undefined>>

/** Every name of this variable, today's word first. */
export declare function variableNames(name: Variable): string[]

/** The name under which this variable is set, today's word first, with its value as it is. Nothing where it is set under none. */
export declare function variableSet(env: Environment, name: Variable): { setAs: string; value: string } | undefined

/** The value of this variable as it is set, under today's word first, or nothing. */
export declare function variableValue(env: Environment, name: Variable): string | undefined

/** The variables that are set under more than one of their names to values that differ: the name that is taken, and the names whose other value is passed over. */
export declare function setTwice(env: Environment): { taken: string; left: string[] }[]
