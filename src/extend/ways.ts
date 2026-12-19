import { NAME } from '../name.mjs'
import { kinds } from './kinds'
import type { KindRow } from './kinds'

/**
 * What a person can add to the app of their own, who makes it and where it is added: one table.
 *
 * Four rows today. The first is the pack of shapes and icons, typed here once: a pack is a folder and no kind of
 * the registry. Then one row for every kind of the registry (`./kinds`), in the registry's order and MADE from
 * the kind's own row, so that a kind registered tomorrow brings its row by itself.
 *
 * Whatever says how the app is extended reads this table: the dialog of Help, the skill's page, the command
 * line. Pure: no React, no DOM, no server; it reads the registry when it is asked and keeps nothing.
 */

/** Where a row says its steps: a file of the skill and a heading in it. */
export interface WayPage {
  file: string
  heading: string
}

export interface WayRow {
  /** `pack`, or the id of the kind. */
  id: string
  /** As the app says one of them: "View", "Icon set". */
  name: string
  /** One sentence of what it is. */
  about: string
  /** The sentence a person says for one. */
  ask: string
  /** Who makes it: the agent of the chat, or an agent of the person's own that has a terminal (or the person, by hand). */
  whoMakes: 'chat' | 'ownAgentOrHand'
  /** One sentence of the last step, which is the person's. */
  whoAdds: string
  /** The command that says whether the app takes what was made. */
  check: string
  /** The id of the command that opens where the last step is done. */
  door: string
  /** Where the steps stand. */
  page: WayPage
  /** The examples that ship, by the names they are offered under. */
  examples(): Promise<readonly string[]>
  /** One sentence of what it cannot be. */
  cannot: string
}

/** Who does the last step, whatever was made and whoever made it. */
export const WHO_ADDS = 'An agent makes it and stops there: you add it yourself.'

/** The public repository of extra packs of shapes. An address to show and to parse: nothing here fetches it. */
export const EXTRA_SHAPES = 'https://github.com/royosherove/superglass-extra-shapes'

/** The row of the pack: a folder with a file that names its shapes, and their pictures. */
export const PACK_WAY: WayRow = {
  id: 'pack',
  name: 'Pack of shapes and icons',
  about: 'Shapes of your own with pictures of your own, kept in a folder and listed in the Library.',
  ask: 'make me a pack of shapes for ...',
  whoMakes: 'ownAgentOrHand',
  whoAdds: `You install the folder: ${NAME.command} pack install <folder>.`,
  check: `${NAME.command} pack check <folder>`,
  door: 'settings.iconPacks',
  page: { file: 'extend.md', heading: 'A pack of shapes and icons' },
  examples: () => Promise.resolve(['hello']),
  cannot: 'A pack brings shapes and pictures: it runs no code and changes no shape that ships.',
}

/** The row of a kind, made from the kind's own row in the registry. */
function wayOfKind(kind: KindRow): WayRow {
  return {
    id: kind.id,
    name: kind.name,
    about: kind.about,
    ask: kind.ask,
    whoMakes: 'chat',
    whoAdds: 'You press “Add to my app” on the card that offers it.',
    check: `${NAME.command} extension try <file>`,
    door: 'extend.manage',
    page: { file: 'extensions.md', heading: 'The path, every time' },
    examples: async () => ((await kind.examples?.()) ?? []).map((example) => example.name),
    cannot: 'It is a file of data that the app checks: it runs no code.',
  }
}

/** The rows: the pack, then every kind that is registered now. */
export function ways(): readonly WayRow[] {
  return [PACK_WAY, ...kinds().map(wayOfKind)]
}
