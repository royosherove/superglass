/**
 * Stands in the viewer for the sentences about the parts of a figure (src/solid/words.ts). They tell whoever writes
 * the parts how to put them right, and in the viewer nobody writes any. A figure that cannot be built is left out of a
 * still drawing just as it is in the app: there the sentence is empty.
 */
import type * as App from '../../solid/words'

const nothing = (): string => ''

export const PARTS_MARK: string = ''
export const PARTS_LIKE: string = ''
export const FORM: string = ''
export const NOT_JSON: string = ''
export const WRONG_MARK: string = ''
export const NO_PARTS: string = ''
export const TOP_SIZE: string = ''
export const NOTHING_STANDS: string = ''
export const BUILD_SPENT: string = ''
export const SVG_LIKE: string = ''
export const SVG_SPENT: string = ''
export const SVG_GRADIENTS: string = ''
export const SVG_EDGE_ON: string = ''
export const SVG_SIMPLIFIED: string = ''
export const SVG_STANDS_NOT: string = ''

export const tooLong: typeof App.tooLong = nothing
export const tooMany: typeof App.tooMany = nothing
export const nameTooLong: typeof App.nameTooLong = nothing
export const unknownTopKey: typeof App.unknownTopKey = nothing
export const tooManyTriangles: typeof App.tooManyTriangles = nothing
export const svgBevel: typeof App.svgBevel = nothing
export const svgBevelLess: typeof App.svgBevelLess = nothing
export const svgOutlines: typeof App.svgOutlines = nothing
export const svgPoints: typeof App.svgPoints = nothing
export const svgPathTooLong: typeof App.svgPathTooLong = nothing
export const svgPathsTooLong: typeof App.svgPathsTooLong = nothing
export const svgLinesLeftOut: typeof App.svgLinesLeftOut = nothing
export const svgCrossed: typeof App.svgCrossed = nothing
export const countedParts: typeof App.countedParts = nothing
export const builtWords: typeof App.builtWords = nothing
export const builtWordsTyped: typeof App.builtWordsTyped = nothing

/** Whatever sentence is asked for of a part, it is the empty one. */
const OF_A_PART = new Proxy({} as ReturnType<typeof App.partWords>, { get: () => nothing })
export const partWords: typeof App.partWords = () => OF_A_PART
