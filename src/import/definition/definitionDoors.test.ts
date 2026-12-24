// @vitest-environment jsdom
import { beforeEach, describe, expect, it, vi } from 'vitest'
import { heldHint } from '../../drop/held'
import { tell, TELL_BYTES } from '../../drop/tell'
import type { Lists, Told } from '../../drop/tell'
import { createDocument } from '../../model/defaults'
import { barGoes, waits } from '../../persistence/converting'
import { showPicked } from '../../persistence/files'
import { planDrop, withFileShapes } from '../../scene/overlay/dropFiles'
import { takeChosenFiles } from '../../scene/overlay/FileDrop'
import { useDoc } from '../../store/docStore'
import { useUI } from '../../store/uiStore'
import { endsAsListed, endsSaid, opensAPath, readByRow, roadOf } from '../door'
import type { ImportFormat } from '../format'
import { FORMATS } from '../formats'
import { NEVER_READ } from '../neverRead'
import { definition } from './format'
import { sample } from './testing/sample'

/*
 * A definition file at the doors: what the one teller says of it, what a drop and File, Open diagram do with it,
 * and where a door that is handed a path sends it. The lists are the app's with the row among them, also before
 * its line is laid; `WITHOUT` is the app without the row, which is what a person had before.
 */

const OTHERS: readonly ImportFormat[] = FORMATS.filter((row: ImportFormat) => row.word !== definition.word)
const WITHOUT: Lists = { formats: OTHERS, neverRead: NEVER_READ }
const AMONG: Lists = { formats: [...OTHERS, definition], neverRead: NEVER_READ }

const sign = (code: number): string => String.fromCodePoint(code)
const BREAK = sign(10)
const bytesOf = (text: string): Uint8Array => new TextEncoder().encode(text)
const SAVED = new TextDecoder().decode(sample.bytes)
/** The saved file with a comment and blank lines above its first line: its head says nothing, its name does. */
const COMMENTED = `# The night shift${BREAK}${BREAK}${SAVED}`
const OWN_NAME = 'bakery.definition.yaml'
/** Names that say nothing of a definition file. */
const PLAIN_NAMES = ['plan.yaml', 'plan.txt', 'plan', '']

const told = (text: string, name: string, lists: Lists = AMONG): string => {
  const bytes = bytesOf(text)
  return tell(bytes.subarray(0, TELL_BYTES), bytes.length, name, lists)
}
const road = (text: string, name: string, lists: Lists = AMONG) => {
  const bytes = bytesOf(text)
  return roadOf(bytes.subarray(0, TELL_BYTES), bytes.length, name, lists)
}

/** Twenty first lines of YAML files that are no definition file, each with a line under it. */
const NOT_THE_LINE = [
  'definition: 10',
  'definition: 1.0',
  'definition: 1 ',
  'definition:1',
  'definition:  1',
  'definition : 1',
  'Definition: 1',
  'DEFINITION: 1',
  'definitions: 1',
  'definition: "1"',
  "definition: '1'",
  '"definition": 1',
  '# definition: 1',
  '- definition: 1',
  'definition: 1x',
  'definition: 1 # the form',
  'a-definition: 1',
  'definition:',
  'kind: definition',
  'factory: night-bakery',
]

describe('the one teller, with the row of a definition file among the formats', () => {
  it.each([OWN_NAME, ...PLAIN_NAMES, 'BAKERY.DEFINITION.YAML', 'bakery.mmd'])('tells a saved file by its first line, under the name "%s"', (name) => {
    expect(told(SAVED, name)).toBe('definition')
  })

  it('tells a file that was saved on Windows, one with blank lines above its first line, and one that is its first line alone', () => {
    expect(told(SAVED.replaceAll(BREAK, `${sign(13)}${BREAK}`), 'plan.yaml')).toBe('definition')
    expect(told(`${BREAK}${BREAK}${SAVED}`, 'plan.yaml')).toBe('definition')
    expect(told('definition: 1', 'plan.yaml')).toBe('definition')
  })

  it('tells a saved file with a comment above its first line by its name alone', () => {
    expect(told(COMMENTED, OWN_NAME)).toBe('definition')
    expect(told(COMMENTED, 'Bakery.Definition.Yaml')).toBe('definition')
    for (const name of PLAIN_NAMES) expect(told(COMMENTED, name), name).toBe(told(COMMENTED, name, WITHOUT))
  })

  it('holds twenty first lines of its own that are no first line of a definition file', () => {
    expect(new Set(NOT_THE_LINE).size).toBe(20)
  })

  it.each(NOT_THE_LINE)('tells a YAML file that begins "%s" to the letter as before, by every door', (first) => {
    const text = `${first}${BREAK}factory: night-bakery${BREAK}`
    for (const name of PLAIN_NAMES) {
      expect(told(text, name), name).toBe(told(text, name, WITHOUT))
      expect(road(text, name), name).toEqual(road(text, name, WITHOUT))
    }
    expect(definition.head(text)).toBe(false)
  })

  it('tells the line as the second line as before', () => {
    const text = `factory: night-bakery${BREAK}${SAVED}`
    for (const name of PLAIN_NAMES) expect(told(text, name), name).toBe(told(text, name, WITHOUT))
  })

  it.each([
    ['a diagram of the app', JSON.stringify(createDocument('definition: 1'))],
    ['a draw.io file', '<mxfile><diagram name="definition: 1"></diagram></mxfile>'],
    ['a picture in SVG', '<svg xmlns="http://www.w3.org/2000/svg"><title>definition: 1</title></svg>'],
    ['a Mermaid file', `flowchart LR${BREAK}  A[definition: 1] --> B${BREAK}`],
  ])('%s that quotes the line and is named as a definition file stays what it is', (_what, text) => {
    expect(told(text, OWN_NAME)).toBe(told(text, OWN_NAME, WITHOUT))
    expect(told(text, OWN_NAME)).not.toBe('definition')
  })

  it('tells no bytes that are no text by the ending, and no empty file', () => {
    const zeros = new Uint8Array(64)
    expect(tell(zeros, zeros.length, OWN_NAME, AMONG)).toBe(tell(zeros, zeros.length, OWN_NAME, WITHOUT))
    expect(tell(new Uint8Array(0), 0, OWN_NAME, AMONG)).toBe('empty')
  })
})

describe('a YAML file that is held over the drawing', () => {
  const YAML = ['application/yaml', 'application/x-yaml', 'text/yaml', 'text/x-yaml']

  it('is said in the standing sentence of a diagram or any other file, by the types of YAML alone', () => {
    for (const type of YAML) expect(heldHint([type], false, AMONG.formats), type).toBe('Drop to open this diagram, or to add any other file as a file')
    expect(YAML.map((type) => heldHint([type], false, OTHERS))).toEqual(YAML.map(() => 'Drop to add this file as a shape that holds it'))
  })

  it.each(['', 'text/plain', 'text/markdown', 'application/json', 'application/xml', 'image/png', 'model/stl', 'application/octet-stream', 'application/yaml2', 'TEXT/YAML'])(
    'moves the hint of no other type: "%s"',
    (type) => {
      expect(definition.heldAs(type)).toBe(false)
      expect(heldHint([type], false, AMONG.formats)).toBe(heldHint([type], false, OTHERS))
    },
  )
})

const said = () => useUI.getState().toasts.map((toast) => toast.message)
const kept = () => Object.values(useDoc.getState().doc.files ?? {}).map((entry) => entry.name)
const onStage = () => {
  const { doc } = useDoc.getState()
  return { name: doc.name, labels: Object.values(doc.nodes).map((one) => one.label), connectors: Object.keys(doc.edges).length }
}
const carried = (name: string, text: string): File => new File([text], name, { type: '' })
const OPENED = (name: string): string => `Opened “${name}” as a new diagram, in Superglass's own colours. The factory definition file stays as it is.`
const BAKERY = { name: 'Night bakery', labels: ['Night bakery', 'Orders', 'Tasting gate', 'Sourdough', 'Intake direct request'], connectors: 3 }
/** The saved file with a tab at the head of its third line. */
const TABBED = SAVED.split(BREAK).map((line, at) => (at === 2 ? `${sign(9)}${line}` : line)).join(BREAK)
const TAB_SAID = 'has a tab where a line begins (line 3)'
/** A YAML file of anybody that begins as a definition file does: one that the reader refuses, and one that it takes. */
const STRANGE_REFUSED = `definition: 1${BREAK}steps:${BREAK}  - run: bake${BREAK}    with: &oven { heat: 220 }${BREAK}`
const STRANGE_TAKEN = `definition: 1${BREAK}steps:${BREAK}  - run: bake${BREAK}owner: night-shift${BREAK}`

let before: string

function fresh(): void {
  const doc = createDocument('Test')
  before = doc.id
  useDoc.setState({ doc })
  useUI.setState({ appMode: 'basic', activeLayerId: doc.layers[0].id, selection: { nodeIds: [], edgeIds: [] }, toasts: [], tool: 'select' })
}

beforeEach(() => {
  barGoes()
  vi.spyOn(waits, 'frame').mockImplementation(async () => undefined)
  vi.spyOn(waits, 'rest').mockImplementation(() => new Promise(() => undefined))
  fresh()
})

/** What a drop leaves: whether a new diagram opened, the files that were kept, and what was said. */
async function dropped(files: File[], lists: Lists) {
  fresh()
  await takeChosenFiles(files, lists)
  return { opened: useDoc.getState().doc.id !== before, kept: kept(), said: said() }
}

describe('a definition file that is let go on the drawing', () => {
  it.each([OWN_NAME, 'plan.yaml', 'plan'])('opens as a new diagram where it came alone, under the name "%s", and says so', async (name) => {
    expect(await dropped([carried(name, SAVED)], AMONG)).toEqual({ opened: true, kept: [], said: [OPENED(name)] })
    expect(onStage()).toEqual(BAKERY)
  })

  it('opens with a comment above its first line under its own name', async () => {
    expect(await dropped([carried(OWN_NAME, COMMENTED)], AMONG)).toEqual({ opened: true, kept: [], said: [OPENED(OWN_NAME)] })
  })

  it('became a file shape before the row, and is still kept as the file it is among other files, each of which is taken as before', async () => {
    const alone = await dropped([carried(OWN_NAME, SAVED)], WITHOUT)
    expect(alone).toMatchObject({ opened: false, kept: [OWN_NAME] })
    const files = () => [carried(OWN_NAME, SAVED), carried('list.txt', 'One'), carried('second.definition.yaml', COMMENTED), carried('log.txt', 'Two')]
    const today = await dropped(files(), WITHOUT)
    expect(today).toMatchObject({ opened: false, kept: [OWN_NAME, 'list.txt', 'second.definition.yaml', 'log.txt'] })
    expect(await dropped(files(), AMONG)).toEqual(today)
  })

  it('beside a picture is kept as a file while the picture is drawn, and alone with Alt held it is kept unread', () => {
    const file = { name: OWN_NAME, type: '', size: 10 }
    const picture = { name: 'loaf.png', type: 'image/png', size: 10 }
    const files = [file, picture]
    const toldAs = new Map<(typeof files)[number], Told>([[file, 'definition' as Told], [picture, 'picture']])
    const both = planDrop(files, { told: toldAs, lists: AMONG, beside: files })
    expect(both.document).toBeNull()
    expect(withFileShapes(both, files).pictures.map(({ file: one, as }) => `${one.name} as ${as}`)).toEqual([`${OWN_NAME} as file`, 'loaf.png as image'])
    expect(planDrop([file], { told: toldAs, lists: AMONG, beside: [file] }).document).toBe(file)
    const held = planDrop([file], { flat: true, told: toldAs, lists: AMONG, beside: [file] })
    expect(held.document).toBeNull()
    expect(withFileShapes(held, [file]).pictures.map(({ file: one, as }) => `${one.name} as ${as}`)).toEqual([`${OWN_NAME} as file`])
  })

  it('is kept as the file it is, with the name of its fault, where the reader refuses it: a tab, and the YAML of anybody', async () => {
    const tabbed = await dropped([carried(OWN_NAME, TABBED)], AMONG)
    expect(tabbed).toMatchObject({ opened: false, kept: [OWN_NAME] })
    expect(tabbed.said.join(' ')).toContain(`It ${TAB_SAID}, so it was kept as a file: indent each level with two blanks.`)
    const strange = await dropped([carried('plan.yaml', STRANGE_REFUSED)], AMONG)
    expect(strange).toMatchObject({ opened: false, kept: ['plan.yaml'] })
    expect(strange.said.join(' ')).toContain('It holds an anchor of YAML, which a factory definition file never holds (line 4), so it was kept as a file.')
  })
})

describe('a definition file that is chosen in File, Open diagram', () => {
  const pick = (name: string, text: string): Promise<boolean> => showPicked({ file: carried(name, text), handle: null }, AMONG)

  it.each([OWN_NAME, 'plan.yaml'])('opens as a new diagram under the name "%s", and says so', async (name) => {
    expect(await pick(name, SAVED)).toBe(true)
    expect(onStage()).toEqual(BAKERY)
    expect(said()).toEqual([OPENED(name)])
  })

  it('opens nothing of a file with a tab at the head of its third line: one sentence names the tab and line 3, and the drawing stays', async () => {
    expect(await pick(OWN_NAME, TABBED)).toBe(false)
    expect(said()).toEqual([`“${OWN_NAME}” ${TAB_SAID}, so nothing was opened: indent each level with two blanks.`])
    expect(useDoc.getState().doc.id).toBe(before)
    expect(onStage()).toEqual({ name: 'Test', labels: [], connectors: 0 })
  })

  it('says why the YAML of anybody that begins so is not opened where the reader refuses it, and opens it as a card alone with its counts where the reader takes it', async () => {
    expect(await pick('plan.yaml', STRANGE_REFUSED)).toBe(false)
    expect(said()).toEqual(['“plan.yaml” holds an anchor of YAML, which a factory definition file never holds (line 4), so nothing was opened.'])
    expect(useDoc.getState().doc.id).toBe(before)
    fresh()
    expect(await pick('plan.yaml', STRANGE_TAKEN)).toBe(true)
    expect(onStage()).toEqual({ name: 'plan', labels: ['Definition'], connectors: 0 })
    expect(said()).toEqual([
      'Opened “plan.yaml” as a new diagram, in Superglass\'s own colours. Left out: 1 map name, not the map in use; 2 unknown keys at the top of the file. The factory definition file stays as it is.',
    ])
  })
})

describe('a definition file at a door that is handed a path', () => {
  it.each([OWN_NAME, ...PLAIN_NAMES])('goes to the reader of the row by its first line, under the name "%s"', (name) => {
    expect(road(SAVED, name)).toEqual({ to: 'reader', format: expect.objectContaining({ word: 'definition' }) })
  })

  it('goes to the reader by its own name where a comment stands above its first line, and nowhere under a name that says nothing', () => {
    expect(road(COMMENTED, OWN_NAME)).toEqual({ to: 'reader', format: expect.objectContaining({ word: 'definition' }) })
    for (const name of PLAIN_NAMES) expect(road(COMMENTED, name), name).toEqual(road(COMMENTED, name, WITHOUT))
  })

  it('opens a path by its whole ending alone: the tool takes no path that ends as any YAML file does', () => {
    expect(opensAPath(definition)).toBe(true)
    expect(endsAsListed('/srv/plans/bakery.definition.yaml', AMONG)).toBe(true)
    expect(endsAsListed('/srv/plans/bakery.definition.yaml', WITHOUT)).toBe(false)
    for (const path of ['/srv/plans/plan.yaml', '/srv/plans/plan.yml', '/srv/plans/definition.yaml', '/srv/plans/plan.definition', '/srv/plans/plan.definition.yaml.txt']) expect(endsAsListed(path, AMONG), path).toBe(false)
    expect(endsSaid(AMONG).replace(', .definition.yaml', '')).toBe(endsSaid(WITHOUT))
  })

  it('answers the counts of the drawing in lines and keys that hold no word of the file', async () => {
    const read = await readByRow(definition, definition.load, sample.bytes, OWN_NAME, OWN_NAME)
    if ('refused' in read) throw new Error(read.refused)
    expect(read.lines).toEqual([`Read “${OWN_NAME}”: 1 definition, ${sample.shapes} shapes, ${sample.connectors} connectors.`])
    expect(read.notChanged).toBe(`“${OWN_NAME}” was not changed.`)
    expect(read.json).toEqual({ format: 'definition', parts: [{ number: 1, shapes: sample.shapes, connectors: sample.connectors }], partsNotRead: 0, leftOut: [] })
    expect(JSON.stringify([read.lines, read.json]).toLowerCase()).not.toContain(sample.word.toLowerCase())
  })
})
