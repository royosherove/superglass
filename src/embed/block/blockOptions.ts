/**
 * The options of a block, in one table: the help of a command, the words of a tool, a panel and a page say an
 * option as its row says it, and `optionsSet` is how the maker and the reader both tell what is set.
 */

/** The options as a block holds them: each stands in the block only where it is set. */
export interface BlockOptions {
  view?: '2d' | '3d'
  play?: 'auto'
  screen?: 'phone' | 'computer'
  names?: 'off'
  height?: number
}

/** One option: its key in the block, what it takes, what holds where it is not set, and one sentence on what it does. */
export interface BlockOption {
  name: keyof BlockOptions
  takes: string
  default: string
  says: string
  /** Whether a value is one that the option takes. */
  holds: (value: unknown) => boolean
}

/** The least and the greatest height that a block may ask for, in pixels. */
const HEIGHT = { least: 100, most: 4000 } as const

export const BLOCK_OPTIONS: readonly BlockOption[] = [
  {
    name: 'view',
    takes: '2d or 3d',
    default: 'the view that the diagram opens in',
    says: 'Shows the diagram flat or in 3D first.',
    holds: (value) => value === '2d' || value === '3d',
  },
  // Before the height: the height is looked for at the end of the text (./heightAtTheEnds.ts).
  {
    name: 'play',
    takes: 'auto',
    default: 'nothing moves until the reader presses Play',
    says: 'Starts the data flow as the diagram opens and keeps the bar with its Stop in sight.',
    holds: (value) => value === 'auto',
  },
  {
    name: 'screen',
    takes: 'phone or computer',
    default: 'the diagram is framed as in the app, and a long name of a layer may end at the edge',
    says: 'Frames the diagram close, with room for the names of its layers: phone from the front where the frame is upright and with no cube, computer from the corner and clear of the cube.',
    holds: (value) => value === 'phone' || value === 'computer',
  },
  {
    name: 'names',
    takes: 'off',
    default: 'each layer has its name beside its sheet',
    says: 'Leaves the names of the layers out: their sheets stay.',
    holds: (value) => value === 'off',
  },
  {
    name: 'height',
    takes: `a whole number of pixels from ${HEIGHT.least} to ${HEIGHT.most}`,
    default: 'five eighths of the width, from 240 to 720 pixels',
    says: 'Sets how tall the diagram stands in the page.',
    holds: (value) => Number.isInteger(value) && (value as number) >= HEIGHT.least && (value as number) <= HEIGHT.most,
  },
]

/**
 * Of what was given, the options that are set, in the order of the table: each key of the table whose value
 * the option takes. Any other key, and a value that its option does not take, is passed over and is no error.
 */
export function optionsSet(given: unknown): BlockOptions {
  if (typeof given !== 'object' || given === null) return {}
  const set = BLOCK_OPTIONS.filter(({ name, holds }) => Object.hasOwn(given, name) && holds((given as Record<string, unknown>)[name]))
  return Object.fromEntries(set.map(({ name }) => [name, (given as Record<string, unknown>)[name]]))
}
