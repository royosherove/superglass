import { describe, expect, it } from 'vitest'
import { arrangeCommands } from './commands/defs/arrange'
import { fileCommands } from './commands/defs/file'
import { flowCommands } from './commands/defs/flow'
import { FIND_A_COMMAND, helpCommands } from './commands/defs/help'
import { SANKEY_AMOUNTS, SANKEY_COLOURS_CHOICES, SANKEY_STYLE_CHOICES, sankeyCommands } from './commands/defs/sankey'
import { sankeyAddCommands } from './commands/defs/sankeyAdd'
import { SANKEY_ADD } from './commands/defs/sankeyAddId'
import {
  AMOUNT_ROW,
  BACK_ROW,
  COLOURS_ROW,
  COPY_TABLE_HINT,
  COPY_TABLE_ROW,
  PLAIN_CONNECTOR_ROW,
  STRAIGHTEN_ROW,
  SANKEY,
  SELECT_WHOLE,
  STEPS_HINT,
  STEPS_ROW,
  STYLE_ROW,
  TIDY_ROW,
} from './commands/defs/sankeyWords'
import type { CommandDef } from './commands/meta'
import { formatChord } from './commands/registry'
import { AI_FACTORY, BASIC } from './factory/words/leanLines'
import { readSankeyTable } from './model/sankeyTable'
import { NAME } from './name.mjs'
import { CATEGORIES } from './samples/categories'
import { bulletsOf, deadLinksOf, isThere, onOneLine, read } from './testing/pages'
import { APPLY, RAW_TABLE } from './ui/sankeySheet/sankeyRawWords'
import { AMOUNTS, UNIT, WHOLE } from './ui/sankeySheet/words'
import { OPTIONS_TITLE } from './ui/shapeOptions/words'

/** The page for people on Sankey diagrams, from the root of the repository. */
const PAGE = 'docs/sankey.md'

/** The title of a command as the app declares it: a command that is gone fails here. */
function titleOf(commands: readonly CommandDef[], id: string): string {
  const command = commands.find((one) => one.id === id)
  expect(command, id).toBeDefined()
  return command?.title ?? ''
}

/** The choices of a row as a sentence lists them: "one, two or three". */
const listed = (names: readonly string[]): string => `${names.slice(0, -1).join(', ')} or ${names.at(-1)}`

/** The hint of a row as it stands after the row's name and a colon. */
const afterColon = (hint: string): string => `${hint[0].toLowerCase()}${hint.slice(1)}.`

describe('the page on Sankey diagrams', () => {
  it('README.md names Sankey diagrams in one bullet of its Features, which links the page', () => {
    const readme = read('README.md')
    const named = bulletsOf(readme).filter((bullet) => /sankey/i.test(bullet))
    expect(named).toHaveLength(1)
    const features = readme.slice(readme.indexOf('\n## Features\n')).split('\n## ')[1]
    expect(features).toContain(named[0])
    expect(named[0]).toContain(`(${PAGE})`)
    expect(isThere(PAGE)).toBe(true)
  })

  it('docs/sankey.md names each row, tab, button and command as the app names it', () => {
    const page = onOneLine(read(PAGE))
    const find = helpCommands().find((command) => command.id === FIND_A_COMMAND)
    const files = fileCommands()
    expect(page).toContain(`"${titleOf(sankeyAddCommands(), SANKEY_ADD)}" in the list of commands, ${formatChord(find?.keys?.[0] ?? '', 'other')} (`)
    expect(page).toContain(`"${titleOf(files, 'file.examples')}" in the File menu has a tab "${CATEGORIES.find((category) => category.id === 'sankey')?.name}".`)
    expect(page).toContain(`choose "${OPTIONS_TITLE}". The tab "${AMOUNTS}" has the amounts of that one bar or band. Press "${WHOLE}" there for every amount and for the field "${UNIT}"`)
    expect(page).toContain(`"${titleOf(sankeyCommands(), SANKEY_AMOUNTS)}" in the list of commands opens the same tab for the selected bar or band.`)
    expect(page).toContain(`"${RAW_TABLE}" shows every band`)
    expect(page).toContain(`press "${APPLY}"`)
    expect(page).toContain(`The commands "${titleOf(arrangeCommands(), 'arrange.taller')}" and "${titleOf(arrangeCommands(), 'arrange.shorter')}" do the same.`)
    const styles = listed(SANKEY_STYLE_CHOICES.map((choice) => choice.name))
    const colours = listed(SANKEY_COLOURS_CHOICES.map((choice) => choice.name))
    expect(page).toContain(`The row "${SANKEY}" holds "${STYLE_ROW}" (${styles}), "${COLOURS_ROW}" (${colours}) and:`)
    expect(page).toContain(`- "${STEPS_ROW}": ${afterColon(STEPS_HINT)}`)
    expect(page).toContain(`- "${TIDY_ROW}": `)
    expect(page).toContain(`- "${COPY_TABLE_ROW}": ${afterColon(COPY_TABLE_HINT)}`)
    expect(page).toContain(`- "${SELECT_WHOLE}".`)
    expect(page).toContain(`A band has three more rows: "${AMOUNT_ROW}", "${BACK_ROW}" and "${PLAIN_CONNECTOR_ROW}".`)
    expect(page).toContain(`A bent band has a fourth: "${STRAIGHTEN_ROW}".`)
    expect(page).toContain(`"${titleOf(flowCommands(), 'flow.toggle')}" in the list of commands`)
    expect(page).toContain(`It plays in ${BASIC}: in ${AI_FACTORY}, click "${BASIC}" first.`)
    expect(page).toContain(`"${titleOf(files, 'file.save')}" in the File menu writes the diagram file.`)
    expect(page).toContain(`A script uses \`${NAME.command} sankey\` (`)
  })

  it('the table that docs/sankey.md shows reads as a Sankey, every row of it', () => {
    const shown = /```\n([\s\S]*?)```/.exec(read(PAGE))?.[1] ?? ''
    const table = readSankeyTable(shown)
    expect(table).toMatchObject({ ok: true, lines: 4, leftOut: [] })
    expect(table.ok && table.rows).toHaveLength(shown.trim().split('\n').length)
  })

  it('docs/sankey.md has no dead link, and a release carries it', () => {
    expect(read(PAGE)).toMatch(/\]\([^)]+\)/)
    expect(deadLinksOf(PAGE)).toEqual([])
    const { files } = JSON.parse(read('package.json')) as { files: string[] }
    expect(files).toContain(PAGE)
  })
})
