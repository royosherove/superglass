/** The words of the window "Legend of the colours": each stands here once, where a browser case reads it too. */

export const WINDOW_TITLE = 'Legend of the colours'
export const WINDOW_SAYS = 'Write what a colour means. A colour without words is left out.'
export const FIELD_HOLDS = 'What it means'
export const CANCEL = 'Cancel'
export const ADD = 'Add legend'
export const CHANGE = 'Change legend'

/** How many shapes wear a colour. */
export const wornSaid = (count: number): string => (count === 0 ? 'no shape' : `${count.toLocaleString('en-US')} ${count === 1 ? 'shape' : 'shapes'}`)

/** What a field is called by a screen reader. */
export const fieldNamed = (name: string, count: number): string => `What ${name} means, ${wornSaid(count)}`

/** Why the button waits, where more colours have words than a legend lists. */
export const tooManySaid = (words: number, most: number): string => `A legend lists ${most} colours at the most: clear the words of ${words - most}.`
