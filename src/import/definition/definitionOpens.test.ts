import { readFileSync } from 'node:fs'
import { beforeEach, describe, expect, it, vi } from 'vitest'
import { quoted } from '../../api/labelSaid'
import { applyOps } from '../../api/ops'
import { LEFT_OUT } from '../../definition/definitionDrawn'
import { READ_BOUNDS, TEXT_REFUSED, readDefinitionText } from '../../definition/definitionText'
import { loadMap } from '../../definition/map'
import { writeDefinition } from '../../definition/write'
import { inReadingOrder } from '../../factory/engine/readingOrder'
import type { ArchDocument } from '../../model/types'
import { parseDocument } from '../../model/validate'
import { readByRow } from '../door'
import { IMPORT_LIMITS } from '../limits'
import type { Imported, Refused } from '../result'
import { keptSays, leftOutSays, openedSays, refusedSays } from '../words'
import { DEFINITION_BOUNDS, FIRST_LINE } from './definitionBounds'
import { definition } from './format'
import { NOT_OPENED, importer } from './index'

/* A definition file through its reader: bytes and a name in; a drawing, or the name of its fault, out. */

vi.mock('../../api/ops', async (original) => {
  const actual = await original<typeof import('../../api/ops')>()
  return { ...actual, applyOps: vi.fn(actual.applyOps) }
})

type Opened = Extract<Imported, { doc: unknown }>
const kept = (name: string): string => readFileSync(new URL(`../../definition/kept/${name}.definition.yaml`, import.meta.url), 'utf8')
const HANDED = { say: quoted, inReadingOrder }
const sign = (code: number): string => String.fromCodePoint(code)
const BREAK = sign(10)
const lines = (...each: string[]): string => each.map((line) => `${line}${BREAK}`).join('')
const bytesOf = (text: string): Uint8Array => new TextEncoder().encode(text)
const OWN_NAME = 'ferry.definition.yaml'

async function opened(text: string, name = OWN_NAME): Promise<Opened> {
  const read = await importer.read(bytesOf(text), name)
  if ('refused' in read) throw new Error(JSON.stringify(read.refused))
  return read
}
async function refusal(text: string | Uint8Array, name = OWN_NAME): Promise<Refused | undefined> {
  const read = await importer.read(typeof text === 'string' ? bytesOf(text) : text, name)
  return 'refused' in read ? read.refused : undefined
}
async function writtenAgain(doc: ArchDocument): Promise<string> {
  const out = writeDefinition(doc, await loadMap(), HANDED)
  if ('refused' in out) throw new Error(out.refused)
  return out.text
}
const labels = (doc: ArchDocument): string[] => Object.values(doc.nodes).map((shape) => shape.label)
const sound = (doc: ArchDocument): number => parseDocument(JSON.parse(JSON.stringify(doc))).repairs

/** The five lines of the head of a file of the test's own, and a whole file: two stations, a gate, a form, the platform and the product. */
const HEAD = ['definition: 1', 'factory: harbour-ferry', 'name: "Harbour ferry"', 'map: bindings-2026-12', 'revision: 1']
const FERRY = lines(
  ...HEAD,
  'line:',
  '  - station: timetable',
  '    is: station-intake',
  '    forms: { intake-schedule: {} }',
  '    uses: [platform.slipway]',
  '  - { gate: mooring }',
  '  - { station: crossing, is: station-build, needs: { max-attempts: 2 } }',
  'gates: { mooring: { is: gate-merge } }',
  'platform:',
  '  slipway: { is: platform-isolated-runtime }',
  'product: { ticket-ledger: { is: relational-db } }',
)

beforeEach(() => {
  vi.mocked(applyOps).mockClear()
})

describe('a definition file that the app saved, handed to the reader as bytes under its name', () => {
  it('opens the kept first file as a drawing that is written again as the file to the byte, with nothing left out', async () => {
    const read = await opened(kept('first'), 'first.definition.yaml')
    expect(read).toMatchObject({ counts: { parts: 1, shapes: Object.keys(read.doc.nodes).length, connectors: Object.keys(read.doc.edges).length }, leftOut: [], laidOut: false })
    expect(read.doc.name).toBe('City bikes')
    expect(await writtenAgain(read.doc)).toBe(kept('first'))
    expect(sound(read.doc)).toBe(0)
  })

  it('names the layer of the line, on which the card stands, as the layer in hand, with a platform and a product under it and without', async () => {
    const alone = lines(...HEAD, 'line:', '  - station: timetable', '    is: station-intake')
    for (const read of [await opened(kept('first'), 'first.definition.yaml'), await opened(alone)]) {
      const line = read.doc.layers.find((layer) => layer.name === 'Line')
      expect(line).toBeDefined()
      expect(read.layerInHand).toBe(line?.id)
      expect(read.doc.nodes.card.layerId).toBe(read.layerInHand)
    }
  })

  it('is told by the line that the writer writes first', async () => {
    expect((await writtenAgain((await opened(FERRY)).doc)).split(BREAK)[0]).toBe(FIRST_LINE)
    expect(kept('first').split(BREAK)[0]).toBe(FIRST_LINE)
  })

  it('opens the second kept file with nothing left out: its standing checks on the lowest layer, the line in hand, and the drawing saved again is the file to the byte', async () => {
    const read = await opened(kept('second'), 'second.definition.yaml')
    expect(read.leftOut).toEqual([])
    expect(openedSays(definition, 'second.definition.yaml', read, importer)).toBe('Opened “second.definition.yaml” as a new diagram, in Superglass\'s own colours. The factory definition file stays as it is.')
    expect(await writtenAgain(read.doc)).toBe(kept('second'))
    expect(read.doc.layers.map((layer) => layer.name)).toEqual(['Standing checks', 'Product', 'Platform', 'Line'])
    expect(read.layerInHand).toBe(read.doc.layers.at(-1)?.id)
    expect(sound(read.doc)).toBe(0)
  })

  it('opens a file of its own make as a drawing that is written and opened again as the same file', async () => {
    const first = await opened(FERRY)
    expect(labels(first.doc)).toEqual(expect.arrayContaining(['Harbour ferry', 'Timetable', 'Mooring gate', 'Crossing', 'Slipway', 'Ticket ledger']))
    expect(first.leftOut).toEqual([])
    const saved = await writtenAgain(first.doc)
    expect(await writtenAgain((await opened(saved)).doc)).toBe(saved)
    expect(sound(first.doc)).toBe(0)
  })

  it('opens a file that was saved on Windows as the same drawing', async () => {
    const windows = await opened(FERRY.replaceAll(BREAK, `${sign(13)}${BREAK}`))
    expect(await writtenAgain(windows.doc)).toBe(await writtenAgain((await opened(FERRY)).doc))
  })
})

describe('the name of the drawing of a definition file', () => {
  const unnamed = lines(...kept('first').split(BREAK).filter((line) => line !== '' && !line.startsWith('name: ')))

  it('is the name that the file says, on one line and no longer than a name may be, while the card keeps it whole', async () => {
    const long = `City ${'b'.repeat(READ_BOUNDS.label - 5)}`
    const text = kept('first').replace('City bikes', long)
    const read = await opened(text)
    expect(read.doc.name).toBe(long.slice(0, IMPORT_LIMITS.name).trim())
    expect(labels(read.doc)).toContain(long)
    expect(await writtenAgain(read.doc)).toBe(text)
    expect(sound(read.doc)).toBe(0)
  })

  it.each([
    ['depot.definition.yaml', 'depot'],
    ['north.depot.definition.yaml', 'north.depot'],
    ['DEPOT.DEFINITION.YAML', 'DEPOT'],
    ['/srv/plans/depot.definition.yaml', 'depot'],
    ['depot.yaml', 'depot'],
    ['depot', 'depot'],
    [`de${sign(10)}pot.definition.yaml`, 'de pot'],
    [`${'d'.repeat(300)}.definition.yaml`, 'd'.repeat(IMPORT_LIMITS.name)],
    ['', 'Untitled diagram'],
    ['.definition.yaml', 'Untitled diagram'],
  ])('is the name of the file without its whole ending where the file says none: %j', async (name, named) => {
    const read = await opened(unnamed, name)
    expect(read.doc.name).toBe(named)
    expect(sound(read.doc)).toBe(0)
  })

  it('is written into the file when it is saved again: the one line that the file gains', async () => {
    const again = (await writtenAgain((await opened(unnamed, 'depot.definition.yaml')).doc)).split(BREAK)
    const before = unnamed.split(BREAK)
    expect(again.filter((line) => !before.includes(line))).toEqual(['name: "depot"'])
    expect(before.filter((line) => !again.includes(line))).toEqual([])
  })
})

/** A file for each key of the reader of the text: a head that says a definition, and the fault in a line behind it. */
const FAULTS: Readonly<Record<string, string>> = {
  tab: lines(...HEAD, 'line:', `${sign(9)}- { station: timetable }`),
  control: lines('definition: 1', `name: "Harbour${sign(7)}ferry"`),
  indent: lines(...HEAD, 'platform:', '   slipway: { is: platform-isolated-runtime }'),
  twice: lines(...HEAD, 'revision: 2'),
  anchor: lines(...HEAD, 'product: &pier { ticket-ledger: { is: relational-db } }'),
  alias: lines(...HEAD, 'product: *pier'),
  tag: lines(...HEAD, 'product: !!map { ticket-ledger: { is: relational-db } }'),
  mergeKey: lines(...HEAD, 'platform:', '  <<: { slipway: { is: platform-isolated-runtime } }'),
  severalLines: lines(...HEAD, 'about: |', '  Two crossings an hour.'),
  document: lines(...HEAD, '---', 'factory: second-ferry'),
  directive: lines('%YAML 1.2', ...HEAD),
  questionKey: lines(...HEAD, '? platform', ': 1'),
  commentBehind: lines('definition: 1 # the first form'),
  goesOn: lines('definition: 1', 'name: Harbour', '  ferry'),
  noValue: lines(...HEAD, 'platform:', 'product: { ticket-ledger: { is: relational-db } }'),
  bareKey: lines(...HEAD, 'ticket ledger: 1'),
  emptyKey: lines(...HEAD, '"": 1'),
  noKey: lines(...HEAD, 'crossings'),
  mixed: lines(...HEAD, 'line:', '  - { station: timetable }', '  crossing: 1'),
  value: lines('definition: 1', 'name: "Harbour'),
  levels: lines(...HEAD, 'line:', `  ${'- '.repeat(10_000)}x`),
  entries: lines(...HEAD, ...Array.from({ length: READ_BOUNDS.entries }, (_, at) => `berth${at}: 1`)),
  lines: lines(...HEAD, ...Array.from({ length: READ_BOUNDS.lines }, () => '#')),
  lineLetters: lines(...HEAD, `about: ${'x'.repeat(READ_BOUNDS.lineLetters + 1)}`),
  notADefinition: lines(...HEAD.slice(1)),
  otherForm: lines('definition: 2', ...HEAD.slice(1)),
  [NOT_OPENED.letters]: lines(...HEAD, ...Array.from({ length: 2_001 }, () => `#${'x'.repeat(998)}`)),
}

/** The line of each fault of the table that stands in a line. */
const LINES: Readonly<Record<string, number>> = {
  tab: 7, control: 2, indent: 7, twice: 6, anchor: 6, alias: 6, tag: 6, mergeKey: 7, severalLines: 6, document: 6, directive: 1, questionKey: 6,
  commentBehind: 1, goesOn: 3, noValue: 6, bareKey: 6, emptyKey: 6, noKey: 6, mixed: 8, value: 2, levels: 7, entries: 10_001, lines: 50_001, lineLetters: 6,
}

describe('a definition file that is not opened', () => {
  it.each(Object.entries(FAULTS))('is refused by the key %s alone, which has a sentence of its own, with the number of its line where the fault stands in one', async (key, text) => {
    const line = LINES[key]
    const refused = await refusal(text)
    expect(refused).toEqual(line === undefined ? { kind: 'own', key } : { kind: 'own', key, line })
    const said = refusedSays(definition, { name: OWN_NAME, bytes: text.length }, refused as Refused, 'opened', importer)
    if (line !== undefined) expect(said).toContain(` (line ${line.toLocaleString('en-US')}), so nothing was opened`)
    expect(said).not.toBe(refusedSays(definition, { name: OWN_NAME, bytes: text.length }, { kind: 'notThis' }, 'opened', importer))
    expect(said).toMatch(/^“ferry\.definition\.yaml” (has|holds|does not begin|is a definition) .*, so nothing was opened(: [a-z ]+)?\.$/)
    expect(applyOps).not.toHaveBeenCalled()
  })

  it('has a sentence for every key that its readers refuse by, each another, and for no other key', () => {
    const keys = [...Object.values(TEXT_REFUSED), 'notADefinition', 'otherForm', ...Object.values(NOT_OPENED)]
    expect(Object.keys(importer.refusals ?? {}).sort()).toEqual([...keys].sort())
    expect(Object.keys(FAULTS).sort()).toEqual(keys.filter((key) => key !== NOT_OPENED.notDrawn).sort())
    expect(Object.keys(LINES).sort()).toEqual(Object.values(TEXT_REFUSED).sort())
    const whys = Object.values(importer.refusals ?? {}).map(({ why }) => why)
    expect(new Set(whys).size).toBe(whys.length)
  })

  it('names the tab, and says in the same words that a dropped file was kept', () => {
    expect(refusedSays(definition, { name: OWN_NAME, bytes: 9 }, { kind: 'own', key: 'tab' }, 'opened', importer)).toBe(
      '“ferry.definition.yaml” has a tab where a line begins, so nothing was opened: indent each level with two blanks.',
    )
    expect(keptSays(definition, 9, { kind: 'own', key: 'tab' }, importer)).toBe('It has a tab where a line begins, so it was kept as a file: indent each level with two blanks.')
  })

  it('says the letters, not megabytes, of a file that fits the bytes of its row and holds more letters than are read', async () => {
    const text = FAULTS[NOT_OPENED.letters]
    expect(text.length).toBeGreaterThan(READ_BOUNDS.letters)
    expect(bytesOf(text).length).toBeLessThan(DEFINITION_BOUNDS.fileBytes)
    expect(refusedSays(definition, { name: OWN_NAME, bytes: text.length }, { kind: 'own', key: NOT_OPENED.letters }, 'opened', importer)).toBe(
      '“ferry.definition.yaml” holds more than 2,000,000 letters, which is more than Superglass reads of a factory definition file, so nothing was opened.',
    )
  })

  it('fits every file that the writer writes into the bytes of its row: the most letters at three bytes each', () => {
    expect(DEFINITION_BOUNDS.fileBytes % IMPORT_LIMITS.megabyte).toBe(0)
    expect(DEFINITION_BOUNDS.fileBytes).toBeGreaterThanOrEqual(READ_BOUNDS.letters * 3)
    expect(DEFINITION_BOUNDS.fileBytes - IMPORT_LIMITS.megabyte).toBeLessThan(READ_BOUNDS.letters * 3)
    expect(definition.fileBytes).toBe(DEFINITION_BOUNDS.fileBytes)
  })

  it.each([
    ['a byte that no UTF-8 text holds', Uint8Array.of(...bytesOf('definition: 1'), 10, 0xff, 10)],
    ['half a letter at the end', Uint8Array.of(...bytesOf('definition: 1'), 10, 0xc3)],
    ['UTF-16 with its mark', Uint8Array.of(0xff, 0xfe, ...Array.from(bytesOf('definition: 1')).flatMap((byte) => [byte, 0]))],
  ])('refuses %s as no text', async (_what, bytes) => {
    expect(await refusal(bytes)).toEqual({ kind: 'notText' })
  })

  it('takes the byte order mark of UTF-8, and refuses a zero byte in the first kilobyte or behind it as a control', async () => {
    const marked = Uint8Array.of(0xef, 0xbb, 0xbf, ...bytesOf(FERRY))
    expect(await refusal(marked)).toBeUndefined()
    expect(await refusal(lines('definition: 1', `name: "a${sign(0)}b"`))).toEqual({ kind: 'own', key: TEXT_REFUSED.control, line: 2 })
    expect(await refusal(lines(...HEAD, `about: ${'x'.repeat(2_000)}`, `note: "a${sign(0)}b"`))).toEqual({ kind: 'own', key: TEXT_REFUSED.control, line: 7 })
  })

  it('refuses a megabyte of dashes by a key of the table, and a drawing of more shapes than open with both counts and the bound', async () => {
    expect(await refusal(lines(...HEAD, 'line:', `  ${'- '.repeat(524_288)}`))).toMatchObject({ kind: 'own', key: expect.stringMatching(/^(levels|lineLetters)$/) })
    const many = lines(...HEAD, 'platform:', ...Array.from({ length: READ_BOUNDS.shapes }, (_, at) => `  berth-${at}: { is: platform-isolated-runtime }`))
    expect(await refusal(many)).toEqual({ kind: 'tooMany', shapes: READ_BOUNDS.shapes + 1, connectors: 0, most: READ_BOUNDS.shapes })
    expect(refusedSays(definition, { name: OWN_NAME, bytes: many.length }, (await refusal(many)) as Refused, 'opened', importer)).toBe(
      '“ferry.definition.yaml” holds 1,001 shapes, and 1,000 is the most that is opened, so nothing was opened.',
    )
    expect(applyOps).not.toHaveBeenCalled()
  })

  it('refuses the file whole by one fixed key where an operation is refused, and hands on no word of the operation', async () => {
    vi.mocked(applyOps).mockImplementationOnce(() => {
      throw new Error('ops[3] (addShape): "Harbour ferry" is no label')
    })
    const read = await importer.read(bytesOf(FERRY), OWN_NAME)
    expect(read).toEqual({ refused: { kind: 'own', key: NOT_OPENED.notDrawn } })
    expect(refusedSays(definition, { name: OWN_NAME, bytes: FERRY.length }, { kind: 'own', key: NOT_OPENED.notDrawn }, 'opened', importer)).toBe(
      '“ferry.definition.yaml” could not be drawn as a diagram, so nothing was opened.',
    )
  })
})

describe('what a definition file holds and its drawing does not', () => {
  const FOUR_DIGITS = '9,999'

  it('has words of its own for every kind, for one thing and for several, each another and none longer than the words of a shared kind', () => {
    expect(Object.keys(importer.leftOut ?? {}).sort()).toEqual(Object.values(LEFT_OUT).sort())
    const said = Object.values(LEFT_OUT).flatMap((kind) => [leftOutSays({ kind, count: 1 }, importer), leftOutSays({ kind, count: 9_999 }, importer)])
    expect(new Set(said).size).toBe(said.length)
    expect(said.filter((words) => words.length > 45)).toEqual([])
    expect(said.filter((_, at) => at % 2 === 1).filter((words) => !words.startsWith(`${FOUR_DIGITS} `))).toEqual([])
  })

  it('draws a slot of a kind that the map does not know as a plain slot, counts it and says so; the file saved again leaves it out', async () => {
    const read = await opened(lines(...HEAD, 'platform:', '  slipway: { is: platform-isolated-runtime }', '  lighthouse: { is: beacon-of-no-map }'))
    expect(read.leftOut).toEqual([{ kind: LEFT_OUT.unknownIs, count: 1 }])
    expect(labels(read.doc)).toContain('Lighthouse')
    expect(leftOutSays(read.leftOut[0], importer)).toBe('1 unknown kind, drawn as a plain slot')
    expect(await writtenAgain(read.doc)).not.toContain('lighthouse')
  })

  it('leaves out and counts a form that the map does not list for its station, and draws nothing in its place', async () => {
    const read = await opened(lines(...HEAD, 'line:', '  - station: timetable', '    is: station-intake', '    forms: { tide-table: {} }'))
    expect(read.leftOut).toEqual([{ kind: LEFT_OUT.formNotOfTheMap, count: 1 }])
    expect(labels(read.doc).sort()).toEqual(['Harbour ferry', 'Timetable'])
  })
})

describe('the words of a stranger in a definition file', () => {
  const MARK = 'Zeppelinka'
  /* A key that the reader takes into the name of a fact is written in small letters. */
  const LOW = MARK.toLowerCase()
  const marked = lines(
    'definition: 1',
    `factory: ${MARK}-works`,
    `name: "${MARK} works"`,
    'map: bindings-2026-12',
    'revision: 1',
    `${MARK}: 1`,
    'line:',
    `  - station: ${MARK}-desk`,
    '    is: station-intake',
    `    needs: { ${MARK}-wait: ${MARK} }`,
    `    forms: { ${MARK}-form: {} }`,
    `    ${MARK}: 1`,
    `  - { gate: ${MARK}-door }`,
    `gates: { ${MARK}-door: { is: gate-merge } }`,
    `platform: { ${MARK}-yard: { is: ${MARK}-kind, about: "${MARK}" } }`,
    'scopes:',
    `  ${MARK}: [${MARK}]`,
    `  environment: { ${LOW}-place: { binds: { platform.${MARK}-yard: { needs: { ${MARK}: ${MARK} } }, ${MARK}: { ${MARK}: 1 } }, ${MARK}: ${MARK} }, ${MARK}: {} }`,
    `  lane: { ${LOW}-lane: { change: ${MARK}, level: ${MARK} } }`,
    `constraints: { ${LOW}-need: ${MARK}, ${MARK}: ${MARK} }`,
    `prefer: [${MARK}, { ${MARK}: 1 }]`,
    'invariants:',
    `  - { id: ${MARK}-check, check: ${MARK}, with: { ${LOW}-key: ${MARK} }, every: ${MARK}, on-break: ${MARK}, about: "${MARK}" }`,
    `  - { id: ${MARK}, ${MARK}: ${MARK} }`,
  )

  it('stand in the name, the labels and the facts of the drawing alone: in no kind, count or sentence of the reader and the family, and in no line and no key of the answer of a door', async () => {
    const read = await opened(marked, 'works.definition.yaml')
    expect(JSON.stringify(read.doc)).toContain(MARK)
    expect(read.leftOut.length).toBeGreaterThan(3)
    const { doc: _doc, ...answer } = read
    const door = await readByRow(definition, definition.load, bytesOf(marked), 'works.definition.yaml', 'works.definition.yaml')
    if ('refused' in door) throw new Error(door.refused)
    const { doc: _made, ...said } = door
    const refused = await Promise.all([`${marked}${sign(9)}${MARK}: 1${BREAK}`, `${marked}${MARK}: &${MARK} 1${BREAK}`, marked.replace('definition: 1', `definition: ${MARK}`)].map((text) => refusal(text, 'works.definition.yaml')))
    const sentences = [
      openedSays(definition, 'works.definition.yaml', read, importer),
      ...refused.map((one) => refusedSays(definition, { name: 'works.definition.yaml', bytes: marked.length }, one as Refused, 'opened', importer)),
      ...refused.map((one) => keptSays(definition, marked.length, one as Refused, importer)),
    ]
    expect(refused.map((one) => one?.kind)).toEqual(['own', 'own', 'own'])
    expect(JSON.stringify([answer, said, refused, sentences]).toLowerCase()).not.toContain(MARK.toLowerCase())
  })

  it('holds the escape of a control, of a line break and of a mark that turns the direction of text as the model cleans every label, fact and name', async () => {
    const escaped = (code: number): string => `${sign(92)}u${code.toString(16).padStart(4, '0')}`
    const [bell, feed, turn] = [7, 10, 0x202e]
    const text = lines(
      'definition: 1',
      'factory: harbour-ferry',
      `name: "Har${escaped(bell)}bour${escaped(feed)}fer${escaped(turn)}ry"`,
      'map: bindings-2026-12',
      'revision: 1',
      `platform: { slipway: { is: platform-isolated-runtime, about: "tide${escaped(bell)}high${escaped(feed)}low${escaped(turn)}ebb" } }`,
    )
    const read = await opened(text)
    // The control is gone; the line break stays in a label and a fact and is a blank in the name; the mark stays, as in a label that a person types.
    expect(read.doc.name).toBe(`Harbour fer${sign(turn)}ry`)
    expect(labels(read.doc)).toContain(`Harbour${sign(feed)}fer${sign(turn)}ry`)
    expect(JSON.stringify(read.doc)).toContain(JSON.stringify(`tidehigh${sign(feed)}low${sign(turn)}ebb`))
    expect(JSON.stringify(read.doc)).not.toContain(JSON.stringify(sign(bell)).slice(1, -1))
    expect(sound(read.doc)).toBe(0)
  })

  it.each(['__proto__', 'constructor', 'toString', 'hasOwnProperty'])('opens a file that says %s as a key of the head, of a slot and of a need, as what a slot is and as its own name', async (word) => {
    const text = lines(...HEAD, `"${word}": 1`, 'platform:', `  "${word}": { is: "${word}", needs: { "${word}": 1 }, "${word}": 2 }`)
    const read = await opened(text, word)
    expect(read.leftOut.map(({ kind }) => kind).sort()).toEqual([LEFT_OUT.headKey, LEFT_OUT.slotKey, LEFT_OUT.unknownIs].sort())
    expect(read.doc.name).toBe('Harbour ferry')
    expect(sound(read.doc)).toBe(0)
    expect(Object.keys(Object.prototype)).toEqual([])
    expect(({} as Record<string, unknown>).is).toBeUndefined()
  })
})

describe('the work of opening the largest files, counted', () => {
  const looked = (text: string): number => {
    const read = readDefinitionText(text)
    return 'refused' in read ? Number.NaN : read.looked
  }

  it('looks at the letters of the longest file of very short lines, and of one mapping of the most keys, a fixed number of times', async () => {
    const short = lines(...HEAD, ...Array.from({ length: READ_BOUNDS.lines - HEAD.length }, () => '#'))
    const keys = lines(...HEAD, 'platform:', '  slipway:', '    is: platform-isolated-runtime', '    needs:', ...Array.from({ length: READ_BOUNDS.entries }, (_, at) => `      berth-${at}: 1`))
    expect([short.split(BREAK).length - 1, looked(short), short.length]).toEqual([READ_BOUNDS.lines, 50_171, 100_083])
    expect([looked(keys), keys.length]).toEqual([318_070, 199_049])
    expect(await refusal(short)).toBeUndefined()
    expect(await refusal(keys)).toBeUndefined()
  })

  it('draws the largest drawing that opens in one batch of operations', async () => {
    const most = lines(...HEAD, 'platform:', ...Array.from({ length: READ_BOUNDS.shapes - 1 }, (_, at) => `  berth-${at}: { is: platform-isolated-runtime }`))
    const read = await opened(most)
    expect(read.counts).toEqual({ parts: 1, shapes: READ_BOUNDS.shapes, connectors: 0 })
    expect(vi.mocked(applyOps).mock.calls.map(([, operations]) => operations.length)).toEqual([READ_BOUNDS.shapes + 2])
  })
})
