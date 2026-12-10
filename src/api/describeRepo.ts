/**
 * "Describe a repo": the request that asks an agent to draw the architecture of the product in the folder it works
 * in. The Agent tab's button "Describe repo" and the command `describe` read their words here, so both ask for the
 * same thing.
 */

/** What is drawn. Both requests are made of it. */
export const WHAT = 'the current architecture of the product in this folder'

/** The Agent tab's request. A diagram is open there already, so it asks for a new one. */
export const TAB_REQUEST = `Create a new diagram that shows ${WHAT}.`

/**
 * The command's request. The command has made a new, empty diagram for the turn, and an empty diagram keeps its
 * first layer: the agent draws there, and uses that layer or removes it.
 */
export const COMMAND_REQUEST = `Draw ${WHAT}. This diagram is new and empty: draw it here, and use or remove its empty first layer.`
