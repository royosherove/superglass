/** The words of the row "State" of a shape in the properties panel: each is said here once. */

/** What the row is called. */
export const STATE_ROW = 'State'

/** What stands for no state: the grey of the empty field, the row of the list that takes a state off, and typed into the field it does the same. */
export const NO_STATE = 'None'

/** The grey of the empty field where the selected shapes do not all say the same, as every field of the panel says it. */
export const STATES_DIFFER = 'Mixed'

/** The name of the button that opens the list of the ready states. */
export const READY_STATES_BUTTON = 'Ready states'

/** Said under the row once the field holds as much as a state can be: `most` characters. */
export const stateFull = (most: number): string => `That is as long as a state can be: ${most} characters.`
