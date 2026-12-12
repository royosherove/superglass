import { commentsOf } from '../../scripts/name-guard.mjs'

/** A source file whose elements hold text that a person reads. */
export const ELEMENTS = /\.[jt]sx$/

/** The source with every comment made blank, line breaks kept: a place in it is the same place in the file. */
export function withoutComments(file: string, text: string): string {
  let code = text
  for (const [start, end] of commentsOf(text, { elements: ELEMENTS.test(file) }).comments) code = code.slice(0, start) + code.slice(start, end).replace(/[^\n]/g, ' ') + code.slice(end)
  return code
}

/**
 * Whether each letter of a source without comments stands between quotation marks. A text between ' or " ends
 * with its line; a template goes on over lines, and what stands in its `${}` is code again.
 */
export function quoted(code: string): boolean[] {
  const inText: boolean[] = new Array(code.length).fill(false)
  // What the reader is inside of, innermost last: a quotation mark, or the depth of braces of a template's code.
  const inside: (string | number)[] = []
  for (let at = 0; at < code.length; at++) {
    const char = code[at]
    const top = inside.at(-1)
    if (typeof top === 'string') {
      if (char === '\\') at++
      else if (char === top || (char === '\n' && top !== '`')) inside.pop()
      else if (top === '`' && char === '$' && code[at + 1] === '{') {
        inside.push(0)
        at++
      } else inText[at] = true
    } else if (char === "'" || char === '"' || char === '`') inside.push(char)
    else if (typeof top === 'number' && char === '{') inside[inside.length - 1] = top + 1
    else if (top === 0 && char === '}') inside.pop()
    else if (typeof top === 'number' && char === '}') inside[inside.length - 1] = top - 1
  }
  return inText
}
