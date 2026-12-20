import path from 'node:path'
import { registerBuiltInKinds } from '../../src/extend/builtInKinds'
import { byItselfHead, WHO_ADDS, ways } from '../../src/extend/ways'
import type { WayRow } from '../../src/extend/ways'
import { NAME as PRODUCT_NAME } from '../../src/name.mjs'
import { flag } from '../args'
import type { Command, Outcome } from '../command'
import { CliError, EXIT } from '../errors'
import { pathSaid } from '../pathSaid'
import { skillDir } from '../paths'
import { plainFile } from '../skillFiles'

/**
 * `superglass extend`: what a person can add to the app of their own, at a terminal. The rows are the app's one
 * table (src/extend/ways.ts) and the page is the skill's own file: this command only prints them. It reads no
 * workspace, asks no server and writes nothing.
 */

const NAME = 'extend'

/** The page of the skill that says how the app is extended, by its name in the skill's folder. */
const PAGE = 'extend.md'

/** Who makes a thing, said to whoever reads a terminal: the table holds a word of code. */
const WHO_MAKES: Record<WayRow['whoMakes'], string> = {
  chat: 'the agent of the chat in the app, or an agent of your own',
  ownAgentOrHand: 'an agent of your own that has a terminal, or you by hand',
}

/** What a row says under its name, on four lines: what it is, who makes it, the command that checks it and where its steps stand. */
function factsSaid(row: WayRow): string[] {
  const facts: ReadonlyArray<readonly [string, string]> = [
    ['Who makes it:', WHO_MAKES[row.whoMakes]],
    ['The check:', row.check],
    ['The steps:', `${row.page.file}, "${row.page.heading}"`],
  ]
  return [`  ${row.about}`, ...facts.map(([head, fact]) => `  ${head.padEnd(14)}${fact}`)]
}

/** A row: its name and its four lines, then, two spaces in, the same of each thing that it brings and that is also made by itself. */
function rowSaid(row: WayRow): string {
  const alone = (row.madeAlone ?? []).flatMap((part) => [byItselfHead(part), ...factsSaid(part)].map((said) => `  ${said}`))
  return [row.name, ...factsSaid(row), ...alone].join('\n')
}

/** A row as data: its examples by name, and so every row that stands on it. */
async function rowAsData({ examples, madeAlone, ...row }: WayRow): Promise<object> {
  const alone = madeAlone === undefined ? {} : { madeAlone: await Promise.all(madeAlone.map(rowAsData)) }
  return { ...row, examples: await examples(), ...alone }
}

/** Where the pages that the rows name are read. */
const PAGES_ARE = `The steps are pages of the agent skill: "${PRODUCT_NAME.command} ${NAME} --page" prints ${PAGE},
and "${PRODUCT_NAME.command} skill path" prints the folder they are in.`

async function rowsSaid(): Promise<Outcome> {
  registerBuiltInKinds()
  const rows = ways()
  const asData = await Promise.all(rows.map(rowAsData))
  return { json: { rows: asData, whoAdds: WHO_ADDS, page: PAGE }, text: [...rows.map(rowSaid), `${WHO_ADDS}\n${PAGES_ARE}`].join('\n\n') }
}

async function pageSaid(): Promise<Outcome> {
  const file = path.join(skillDir(), PAGE)
  const bytes = await plainFile(file)
  if (bytes === undefined) throw new CliError(`${PAGE} is not in this copy of ${PRODUCT_NAME.display}: no file is at ${pathSaid(file)}.`, EXIT.unavailable)
  const text = bytes.toString('utf8')
  // The page ends with a line break, as a file does; the terminal's own ends the last line that is printed.
  return { json: { file: PAGE, text }, text: text.replace(/\n$/, '') }
}

export const waysToExtendCommand: Command = {
  name: NAME,
  group: 'Reference',
  summary: 'what you can add of your own, who makes it and where its steps are',
  usage: `${PRODUCT_NAME.command} ${NAME} [--page] [--json]`,
  help: `What can be added to ${PRODUCT_NAME.display}: a pack, and every kind of extension that this build
reads. For each it prints what it is, who makes it, the command that checks it and the page of the agent skill
that has its steps. An icon set comes in a pack, so it has no row of its own: how one is made by itself is
printed under the pack. It reads no workspace, asks no server and writes nothing.

Options
  --page                 print the page of the skill that says how to make each (${PAGE}), as it ships
  --json                 print { rows, whoAdds, page } as JSON: a row has the examples that ship, by name,
                         and the row of the pack has madeAlone, the row of the icon set by itself;
                         with --page: { file, text }
  -h, --help             show this help

Examples
  ${PRODUCT_NAME.command} ${NAME}
  ${PRODUCT_NAME.command} ${NAME} --page
  ${PRODUCT_NAME.command} ${NAME} --json`,
  options: { page: { type: 'boolean' } },
  positionals: [0, 0],
  run: (_ctx, args) => (flag(args, 'page') === true ? pageSaid() : rowsSaid()),
}
