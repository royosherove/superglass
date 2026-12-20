import { NAME } from '../name.mjs'
import { kinds } from './kinds'
import type { KindRow } from './kinds'

/**
 * What a person can add to the app of their own, who makes it and where it is added: one table.
 *
 * Three rows today. The first is the pack, typed here once: a pack is a folder and no kind of
 * the registry. Then one row for every kind of the registry (`./kinds`), in the registry's order and MADE from
 * the kind's own row, so that a kind registered tomorrow brings its row by itself. A kind that a pack can bring
 * (`KindRow.inPack`: the icon set) has no row of its own: its whole row stands on the row of the pack
 * (`WayRow.madeAlone`), so that what makes one alone, checks it and opens where it is added is still said.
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
  /** On the row of the pack alone: the whole row of each kind that a pack brings and that is also made by itself. */
  madeAlone?: readonly WayRow[]
}

/** One of a row, as a sentence names it: "an icon set", "a view". */
export function oneOf(row: Pick<WayRow, 'name'>): string {
  const name = row.name.toLowerCase()
  return `${/^[aeiou]/.test(name) ? 'an' : 'a'} ${name}`
}

/** The head of a row that stands on another: "An icon set by itself". */
export function byItselfHead(row: Pick<WayRow, 'name'>): string {
  const one = oneOf(row)
  return `${one[0].toUpperCase()}${one.slice(1)} by itself`
}

/** Who does the last step, whatever was made and whoever made it. */
export const WHO_ADDS = 'An agent makes it and stops there: you add it yourself.'

/** The public repository of extra packs of shapes. An address to show and to parse: nothing here fetches it. */
export const EXTRA_SHAPES = 'https://github.com/royosherove/superglass-extra-shapes'

/** The row of the pack as it is typed: a folder with a file that names what it brings. `ways()` adds what stands on it. */
export const PACK_WAY: WayRow = {
  id: 'pack',
  name: 'Pack',
  about: 'New shapes, pictures to place and an icon set, in a folder that you install.',
  ask: 'make me a pack of shapes for ...',
  whoMakes: 'ownAgentOrHand',
  whoAdds: `You install the folder: ${NAME.command} pack install <folder>.`,
  check: `${NAME.command} pack check <folder>`,
  door: 'settings.iconPacks',
  page: { file: 'extend.md', heading: 'A pack' },
  examples: () => Promise.resolve(['hello']),
  cannot: 'A pack brings shapes, pictures and an icon set: it runs no code and changes no shape that ships.',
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

/** The kinds that have a row of their own: every kind that is registered now and that no pack brings. */
export function kindsWithRow(): readonly KindRow[] {
  return kinds().filter((kind) => kind.inPack !== true)
}

/** The rows: the pack, which carries the row of every kind that a pack brings, then the other kinds that are registered now. */
export function ways(): readonly WayRow[] {
  const inPack = kinds().filter((kind) => kind.inPack === true)
  return [{ ...PACK_WAY, madeAlone: inPack.map(wayOfKind) }, ...kindsWithRow().map(wayOfKind)]
}

/** Every row flat, a carried one after the row that carries it: what asks by the id of a way reads this. */
export function everyWay(): readonly WayRow[] {
  return ways().flatMap((row) => [row, ...(row.madeAlone ?? [])])
}
