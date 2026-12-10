/**
 * The kinds of example, in the order the examples browser shows their tabs: the app's own kind first, then what
 * is built, where it runs, what it holds, how it is kept safe, how work moves and how it is kept running.
 * An example has one home: its row of the registry names one of these (`SampleInfo.category`, index.ts). A kind
 * that no example names yet has no tab (browser/catalog.ts).
 */
export const CATEGORIES = [
  { id: 'ai-factories', name: 'AI factories' },
  { id: 'architecture', name: 'Architecture' },
  { id: 'c4', name: 'C4' },
  { id: 'cloud', name: 'Cloud' },
  { id: 'network', name: 'Network' },
  { id: 'data', name: 'Data' },
  { id: 'security', name: 'Security' },
  { id: 'process', name: 'Process' },
  { id: 'operations', name: 'Operations' },
] as const

/** A kind of example: the id a row names, and the name on its tab. */
export interface Category {
  readonly id: string
  readonly name: string
}

/** The id of one of the app's kinds of example. */
export type CategoryId = (typeof CATEGORIES)[number]['id']
