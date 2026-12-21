/**
 * The comment at the head of the viewer's file: it says whose the file is to whoever holds the file alone.
 * It begins as a comment that a minifier keeps, and it is plain ASCII on one line, so that it reads the same
 * in a page of any charset and can end nothing that stands around it.
 */

/** What the comment says, each as the build read it: nothing of it is typed here. */
export interface WhoseItIs {
  /** The name of the app. */
  name: string
  /** The version of the app. */
  version: string
  /** The licence of the app in short, with its copyright line. */
  licence: string
  /** The name of the file with the licences of what is inside, which stands beside the viewer's file. */
  notices: string
}

/** The most letters of the comment, with its line break. */
const MOST_LETTERS = 400

/** What no value of the comment may hold, each with the pattern that finds it. */
const NOT_IN_A_VALUE: readonly (readonly [what: string, found: RegExp])[] = [
  ['a line break', /[\n\r]/],
  ['a letter that is not plain ASCII', /[^\n\r\x20-\x7e]/],
  ['the end of a comment', /\*\//],
  ['the end of a script element', /<\/script/i],
  ['an address or a folder', /[\\/]/],
]

/**
 * The comment of the four values. It throws, saying which value and why, where a value is empty or holds
 * what would end the comment, break its line or name a place; a value is never written around.
 */
export function keptComment(whose: WhoseItIs): string {
  for (const [place, value] of Object.entries(whose)) {
    if (value.trim() === '') throw new Error(`The comment at the head of the file cannot say the ${place}: it is empty.`)
    const holds = NOT_IN_A_VALUE.filter(([, found]) => found.test(value)).map(([what]) => what)
    if (holds.length > 0) throw new Error(`The comment at the head of the file cannot say the ${place}: it holds ${holds.join(', ')}.`)
  }
  const comment = `/*! ${whose.name} ${whose.version} | ${whose.licence} | The licences of what is inside: ${whose.notices}, beside this file. */\n`
  if (comment.length > MOST_LETTERS) throw new Error(`The comment at the head of the file is ${comment.length} letters long, over its ${MOST_LETTERS}.`)
  return comment
}

/** The licence of the app in short: the first line of its licence file and the first line of it that begins with Copyright, as the file has them. */
export function licenceInShort(licenceFile: string): string {
  const lines = licenceFile.split(/\r?\n/).map((line) => line.trim())
  const copyright = lines.find((line) => line.startsWith('Copyright'))
  if (copyright === undefined) throw new Error('The licence file has no line that begins with Copyright.')
  return `${lines.find((line) => line !== '')}, ${copyright}`
}
