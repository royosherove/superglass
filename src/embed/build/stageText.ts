/**
 * The text of the stage as the viewer's file holds it: what the build turns in it so that it stands in the
 * one script element of the frame's page, and what it may not hold, because the policy of the frame refuses
 * it, because the viewer was ruled to do without it, or because no word of a policy closes it: a script that
 * runs in the frame could leave it by a peer connection or by turning the address of its own window.
 */

/**
 * The text with the end of a script element and the start of a comment written by the number of their first
 * letter. Both stand only inside texts and patterns of the stage, where the number reads as the letter; where
 * one stood in code the text no longer parses, and the build stops there.
 */
export const writtenForAScript = (stage: string): string => stage.replace(/<(?=\/script|!--)/gi, '\\x3C')

/** A text of JavaScript or JSON with every letter beyond ASCII inside its texts written by its number, so that a page of any charset reads the same file. */
export const asciiWhole = (text: string): string => text.replace(/[\u007f-\uffff]/g, (letter) => `\\u${letter.charCodeAt(0).toString(16).padStart(4, '0')}`)

/** What the viewer's file may not hold, each with the pattern that finds it in a built text. */
const REFUSED: readonly (readonly [what: string, found: RegExp])[] = [
  ['a worker', /new\s+(?:Shared)?Worker\s*\(/],
  ['a blob address', /createObjectURL/],
  ['parts that a worker reads', /importScripts/],
  ['a text run as code', /\beval\s*\(|new\s+Function\s*\(/],
  ['WebAssembly', /WebAssembly/],
  ['a style element made while the page runs', /document\.createElement\(\s*["'`]style["'`]/],
  ['a style written as the text of an attribute', /setAttribute\(\s*["'`]style["'`]/],
  ['a peer connection', /RTC(?:Peer|Data)|webkitRTC/],
  ['the address of its own window turned', /location\.(?:assign|replace)\s*\(|location\.href\s*=(?!=)|\b(?:window|self|top|parent|document|globalThis)\.location\s*=(?!=)/],
]

/** What a built text holds that the viewer's file may not hold; empty for a text that may stand. */
export const refusedIn = (built: string): string[] => REFUSED.filter(([, found]) => found.test(built)).map(([what]) => what)

/**
 * The most that the viewer's file may weigh, as written and as gzip packs it. The build fails past either.
 * They stand a little over what the first build measured; a cut of weight lowers them, and nothing raises
 * them without a word.
 */
export const VIEWER_BUDGET = { written: 10_900_000, packed: 3_500_000 } as const
