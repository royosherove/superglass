/** The words a person reads in the part "The agent's voice" of Settings: each stands here once, for the part and for its cases. */

/** The part's id among Settings' parts. */
export const AGENT_VOICE_PART_ID = 'agentVoice'

/** The part's heading. */
export const AGENT_VOICE_TITLE = 'The agent’s voice'

/** The field that narrows the list: its name and the grey words in it. */
export const SEARCH_VOICES = 'Search voices'

/** The list's name for a screen reader. */
export const VOICES_LIST = 'Voices of this computer'

/** The first row of the list: the voice that the browser gives, and the way back to it. */
export const BROWSER_DEFAULT = 'Browser default'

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
