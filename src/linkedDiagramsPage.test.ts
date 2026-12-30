import { describe, expect, it } from 'vitest'
import { COMMANDS } from '../cli/run'
import { LINKED_FOLDER, MOST_ADDRESSES, MOST_FOLDER_BYTES } from '../server/linkedCopies'
import { AT_MOST_MS, MOST_BYTES } from '../server/outside'
import { diagramCommands } from './commands/defs/diagrams'
import { FIND_A_COMMAND, helpCommands } from './commands/defs/help'
import type { CommandDef } from './commands/meta'
import { formatChord, keyWord } from './commands/registry'
import { fileOfDiagram, LINKED_DIAGRAM_CONCEPT, OPEN_LINKED } from './model/linkedDiagram'
import { NAME } from './name.mjs'
import { deadLinksOf, isThere, onOneLine, partUnder, read, tableRowsOf } from './testing/pages'
import { PART_TITLE } from './ui/inspector/partNames'
import { PUT_TITLE } from './ui/insideCopy/insideCopyWords'
import { BRING, TAKE_ORIGINAL } from './ui/insideCopy/updateCopySaid'
import { DAY_MS } from './ui/linked/checkDue'
import { COPY_COMMANDS, COPY_ROWS, findingSays, FORGET, KEPT_LIST, QUESTION } from './ui/linked/words'
import { OPTIONS_TITLE } from './ui/shapeOptions/words'

/** The page for people on linked diagrams, from the root of the repository. */
const PAGE = 'docs/linked-diagrams.md'
/** The page as the index of docs/ links it. */
const FROM_DOCS = PAGE.replace('docs/', '')
/** The page before it, in the table of the index. */
const PAGE_BEFORE = 'sankey.md'

/** The most lines the page has, and the most letters of one line. */
const MOST_LINES = 93
const MOST_LETTERS = 110
/** The most lines of README.md. */
const README_MOST_LINES = 130

/** The made-up host and diagram that the page shows. */
const HOST = 'diagrams.example.com'
const DIAGRAM = 'billing'

const MB = 1024 * 1024

/** The part of a Diagram shape's options that sets its link: its fields and its button are read from it as they are written there. */
const OPTIONS_PART = read('src/ui/inspector/LinkedDiagram.tsx')

/** A command as the app declares it: one that is gone fails here. */
function commandOf(commands: readonly CommandDef[], id: string): CommandDef {
  const command = commands.find((one) => one.id === id)
  expect(command, id).toBeDefined()
  return command as CommandDef
}

/** A shortcut as a page writes it the first time: the Windows keys, then the Mac's in a bracket. */
const onBoth = (keys: string): string => `${formatChord(keys, 'other')} (${keys.replace('Mod', keyWord('Mod', 'mac'))} on a Mac)`

describe('the page on linked diagrams', () => {
  it('docs/linked-diagrams.md is there, short, and has no dead link', () => {
    expect(isThere(PAGE)).toBe(true)
    const lines = read(PAGE).trimEnd().split('\n')
    expect(lines.length).toBeLessThanOrEqual(MOST_LINES)
    expect(lines.filter((line) => line.length > MOST_LETTERS)).toEqual([])
    expect(read(PAGE)).toMatch(/\]\([^)]+\)/)
    expect(deadLinksOf(PAGE)).toEqual([])
  })

  it('docs/README.md has one row for it, after the row of Sankey diagrams, in the table for people who draw', () => {
    const pages = tableRowsOf(partUnder(read('docs/README.md'), 'For people who draw')).map(([page]) => page)
    const at = pages.indexOf(`[${FROM_DOCS}](${FROM_DOCS})`)
    expect(at).toBeGreaterThan(0)
    expect(pages[at - 1]).toBe(`[${PAGE_BEFORE}](${PAGE_BEFORE})`)
    expect(read('docs/README.md').split(`(${FROM_DOCS})`)).toHaveLength(2)
  })

  it('README.md links it once, in its part Documentation, and stays inside its bound; a release carries it', () => {
    const readme = read('README.md')
    expect(readme.split(`(${PAGE})`)).toHaveLength(2)
    expect(partUnder(readme, 'Documentation')).toContain(`(${PAGE})`)
    expect(readme.trimEnd().split('\n').length).toBeLessThanOrEqual(README_MOST_LINES)
    const { files } = JSON.parse(read('package.json')) as { files: string[] }
    expect(files).toContain(PAGE)
  })

  it('names the shape, its options and the ways inside as the app names them', () => {
    const page = onOneLine(read(PAGE))
    const shape = JSON.parse(read(`builtin/flow/shapes/${LINKED_DIAGRAM_CONCEPT}.json`)) as { name: string }
    expect(page).toContain(`Add the shape "${shape.name}", right-click it and choose "${OPTIONS_TITLE}". The tab "${PART_TITLE.linked}" has`)
    const fields = [...OPTIONS_PART.matchAll(/<Field label="([^"]+)"/g)].map(([, label]) => label)
    expect(fields).toHaveLength(2)
    for (const field of fields) expect(page).toContain(`- "${field}": `)
    expect(page).toContain(`\`${fileOfDiagram(DIAGRAM)}\``)
    expect(page).toContain(`\`https://${HOST}/${fileOfDiagram(DIAGRAM)}\``)
    const open = commandOf(diagramCommands(), 'diagram.open')
    expect(page).toContain(`press ${onBoth(open.keys?.[0] ?? '')}, the key of "${open.title}"`)
    expect(page).toContain(`choose "${OPEN_LINKED}"`)
    const button = /onClick=\{quick\.openDiagram\}>\s*([^<]+?)\s*<\/Button>/.exec(OPTIONS_PART)?.[1]
    expect(button).toBeDefined()
    expect(page).toContain(`press "${button}" in its options`)
  })

  it('names the ways to a copy of a diagram as the app names them', () => {
    const page = onOneLine(read(PAGE))
    expect(page).toContain(`Right-click a shape, choose "${PUT_TITLE}" and pick`)
    expect(page).toContain(`"${PART_TITLE.inside}" in the panel says what it is a copy of`)
    expect(page).toContain(`"${BRING}…" shows what is new in the original and changes nothing until you press "${BRING}"`)
    expect(page).toContain(`unless you choose "${TAKE_ORIGINAL}"`)
  })

  it('names the question before a download and its buttons as the app names them', () => {
    const page = onOneLine(read(PAGE))
    expect(page).toContain(`the app asks "${QUESTION.title}"`)
    expect(page).toContain(`- "${QUESTION.no}" is the default`)
    expect(page).toContain(`- "${QUESTION.yes}": `)
    expect(page).toContain(`one button, "${QUESTION.linkInstead}"`)
  })

  it('names the commands about a kept copy, the row of a menu and the message of a change as the app names them', () => {
    const page = onOneLine(read(PAGE))
    const find = commandOf(helpCommands(), FIND_A_COMMAND)
    expect(page).toContain(`the list of commands, ${onBoth(find.keys?.[0] ?? '')}`)
    expect(page).toContain(`- "${COPY_COMMANDS.itself}" switches the check off`)
    expect(page).toContain(`- "${COPY_COMMANDS.check}" asks the host now`)
    expect(page).toContain(`such as "${COPY_ROWS.check(HOST)}"`)
    const [changed] = findingSays(HOST, { found: 'changed', soon: false }).split(' “')
    expect(page).toContain(`A message says "${changed}" and has the button "${COPY_COMMANDS.update}"`)
    expect(page).toContain(`The button "${COPY_COMMANDS.update}" of a message waits`)
    expect(page).toContain(`"${COPY_COMMANDS.previous}" brings back`)
  })

  it('names the folder, the list of kept copies and the question of a forget as the app names them', () => {
    const page = onOneLine(read(PAGE))
    expect(page).toContain(`the folder \`${LINKED_FOLDER}\` of the workspace`)
    expect(COPY_COMMANDS.list.startsWith(KEPT_LIST.title)).toBe(true)
    expect(page).toContain(`"${COPY_COMMANDS.list}" in the list of commands`)
    expect(page).toContain(`each with the button "${KEPT_LIST.forget}"`)
    expect(page).toContain(`"${COPY_COMMANDS.forget}" forgets the copy of the selected shape`)
    expect(page).toContain(`with "${FORGET.keep}" and "${FORGET.forget}"`)
    expect(Object.keys(COMMANDS.find((command) => command.name === 'list')?.options ?? {})).toContain('linked')
    expect(page).toContain(`\`${NAME.command} list --linked\``)
  })

  it('says each figure as the code holds it', () => {
    const page = onOneLine(read(PAGE))
    expect(DAY_MS).toBe(24 * 60 * 60 * 1000)
    expect(page).toContain('once a day at the most, and first a day after the download')
    expect(page).toContain(`can be up to ${MOST_BYTES / MB} MB, and the host has ${AT_MOST_MS / 1000} seconds`)
    expect(page).toContain(`up to ${MOST_ADDRESSES} addresses and ${MOST_FOLDER_BYTES / MB} MB.`)
  })
})
