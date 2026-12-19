/** One element of a drawing, or any other object of its file, as the parser hands it over: nothing of it is known yet. */
export type Element = Readonly<Record<string, unknown>>

export const isObject = (value: unknown): value is Element => typeof value === 'object' && value !== null && !Array.isArray(value)

/** A number as the file writes it. What is no number is NaN, so that the maker of the diagram holds it within its bounds and counts it. */
export const numberOf = (value: unknown): number => (typeof value === 'number' ? value : Number.NaN)

/** A text as the file writes it, and no text where it writes anything else. */
export const wordsOf = (value: unknown): string => (typeof value === 'string' ? value : '')

/** Whether a rectangle or an arrow is drawn round: by the key of today, or by the key of older files. */
export const isRound = (element: Element): boolean => (element.roundness !== null && element.roundness !== undefined) || element.strokeSharpness === 'round'

/** Whether an element carries what a diagram does not keep of it: a link, or data of its own under `customData`. */
export const carriesMore = (element: Element): boolean =>
  (typeof element.link === 'string' && element.link !== '') || (isObject(element.customData) && Object.keys(element.customData).length > 0)
