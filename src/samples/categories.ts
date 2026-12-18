/**
 * The kinds of example, in the order the examples browser shows their tabs: the app's own kind first, then a
 * factory as a specification, designed before any tool is chosen, then the loops that send work back, then what
 * is built, where it runs, what it holds, how it is kept safe, how work moves and how it is kept running, and
 * last how much flows from where to where.
 * An example has one home: its row of the registry names one of these (`SampleInfo.category`, index.ts). Every
 * kind holds at least one example, and a test fails where one has none; a kind without a card would have no tab
 * (browser/catalog.ts).
 * A kind that says `startHere` shows its first example on the tab "Start here" as well; any other has its tab alone.
 */
export const CATEGORIES = [
  { id: 'ai-factories', name: 'AI factories', startHere: true },
  { id: 'factory-specs', name: 'Factory specs' },
  { id: 'loop-engineering', name: 'Loop engineering' },
  { id: 'architecture', name: 'Architecture', startHere: true },
  { id: 'c4', name: 'C4' },
  { id: 'cloud', name: 'Cloud' },
  { id: 'network', name: 'Network' },
  { id: 'data', name: 'Data', startHere: true },
  { id: 'security', name: 'Security' },
  { id: 'process', name: 'Process', startHere: true },
  { id: 'operations', name: 'Operations', startHere: true },
  { id: 'sankey', name: 'Sankey' },
] as const

/** A kind of example: the id a row names, the name on its tab, and whether its first example stands on "Start here" too. */
export interface Category {
  readonly id: string
  readonly name: string
  readonly startHere?: boolean
}

/** The id of one of the app's kinds of example. */
export type CategoryId = (typeof CATEGORIES)[number]['id']
