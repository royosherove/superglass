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

/** The sign of the start and of the end of a state diagram. */
export const SIGN = '[*]'

/** A state diagram of these statements, a line each, under a header. */
export const stateDiagram = (statements: readonly string[], header = 'stateDiagram-v2'): string => `${[header, ...statements].join('\n')}\n`

/** A transition from one state to another, with words or none. */
export const transition = (from: string, to: string, words?: string): string => `${from} --> ${to}${words === undefined ? '' : ` : ${words}`}`

/** The lines of a state that holds states: under its id, or under words in quotes before the id. */
export const holding = (id: string, statements: readonly string[], words?: string): string[] => [`state ${words === undefined ? id : `"${words}" as ${id}`} {`, ...statements, '}']

/** An entity relationship diagram of these statements, a line each, under its header. */
export const entityDiagram = (statements: readonly string[], header = 'erDiagram'): string => `${[header, ...statements].join('\n')}\n`

/** The lines of a box with its lines between braces: an entity with its attributes. */
export const braced = (name: string, lines: readonly string[]): string[] => [`${name} {`, ...lines, '}']

/** A relationship of two entities, with words or none: the signs of how many about its line. */
export const relationship = (from: string, to: string, words?: string, signs = '||--o{'): string => `${from} ${signs} ${to}${words === undefined ? '' : ` : ${words}`}`

/** A class diagram of these statements, a line each, under its header. */
export const classDiagram = (statements: readonly string[], header = 'classDiagram'): string => `${[header, ...statements].join('\n')}\n`

/** An architecture diagram of these statements, a line each, under its header. */
export const architecture = (statements: readonly string[], header = 'architecture-beta'): string => `${[header, ...statements].join('\n')}\n`

/** A group, a service or a junction of an architecture diagram: its id, then an icon word, a title and the group that it stands in, each where one is given. */
export const thing = (word: 'group' | 'service' | 'junction', id: string, { icon, title, around }: { icon?: string; title?: string; around?: string } = {}): string =>
  `${word} ${id}${icon === undefined ? '' : `(${icon})`}${title === undefined ? '' : `[${title}]`}${around === undefined ? '' : ` in ${around}`}`

/** A mind map of these lines, a line each, under its header. */
export const mindmap = (lines: readonly string[], header = 'mindmap'): string => `${[header, ...lines].join('\n')}\n`

/** A block diagram of these lines, a line each, under one of its header words. */
export const blockDiagram = (lines: readonly string[], header = 'block'): string => `${[header, ...lines].join('\n')}\n`

/** A C4 diagram of these lines, a line each, under one of its header words. */
export const c4Diagram = (lines: readonly string[], header = 'C4Context'): string => `${[header, ...lines].join('\n')}\n`

/** A call of a C4 diagram: a name and, between parentheses, its arguments as they are written. */
export const called = (name: string, ...written: readonly string[]): string => `${name}(${written.join(', ')})`

/** The lines of a block of blocks: under the word alone, or under its id. */
export const blockOf = (lines: readonly string[], id?: string): string[] => [`block${id === undefined ? '' : `:${id}`}`, ...lines, 'end']

/** A line of a mind map: its words after so many blanks. */
export const setIn = (blanks: number, words: string): string => `${' '.repeat(blanks)}${words}`

/** A relation of two classes, with words or none: its line with the signs of its ends. */
export const relation = (from: string, to: string, signs = '-->', words?: string): string => `${from} ${signs} ${to}${words === undefined ? '' : ` : ${words}`}`
