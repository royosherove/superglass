/** Makes DOT texts for tests: every fixture is written by the test that reads it. */

type Attributes = Readonly<Record<string, string>>

const BARE = /^[A-Za-z_][A-Za-z_0-9]*$/
const KEYWORDS = /^(node|edge|graph|digraph|subgraph|strict)$/i

/** A name or a value as DOT writes it: bare where it can be, else quoted. A value between angle brackets is written as it is. */
export const id = (text: string): string =>
  (BARE.test(text) && !KEYWORDS.test(text)) || (text.startsWith('<') && text.endsWith('>')) ? text : `"${text.replace(/"/g, '\\"')}"`

const list = (attributes?: Attributes): string =>
  attributes && Object.keys(attributes).length > 0
    ? ` [${Object.entries(attributes)
        .map(([key, value]) => `${key}=${id(value)}`)
        .join(', ')}]`
    : ''

export const node = (name: string, attributes?: Attributes): string => `${id(name)}${list(attributes)};`
/** An edge statement: a chain of ends, each a name, a set written by `set` or a subgraph written by `subgraph`. */
export const edge = (ends: readonly string[], attributes?: Attributes, sign = '->'): string =>
  `${ends.map((end) => (end.startsWith('{') || end.startsWith('subgraph ') ? end : id(end))).join(` ${sign} `)}${list(attributes)};`
export const set = (...names: string[]): string => `{ ${names.map(id).join(' ')} }`
/** The defaults of nodes, of edges or of the graph from here on. */
export const defaults = (of: 'node' | 'edge' | 'graph', attributes: Attributes): string => `${of}${list(attributes)};`
export const subgraph = (name: string, ...lines: string[]): string => `subgraph ${id(name)} {\n${lines.join('\n')}\n}`
/** A cluster with its title and what stands in it. */
export const cluster = (name: string, title: string, ...lines: string[]): string => subgraph(`cluster_${name}`, `label=${id(title)};`, ...lines)
/** The box that the braces around this statement say of themselves: its lower left corner and then its upper right, as the file writes them. */
export const box = (bb: string): string => `bb=${id(bb)};`
export const digraph = (...lines: string[]): string => `digraph {\n${lines.join('\n')}\n}\n`
export const graph = (...lines: string[]): string => `graph {\n${lines.join('\n')}\n}\n`
export const bytesOf = (text: string): Uint8Array => new TextEncoder().encode(text)
