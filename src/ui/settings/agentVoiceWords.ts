/** The words a person reads in the part of Settings that has the agent's answers read aloud: each stands here once, for the part and for its cases. */

/** The part's id among Settings' parts. */
export const AGENT_VOICE_PART_ID = 'agentVoice'

/**
 * The part's heading: what the switch beside it turns, in the words of the command that turns it as well
 * (`ALOUD_TITLE` of ../voice/words.ts). Written here too, and held equal by the part's cases: the browser cases
 * read this file, which therefore imports nothing.
 */
export const AGENT_VOICE_TITLE = 'Read the agent’s answers aloud'

/** The field that narrows the list: its name and the grey words in it. */
export const SEARCH_VOICES = 'Search voices'

/** The list's name for a screen reader. */
export const VOICES_LIST = 'Voices of this computer'

/** The first row of the list: the voice that the browser gives, and the way back to it. */
export const BROWSER_DEFAULT = 'Browser default'

/** The most rows of voices that the list draws: the browser's default stands before them and is not counted. */
export const VOICE_ROWS_MOST = 200

/** Said under the list while voices have no row: how many, and how a person reaches one of them. */
export const moreVoices = (more: number): string => `${more.toLocaleString('en-US')} more ${more === 1 ? 'voice' : 'voices'}. Type in ${SEARCH_VOICES} to find one.`

/** Said in place of the list where no row holds the letters typed. */
export const NO_VOICE_MATCHES = 'No voice matches.'

/**
 * Said under the heading's line while the voice that a person chose is not offered and another reads: the name
 * of the chosen voice, the words after it, the name of the voice that reads, and the sentence's end.
 */
export const readsInstead = <Name>(chosen: Name, reads: Name): [Name, string, Name, string] => [chosen, ' shares its name with an online voice, so ', reads, ' reads instead.']

/** The button that says one sentence in the voice that reads now. */
export const HEAR_IT = 'Hear it'

/** The sentence that the button has said aloud. */
export const HEARD_SENTENCE = 'This voice reads the agent’s answers.'

/** Said beside the button where the browser refused the sentence or the voice failed. */
export const NOT_HEARD = 'This voice could not be heard.'
