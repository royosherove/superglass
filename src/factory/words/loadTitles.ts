/**
 * The titles of the commands that play and send all the work of a scenario, in their one place. They stand here,
 * below the interface, because the strip's headline (./headline.ts) names its button by the command's title and
 * is pure: the commands read them (src/commands/defs/factory.ts and the views' own), and so do the buttons that
 * do the same. No import: the file is words.
 */

/** The title of `factory.stream` (earlier "Play the whole stream"). */
export const PLAY_ALL_TITLE = 'Play all the work from the start'

/**
 * The title of `simulate.load.stream` and `bottleneck.load.stream` (earlier
 * "Send a stream"): the button on both views' cards and on the strip of a scenario that sends only what it lists.
 */
export const KEEP_ARRIVING_TITLE = 'Keep work arriving for the whole run'

/** What a command that needs all the work says where the scenario sends only what it lists: it names the command to choose. */
export const KEEP_ARRIVING_FIRST = `Choose “${KEEP_ARRIVING_TITLE}” first`

/** Why `factory.stream` cannot run where the scenario sends only what it lists. */
export const NO_LOAD_TO_PLAY = `This scenario has no load: choose “${KEEP_ARRIVING_TITLE}” first`
