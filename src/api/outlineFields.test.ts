import { readFileSync } from 'node:fs'
import { fileURLToPath } from 'node:url'
import { describe, expect, it } from 'vitest'
import { createDocument } from '../model/defaults'
import { CONNECTOR_STYLE_WORDS, SHAPE_STYLE_WORDS } from './diff'
import { applyOps } from './ops'
import { describeDocument, SETTING_WORDS } from './outline'

/**
 * The pages that tell an agent which field to send for a look that the outline says, held against the two
 * lists of ./diff.ts that give the outline its words and against the outline of a drawing with every look set.
 */

/** A field of an operation and the word that a line of the outline says for it. */
type Pair = [field: string, word: string]

const read = (file: string): string => readFileSync(fileURLToPath(new URL(`../../${file}`, import.meta.url)), 'utf8')

/** Each page with the heading of the part that holds its table. */
const PAGES: Array<[file: string, heading: string]> = [
  ['docs/api.md', '## The outline'],
  ['skills/superglass/reference.md', '## Reading a diagram: the outline'],
]

/** A value for every look of a shape and of a connector that is not the one of a new shape or connector. */
const SHAPE_LOOK: Record<string, unknown> = {
  fill: '#112233',
  stroke: '#445566',
  strokeWidth: 5,
  dash: 'dashed',
  textColor: '#778899',
  markColor: '#aabbcc',
  fontSize: 31,
  bold: true,
  italic: true,
  font: 'mono',
  iconMode: 'mono',
  opacity: 0.5,
  glow: 0.45,
  radius: 14,
}
const CONNECTOR_LOOK: Record<string, unknown> = { color: '#123456', width: 7, dash: 'dashed', arrowStart: 'dot', arrowEnd: 'bar', opacity: 0.4, fontSize: 21, textColor: '#aabbcc', textBackground: '#113355', glow: 0.45 }

/**
 * The looks of a connector that the outline says and no operation takes yet. The change that lets `connect` and
 * `updateConnector` take one empties this list and names the look in the two tables and in the description.
 */
const SAID_AND_NOT_TAKEN: readonly string[] = ['animate']

/** The looks of a connector that an operation takes, in the order of the list of what changed. */
const CONNECTOR_WORDS_TAKEN = CONNECTOR_STYLE_WORDS.filter(([field]) => !SAID_AND_NOT_TAKEN.includes(field))

/** The looks whose line says something other than the word of the list, each with what the line says after the colon: of a shape, of a connector. */
const WORDED_OTHERWISE: Record<'shape' | 'connector', Record<string, string>> = {
  shape: {
    dash: 'the value alone: dashed',
    iconMode: 'the word "icon" and the value: icon mono',
  },
  connector: {
    dash: 'the value alone: dashed',
    arrowStart: 'the end by its name: dot at its start',
    arrowEnd: 'the end by its name: bar at its end',
  },
}

/** Where a page sends the fields of each line, as the last cell of a row of its table says it. */
const SENT = {
  shape: '`style` of `addShape` and `updateShape`',
  connector: '`style` of `connect` and `updateConnector`',
  connectorItself: '`connect` and `updateConnector`',
  layer: '`addLayer` and `updateLayer`',
  loop: '`addLoop` and `updateLoop`',
  flow: '`flow` of `addShape` and `updateShape`',
  view: '`saveView`',
}

/**
 * The lines of the outline of a drawing made by the operations that the pages name, with every look set: on an
 * icon tile, and on a text, which alone keeps a font, with the other of bold and italic.
 */
function drawn(): Record<'shapes' | 'connector' | 'layer' | 'loop' | 'flow' | 'view', string> {
  const { doc } = applyOps(createDocument('Looks'), [
    { op: 'addLayer', name: 'Painted', color: '#0a0b0c' },
    { op: 'addShape', concept: 'database', label: 'Painted tile', layer: 'Painted', style: SHAPE_LOOK },
    { op: 'addShape', kind: 'text', label: 'Painted words', layer: 'Painted', position: { x: 0, z: 300 }, style: { ...SHAPE_LOOK, bold: !SHAPE_LOOK.bold, italic: !SHAPE_LOOK.italic } },
    { op: 'addShape', label: 'Far end', layer: 'Painted', position: { x: 600, z: 0 } },
    { op: 'connect', from: 'Painted tile', to: 'Far end', label: 'carries', style: CONNECTOR_LOOK, waypoints: [{ x: 200, z: 120 }, { x: 400, z: 120 }], labelAlong: 0.3 },
    { op: 'addLoop', home: 'Painted tile', end: 'Far end', color: '#0d0e0f' },
    { op: 'addShape', label: 'Flowing', layer: 'Painted', position: { x: 0, z: 600 }, flow: { role: 'source', rate: 2, delay: 0.5, routing: 'all' } },
    { op: 'saveView', name: 'Plan', position: [0, 900, 0], target: [0, 0, 0], projection: 'orthographic', zoom: 1.4 },
  ])
  const lines = describeDocument(doc).split('\n').map((line) => line.trim())
  const line = (starts: string): string => lines.find((candidate) => candidate.startsWith(starts)) ?? ''
  return { shapes: lines.filter((candidate) => /"Painted (?:tile|words)" \[/.test(candidate)).join(', '), connector: line('->'), layer: line('Layer "Painted"'), loop: line('loop '), flow: line('n4 "Flowing"'), view: line('v1 camera') }
}

/** The pairs of a list whose word a line says: alone, after "not", or before its value. */
function saidBy(line: string, words: ReadonlyArray<readonly [string, string]>): Pair[] {
  const parts = line.split(/, |\(|\)/)
  return words.filter(([, word]) => parts.some((part) => part === word || part === `not ${word}` || part.startsWith(`${word} `))).map(([field, word]) => [field, word])
}

/** The sentence of a page for the one look that a line of a shape and of a connector says by its value alone. */
const DASH_SAID = 'A line that says `dashed` or `dotted`, of a shape or of a connector, has that word as the `dash` of its `style`.'

/** The sentence of a page for the line of a connector whose file says how it moves. */
const MOVEMENT_SAID = 'A line of a connector that says `movement march` has dashes that travel while the drawing is open in the app; the word is the `animate` of its `style` in the file, and a solid line or a word in quotation marks stands still.'

/** The part of a page under a heading, up to the next heading of its rank. */
function partOf(file: string, heading: string): string {
  return read(file).split(/^(?=## )/m).find((candidate) => candidate.startsWith(`${heading}\n`)) ?? ''
}

/** The rows of the tables in a part of a page, each as its cells: those of the looks have three, those of the settings two. */
function rowsOf(file: string, heading: string, cells: number): string[][] {
  return partOf(file, heading)
    .split('\n')
    .filter((line) => line.startsWith('| ') && line.includes('`'))
    .map((line) => line.split('|').slice(1, -1).map((cell) => cell.trim()))
    .filter((row) => row.length === cells)
}

/** The rows of the table of the looks: each word with the field in brackets after it, or with its own name, by where they are sent. */
function table(file: string, heading: string): Array<{ sent: string; pairs: Pair[] }> {
  return rowsOf(file, heading, 3).map((cells) => ({ sent: cells[2], pairs: [...cells[1].matchAll(/`([^`]+)`(?: \(`([^`]+)`\))?/g)].map((found): Pair => [found[2] ?? found[1], found[1]]) }))
}

/** The rows of the table of the settings: the words as the line "Settings:" says them, and what the page sends for them. */
function settingRows(file: string, heading: string): Array<{ says: string; sent: string }> {
  return rowsOf(file, heading, 2).map(([says, sent]) => ({ says: says.replace(/^`|`$/g, ''), sent }))
}

/** What the line "Settings:" says, one setting each, of a new drawing after each of these was sent to `setSettings`. */
function settingsAfter(sent: string[]): string[] {
  const { doc } = applyOps(createDocument('Set'), sent.map((fields) => ({ op: 'setSettings', ...JSON.parse(`{${fields}}`) })))
  return describeDocument(doc).split('\n')[2].replace('Settings: ', '').split(', ')
}

const rowSent = (file: string, heading: string, sent: string) => table(file, heading).find((row) => row.sent.startsWith(sent))

const named = (file: string, heading: string, sent: string): Pair[] => rowSent(file, heading, sent)?.pairs ?? []

/** The pairs that a row of a page does not name. */
const missing = (pairs: Pair[], row: Pair[]): Pair[] => pairs.filter(([field, word]) => !row.some(([f, w]) => f === field && w === word))

describe('the field of each look that the outline says', () => {
  const lines = drawn()
  const ofShape = saidBy(lines.shapes, SHAPE_STYLE_WORDS)
  const ofConnector = saidBy(lines.connector, CONNECTOR_WORDS_TAKEN)

  it('an outline says twelve looks of a shape and seven of a connector in the words of the lists of what changed', () => {
    const fields = (words: ReadonlyArray<readonly [string, string]>): string[] => words.map(([field]) => field)
    expect(fields(SHAPE_STYLE_WORDS).filter((field) => !(field in SHAPE_LOOK))).toEqual([])
    expect(fields(CONNECTOR_WORDS_TAKEN).filter((field) => !(field in CONNECTOR_LOOK))).toEqual([])
    expect([ofShape.length, ofConnector.length]).toEqual([12, 7])
    // Every other look of the two lists is said in other words, and its line says those.
    const notSaid = (words: ReadonlyArray<readonly [string, string]>, said: Pair[]): string[] => fields(words).filter((field) => !said.some(([saidField]) => saidField === field))
    const notInLine = (line: string, worded: Record<string, string>): string[] => Object.values(worded).filter((says) => !line.includes(says.split(': ')[1]))
    expect(notSaid(SHAPE_STYLE_WORDS, ofShape)).toEqual(Object.keys(WORDED_OTHERWISE.shape))
    expect(notSaid(CONNECTOR_WORDS_TAKEN, ofConnector)).toEqual(Object.keys(WORDED_OTHERWISE.connector))
    expect(notInLine(lines.shapes, WORDED_OTHERWISE.shape)).toEqual([])
    expect(notInLine(lines.connector, WORDED_OTHERWISE.connector)).toEqual([])
  })

  it('connect, updateConnector and the set of updateWhere refuse each look that the outline says and no operation takes yet', () => {
    const { doc } = applyOps(createDocument('Not taken'), [{ op: 'addShape', label: 'Near end' }, { op: 'addShape', label: 'Far end', position: { x: 600, z: 0 } }, { op: 'connect', from: 'Near end', to: 'Far end' }])
    expect(SAID_AND_NOT_TAKEN.filter((field) => !CONNECTOR_STYLE_WORDS.some(([listed]) => listed === field))).toEqual([])
    for (const field of SAID_AND_NOT_TAKEN) {
      const style = { [field]: 'march' }
      const sent = [
        { op: 'connect', from: 'Far end', to: 'Near end', style },
        { op: 'updateConnector', connector: 'e1', style },
        { op: 'updateWhere', connectors: { dash: 'solid' }, set: { style } },
      ]
      for (const op of sent) expect(() => applyOps(doc, [op])).toThrow(`style.${field}"`)
    }
  })

  it.each(PAGES)('%s names the field of each of them, in the order of the lists', (file, heading) => {
    expect(named(file, heading, SENT.shape)).toEqual(ofShape)
    expect(named(file, heading, SENT.connector)).toEqual(ofConnector)
  })

  it.each(PAGES)('%s misses a look that joins a list', (file, heading) => {
    const joined: Pair = ['gloss', 'gloss width']
    expect(missing([...ofShape, joined], named(file, heading, SENT.shape))).toEqual([joined])
    expect(missing([...ofConnector, joined], named(file, heading, SENT.connector))).toEqual([joined])
  })

  it.each(PAGES)('%s names the bend points and the place of the label of a connector, the colour of a layer and of a loop, the data flow of a shape and the camera of a saved view, by words that their lines say', (file, heading) => {
    const rows: Array<[sent: string, line: string, fields: string[]]> = [
      [SENT.connectorItself, lines.connector, ['waypoints', 'labelAlong']],
      [SENT.layer, lines.layer, ['color']],
      [SENT.loop, lines.loop, ['color']],
      [SENT.flow, lines.flow, ['role', 'rate', 'delay', 'routing']],
      [SENT.view, lines.view, ['position', 'target', 'projection', 'zoom']],
    ]
    for (const [sent, line, fields] of rows) {
      const pairs = named(file, heading, sent)
      expect(pairs.map(([field]) => field)).toEqual(fields)
      expect(pairs.filter(([, word]) => !line.includes(word))).toEqual([])
    }
  })

  it.each(PAGES)('%s lists the settings of the line "Settings:" in a table of their own, each with what setSettings is sent to bring its words', (file, heading) => {
    const rows = settingRows(file, heading)
    const usual = settingsAfter([])
    const words: Array<readonly [string, string]> = SETTING_WORDS
    // The rows are the four settings that every line says, then every setting of the list, in the order of the line.
    const missed = (list: typeof words) => list.filter(([, word], at) => !`${rows[usual.length + at]?.says} `.startsWith(`${word} `))
    const joined = ['gloss', 'gloss on'] as const
    expect(rows).toHaveLength(usual.length + words.length)
    expect(missed(words)).toEqual([])
    expect(missed([...words, joined])).toEqual([joined])
    // What every row sends is in code. Sent alone to a new drawing it brings the words of its row, and no other word of the line moves:
    // but a look, which lays its own canvas colour with it.
    const taken = rows.filter((row) => row.sent.startsWith('`'))
    const fields = (row: { sent: string }): string => row.sent.replace(/^`|`$/g, '')
    const laysCanvas = (row: { sent: string }): boolean => fields(row).startsWith('"palette"')
    const moved = (row: { sent: string }): string[] => settingsAfter([fields(row)]).filter((said) => !usual.includes(said) && !(laysCanvas(row) && said.startsWith('background ')))
    expect(taken).toEqual(rows)
    expect(taken.filter(laysCanvas)).toHaveLength(1)
    for (const row of taken) expect([row.says, moved(row)]).toEqual([row.says, [row.says]])
    // All of them sent, the look before the canvas colour of the table, bring the whole line as the rows say it, in their order.
    expect(settingsAfter([...taken.filter(laysCanvas), ...taken.filter((row) => !laysCanvas(row))].map(fields))).toEqual(taken.map((row) => row.says))
  })

  it('the description of the tool that reads a diagram names the field of each word that is not its own field', () => {
    const description = read('mcp/server.ts').split("'get_diagram',")[1].split('inputSchema')[0]
    const other = [...ofShape, ...ofConnector].filter(([field, word]) => field !== word)
    expect(other).toHaveLength(10)
    expect(other.filter(([field, word]) => !description.includes(`${word} is ${field}`))).toEqual([])
    const own = [...new Set([...ofShape, ...ofConnector].filter(([field, word]) => field === word).map(([, word]) => word))]
    expect(description).toContain(`(${own.join(', ')})`)
    expect(description).toContain(DASH_SAID.replaceAll('`', ''))
  })

  it.each(PAGES)('%s says which field a line of a shape or of a connector that says dashed or dotted has', (file, heading) => {
    expect(partOf(file, heading)).toContain(DASH_SAID)
  })

  it.each(PAGES)('%s says what a line of a connector that says movement means', (file, heading) => {
    expect(partOf(file, heading)).toContain(MOVEMENT_SAID)
  })
})
