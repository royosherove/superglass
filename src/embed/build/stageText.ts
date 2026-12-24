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

/** How a text between single quotation marks writes the letters that it cannot hold as they are and that have a short form. */
const SHORT_FORMS: Readonly<Record<string, string>> = { '\\': '\\\\', "'": "\\'", '\n': '\\n', '\r': '\\r', '\t': '\\t' }

/**
 * A text as a text of JavaScript between single quotation marks, which reads back as the same text: one walk
 * that writes the backslash, the single quotation mark, the line end, the carriage return and the tab by their
 * short forms and every other letter under 0x20 by its number in two digits, so that a digit after it is not
 * read with it. A double quotation mark stands as it is, where JSON writes two letters for it.
 */
export const singleQuoted = (text: string): string => `'${text.replace(/[\\']|[^\x20-\uffff]/g, (letter) => SHORT_FORMS[letter] ?? `\\x${letter.charCodeAt(0).toString(16).padStart(2, '0')}`)}'`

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
  ['an example of the app', /agent-platform-2027/],
  ['the talk with a server', /It is kept in this browser from here on/],
  ['the chat with an agent', /The chat could not start on this diagram/],
]

/** What a built text holds that the viewer's file may not hold; empty for a text that may stand. */
export const refusedIn = (built: string): string[] => REFUSED.filter(([, found]) => found.test(built)).map(([what]) => what)

/** What says of a built text that it is not one to hand out, each with the pattern that finds it. */
const NOT_FOR_HANDING_OUT: readonly (readonly [what: string, found: RegExp])[] = [
  ['the development form of the interface library', /jsxDEV|React DevTools/],
  ['a folder of a person', /\/(?:home|Users|root)\/|\b[A-Za-z]:\\+Users\b/],
  ['a letter that is not plain ASCII', /[^\n\x20-\x7e]/],
]

/**
 * What the viewer's file holds that a file for the pages of others may not hold: it is a production build, it
 * names neither the folder that it was built in nor the home folder of anyone, so that it is the same bytes
 * wherever it is built, and it is plain ASCII, so that a page of any charset reads it the same. Empty for a
 * file that may go out.
 */
export const notForHandingOut = (viewer: string, builtIn: string): string[] => [
  ...NOT_FOR_HANDING_OUT.filter(([, found]) => found.test(viewer)).map(([what]) => what),
  ...(viewer.includes(builtIn) ? ['the folder that it was built in'] : []),
]

/**
 * The most that the viewer's file may weigh, as written and as gzip packs it. The build fails past either.
 * They stand a little over what the build for production measured (8,714,874 and 2,724,096); a cut of weight
 * leaves them where they stand: a decision and a commit of their own lower them after the cut is measured,
 * and nothing raises them without a word. Raised once, from 8,888,000 and 2,726,000, when the card of a shape,
 * its lit neighbour and a block that plays by itself had come into the viewer.
 */
export const VIEWER_BUDGET = { written: 8_990_000, packed: 2_780_000 } as const
