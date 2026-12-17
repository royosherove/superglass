/** Makes the text of Mermaid flowcharts for tests: every fixture is written by the test that reads it. */

const sign = (code: number): string => String.fromCodePoint(code)

/** A flowchart of these statements, a line each, under a header. */
export const flowchart = (statements: readonly string[], header = 'flowchart TD'): string => `${[header, ...statements].join('\n')}\n`

/** A node: its id alone, or its id with words in a bracket form. */
export const node = (id: string, words?: string, [open, close]: readonly [string, string] = ['[', ']']): string => (words === undefined ? id : `${id}${open}${words}${close}`)

/** A link from one node to another. */
export const link = (from: string, to: string, arrow = '-->'): string => `${from} ${arrow} ${to}`

/** The lines of a subgraph: under its id, or under a title in brackets after the id. */
export const subgraph = (id: string, statements: readonly string[], title?: string): string[] => [`subgraph ${id}${title === undefined ? '' : ` [${title}]`}`, ...statements, 'end']

/** A tag of markup, as a label may hold one. */
export const tag = (inside: string): string => `${sign(60)}${inside}${sign(62)}`

/** An address that a text may ask a reader to fetch or to follow: no reader may keep any part of it. */
export const address = (last: string): string => ['https:', '', 'example.com', last].join('/')

/** So many things, each made from its number, counted from 1. */
export const many = <T>(count: number, make: (number: number) => T): T[] => Array.from({ length: count }, (_, at) => make(at + 1))

/** The bytes of a text file. */
export const bytesOf = (text: string): Uint8Array => new TextEncoder().encode(text)
