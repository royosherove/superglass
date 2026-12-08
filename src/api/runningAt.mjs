/**
 * The sentence by which a server says where it listens, and the reader of that sentence.
 *
 * The server and the command line say it. The command line reads the address back out of what a server that it
 * started in the background wrote to its log, and a script that starts a server of its own reads it the same
 * way. The two stand together here, so that the sentence cannot change without its reader.
 *
 * A plain module, so that a script, which Node runs as it stands, reads the same sentence as the server and the
 * command line.
 */
import { NAME } from '../name.mjs'

/** The sentence: the name, "is running at" and the address. With `already`, of a server that was listening before it was asked for. */
export const runningAt = (address, { already = false } = {}) => `${NAME.display} is ${already ? 'already ' : ''}running at ${address}`

const SAID = new RegExp(`${NAME.pattern.display} is (?:already )?running at (\\S+)`)

/** The address in what a server said, in either form of the sentence: undefined where the sentence is not there. */
export const addressSaid = (said) => SAID.exec(said)?.[1]
