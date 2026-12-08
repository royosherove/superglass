/**
 * The words of the part "Agent's style guide" of Settings (./AgentStylePart.tsx), the name it goes by, and the
 * words of the way back beside the chat's line for a change the agent made (../agent/StyleBack.tsx): each stands
 * here once, for the part, the chat and their cases.
 */

/** The part's id in the list of Settings' parts: what opens Settings at it names it by this. */
export const AGENT_STYLE_PART_ID = 'agentStyle'

/** The part's heading in Settings, and the name of its field. */
export const AGENT_STYLE_TITLE = 'Agent’s style guide'

/** The row of the chat's menu that opens Settings at this part: a row that opens a dialog ends in an ellipsis. */
export const STYLE_GUIDE_ROW = 'Style guide…'

/** What the text is for, and where it is kept: a file of the workspace, where every other part of Settings is kept in this browser. */
export const STYLE_WHOSE = 'What the agent in the chat is told about drawing, with every message you send it. Kept as a text file in your workspace folder, not in this browser: change it here or in any editor.'

/** The part's own way back: the file goes, and the app's own text is told again. */
export const PUT_BACK_OWN = 'Put back the app’s own'

/** The button beside the chat's line "Changed the style guide": the way back for that turn. */
export const PUT_BACK = 'Put back'

/** What that button says once the style guide is what it was before the turn. */
export const WAS_PUT_BACK = 'Was put back'

/** Said in the app's voice when it is. */
export const STYLE_IS_BACK = 'Your style guide is as it was before the agent changed it.'
