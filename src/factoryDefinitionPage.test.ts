import { describe, expect, it } from 'vitest'
import { definitionFileOf, saidWithFile } from './api/definitionFile'
import { applyOps } from './api/ops'
import { fileCommands } from './commands/defs/file'
import { FIND_A_COMMAND, helpCommands } from './commands/defs/help'
import type { CommandDef } from './commands/meta'
import { formatChord, keyWord } from './commands/registry'
import { loadMap } from './definition/map'
import { importer } from './import/definition'
import { ENDING } from './import/definition/definitionBounds'
import { createDocument } from './model/defaults'
import { SAMPLES } from './samples/index'
import { bulletsOf, deadLinksOf, isThere, onOneLine, partUnder, read, tableRowsOf } from './testing/pages'
import { SAVE_TITLE } from './ui/definition/saveWords'
import { ADD_A_NEED } from './ui/definition/words'
import { PART_TITLE } from './ui/inspector/partNames'

/** The page for people on factory definitions, from the root of the repository. */
const PAGE = 'docs/definition.md'
/** The page as the index of docs/ links it, and its neighbours there. */
const FROM_DOCS = PAGE.replace('docs/', '')
const PAGE_BEFORE = 'record-videos.md'
const PAGE_AFTER = 'phases.md'

/** The most lines the page has, and the most letters of one line. */
const MOST_LINES = 70
const MOST_LETTERS = 110
/** The most lines of README.md. */
const README_MOST_LINES = 130

/** The heading of the page under which it lists what a file does not keep. */
const LEAVES_OUT = 'What the file leaves out'

const page = isThere(PAGE) ? read(PAGE) : ''
const said = onOneLine(page)

/** A command as the app declares it: one that is gone fails here. */
function commandOf(commands: readonly CommandDef[], id: string): CommandDef {
  const command = commands.find((one) => one.id === id)
  expect(command, id).toBeDefined()
  return command as CommandDef
}

/** A shortcut as a page writes it the first time: the Windows keys, then the Mac's in a bracket. */
const onBoth = (keys: string): string => `${formatChord(keys, 'other')} (${keys.replace('Mod', keyWord('Mod', 'mac'))} on a Mac)`

/** The name that a file of the pack gives its pack or its shape. */
const nameIn = (file: string): string => (JSON.parse(read(`builtin/abstract/${file}`)) as { name: string }).name

/**
 * A made-up pottery: a card, a line of two stations with a gate between them, and two slots of the platform.
 * It also holds one thing of each sort that the page says a file does not keep, each with a mark of its own.
 */
const MARK = {
  place: 4321,
  size: 333,
  colour: '#3a7d44',
  plain: 'Tea corner',
  joined: 'by handcart',
  layer: 'Back room',
  decision: 'Fire twice',
  scenario: 'Open studio night',
} as const

const slot = (id: string, concept: string, label: string, x: number, z: number, facts?: Readonly<Record<string, string>>): object => ({ op: 'addShape', id, concept, label, position: { x, z }, ...(facts ? { factory: { facts } } : {}) })

const POTTERY: readonly object[] = [
  { op: 'addLayer', name: MARK.layer },
  slot('card', 'abstract-definition', 'Pottery studio', 0, -300),
  { ...slot('wheel', 'abstract-station-build', 'Throwing', MARK.place, 0, { 'needs.max-attempts': '2' }), size: { width: MARK.size }, style: { fill: MARK.colour } },
  slot('kiln', 'abstract-gate-merge', 'Kiln gate', 600, 0, { 'needs.mode': 'human-approves' }),
  slot('glaze', 'abstract-station-verify', 'Glaze check', 900, 0),
  slot('shelf', 'abstract-slot', 'Drying shelf', 300, 300, { is: 'relational-db' }),
  { op: 'addShape', id: 'tea', concept: 'database', label: MARK.plain, layer: MARK.layer, position: { x: 0, z: 600 } },
  { op: 'connect', from: 'wheel', to: 'kiln' },
  { op: 'connect', from: 'kiln', to: 'glaze' },
  { op: 'connect', from: 'wheel', to: 'shelf', factory: { role: 'uses' } },
  { op: 'connect', from: 'tea', to: 'wheel', label: MARK.joined },
  { op: 'setDecision', title: MARK.decision },
  { op: 'setScenario', scenario: MARK.scenario },
]

/**
 * What the page says a file does not keep, a bullet a row, each clause with the mark that the pottery holds of it.
 * The page lists these and nothing else: a clause that no mark holds has no place on it.
 */
const LEFT_OUT: ReadonlyArray<ReadonlyArray<readonly [says: string, mark: string]>> = [
  [
    ['Where a shape stands', `"x":${MARK.place}`],
    ['its size', `"width":${MARK.size}`],
    ['its colours', MARK.colour],
  ],
  [
    ['Shapes that are no slots', MARK.plain],
    ['the connectors that join them', MARK.joined],
  ],
  [['Layers of your own', MARK.layer]],
  [
    ['Decisions', MARK.decision],
    ['scenarios', MARK.scenario],
  ],
]

/** What the page says a file keeps: the card, the stations, the gate and the slot of the pottery, and a need of each sort. */
const KEPT: readonly string[] = ['Pottery studio', 'Throwing', 'Kiln gate', 'Glaze check', 'Drying shelf', 'needs.max-attempts', 'human-approves']

/** Clauses as a sentence lists them: commas, then "and" before the last. */
const listed = (clauses: readonly string[]): string => (clauses.length < 2 ? clauses.join('') : `${clauses.slice(0, -1).join(', ')} and ${clauses.at(-1)}`)

const map = await loadMap()
const pottery = applyOps(createDocument('Pottery studio'), POTTERY).doc
const written = definitionFileOf(pottery, map)

describe('the page on factory definitions', () => {
  it('docs/definition.md is there, short, links another page and has no dead link', () => {
    expect(isThere(PAGE)).toBe(true)
    const lines = page.trimEnd().split('\n')
    expect(lines.length).toBeLessThanOrEqual(MOST_LINES)
    expect(lines.filter((line) => line.length > MOST_LETTERS)).toEqual([])
    expect(page).toMatch(/\]\([^)#]+\.md[^)]*\)/)
    expect(deadLinksOf(PAGE)).toEqual([])
  })

  it('docs/README.md has one row for it, between the rows of Record and of phases, and the row names no address', () => {
    const rows = tableRowsOf(partUnder(read('docs/README.md'), 'For people who draw'))
    const pages = rows.map(([first]) => first)
    const at = pages.indexOf(`[${FROM_DOCS}](${FROM_DOCS})`)
    expect(at).toBeGreaterThan(0)
    expect(pages[at - 1]).toBe(`[${PAGE_BEFORE}](${PAGE_BEFORE})`)
    expect(pages[at + 1]).toBe(`[${PAGE_AFTER}](${PAGE_AFTER})`)
    expect(read('docs/README.md').split(`(${FROM_DOCS})`)).toHaveLength(2)
    expect(rows[at].join(' ')).not.toMatch(/https?:|www\.|\.com\b/)
  })

  it('README.md links it once, in its part Documentation, and stays inside its bound; a release carries it', () => {
    const readme = read('README.md')
    expect(readme.split(`(${PAGE})`)).toHaveLength(2)
    expect(partUnder(readme, 'Documentation')).toContain(`(${PAGE})`)
    expect(readme.trimEnd().split('\n').length).toBeLessThanOrEqual(README_MOST_LINES)
    const { files } = JSON.parse(read('package.json')) as { files: string[] }
    expect(files).toContain(PAGE)
  })

  it('names the commands, their keys, the pack, its shapes, the examples and the ending as the app names them', () => {
    const save = `run "${SAVE_TITLE}"`
    const open = commandOf(fileCommands(), 'file.open')
    const examples = commandOf(fileCommands(), 'file.examples')
    const [listKeys, shapeKey] = commandOf(helpCommands(), FIND_A_COMMAND).keys ?? []
    expect(said).toContain(save)
    expect(said).toContain(`choose "${open.title}" in the ${open.group} menu, or press ${onBoth(open.keys?.[0] ?? '')}`)
    expect(said).toContain(`Choose "${examples.title}" in the ${examples.group} menu`)
    expect(said).toContain(`Press ${onBoth(listKeys)}`)
    expect(said).toContain(`press ${shapeKey} on the drawing`)
    expect(said).toContain(`the pack "${nameIn('superglass-pack.json')}"`)
    expect(said).toContain(`"${nameIn('shapes/abstract-definition.json')}" is the card`)
    expect(said).toContain(`"${nameIn('shapes/abstract-slot.json')}" is a place`)
    expect(said).toContain(`The part "${PART_TITLE.needs}"`)
    expect(said).toContain(`"${ADD_A_NEED}"`)
    for (const id of ['abstract-one-station', 'abstract-factory']) {
      const example = SAMPLES.find((sample) => sample.id === id)
      expect(said, id).toContain(`"${example?.name}"`)
      expect(said, id).toContain(`\`${id}\``)
    }
    expect(said).toContain(`\`${ENDING}\``)
  })

  it('says the head under which a save lists what it left out, as the writer says it', () => {
    const lines = saidWithFile(written)
    expect(lines.length).toBeGreaterThan(2)
    expect(said).toContain(`under \`${lines[1]}\``)
  })

  it('lists what a file leaves out and what it keeps, and the drawing that the file opens as holds the one and not the other', async () => {
    if ('refused' in written) throw new Error(written.refused)
    const opened = await importer.read(new TextEncoder().encode(written.text), `pottery${ENDING}`)
    if ('refused' in opened) throw new Error(JSON.stringify(opened.refused))
    const before = JSON.stringify(pottery)
    const after = JSON.stringify(opened.doc)
    const marks = LEFT_OUT.flat()
    expect(marks.filter(([, mark]) => !before.includes(mark)).map(([says]) => says)).toEqual([])
    expect(marks.filter(([, mark]) => after.includes(mark)).map(([says]) => says)).toEqual([])
    expect(KEPT.filter((word) => !after.includes(word))).toEqual([])
    expect(said).toContain('The file keeps the card, the stations, the gates and the slots with what they need.')
    expect(bulletsOf(partUnder(page, LEAVES_OUT)).map(onOneLine)).toEqual(LEFT_OUT.map((row) => `- ${listed(row.map(([says]) => says))}.`))
  })

  it('names the tool of an agent that opens a file, and the tool that writes one', () => {
    expect(said).toContain('`create_diagram` with `fromFile`')
    expect(said).toContain('An agent calls `export_diagram` with `format` set to `yaml` and `what` to `definition`.')
  })
})
