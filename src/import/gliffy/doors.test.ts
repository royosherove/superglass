// @vitest-environment jsdom
import { beforeEach, describe, expect, it, vi } from 'vitest'
import { NEVER_READ } from '../neverRead'
import { tell, TELL_BYTES, toldByNameAmong } from '../../drop/tell'
import type { Lists } from '../../drop/tell'
import { typeOfBytes } from '../../files/kinds'
import { readable, readableEntry } from '../../fromFile/readable'
import { createDocument } from '../../model/defaults'
import { barGoes, waits } from '../../persistence/converting'
import { showPicked } from '../../persistence/files'
import { takeChosenFiles } from '../../scene/overlay/FileDrop'
import { useDoc } from '../../store/docStore'
import { useUI } from '../../store/uiStore'
import type { ImportFormat } from '../format'
import { FORMATS } from '../formats'
import { gliffy } from './format'
import { MARK } from './mark'
import { box, bytesOf, file, line } from './testing/file'
import { sample } from './testing/sample'

/*
 * A Gliffy file at the doors: what the one teller says of it, and what the drop and File, Open diagram do with
 * it. The lists are the app's with Gliffy's row among them, also before its line is laid.
 */

const OTHERS: readonly ImportFormat[] = FORMATS.filter((row: ImportFormat) => row.word !== gliffy.word)
const WITHOUT: Lists = { formats: OTHERS, neverRead: NEVER_READ }
const AMONG: Lists = { formats: [...OTHERS, gliffy], neverRead: NEVER_READ }

/** A drawing of two boxes and the line between them, as a file writes it. */
const PLAN = file([box(1, 0, 0, 'Intake'), box(2, 300, 0, 'Review'), line(3, 1, 2)])
/** The same with its mark past the first bytes that the teller looks at. */
const LATE = JSON.stringify({ padding: 'p'.repeat(2 * TELL_BYTES), ...PLAN })
/** JSON that is no Gliffy file. */
const OTHER_JSON = '{"rows":[1,2,3]}'

const told = (text: string, name: string, lists: Lists = AMONG): string => {
  const bytes = bytesOf(text)
  return tell(bytes.subarray(0, TELL_BYTES), bytes.length, name, lists)
}

describe('the one teller, with Gliffy among the formats', () => {
  it.each(['plan.gliffy', 'PLAN.GLIFFY', 'attachment', '', 'plan.json', 'plan.txt', 'plan.xml', 'plan.drawio'])('tells a file by the mark in its head whatever its name: "%s"', (name) => {
    expect(told(JSON.stringify(PLAN), name)).toBe('gliffy')
    expect(told(JSON.stringify(PLAN, null, 2), name)).toBe('gliffy')
    expect(told(`{\r\n\t"version": "1.3",\r\n\t"contentType" \t:\r\n\t\t"${MARK}",\r\n\t"stage": {}}`, name)).toBe('gliffy')
  })

  it('tells a file whose mark lies past the head by its ending, and without the ending such a file is what it was', () => {
    expect(LATE.indexOf(MARK)).toBeGreaterThan(TELL_BYTES)
    expect(told(LATE, 'late.gliffy')).toBe('gliffy')
    for (const name of ['late', 'late.json', 'late.txt']) expect(told(LATE, name)).toBe(told(LATE, name, WITHOUT))
    expect(told(LATE, 'late.json')).not.toBe('gliffy')
  })

  it.each([
    ['an Excalidraw file', '{"type":"excalidraw","version":2,"elements":[]}', 'board.excalidraw'],
    ['a glTF', '{"asset":{"version":"2.0","generator":"x"},"scenes":[]}', 'part.gltf'],
    ['a glTF that is named as a Gliffy file', '{"asset":{"version":"2.0","generator":"x"},"scenes":[]}', 'part.gliffy'],
    ['a Superglass diagram', JSON.stringify(createDocument('Plan')), 'plan.json'],
    ['a Superglass diagram that is named as a Gliffy file', JSON.stringify(createDocument('Plan')), 'plan.gliffy'],
    ['JSON of another kind', OTHER_JSON, 'rows.json'],
    ['a draw.io file', '<mxfile><diagram name="Page-1"></diagram></mxfile>', 'plan.drawio'],
  ])('%s is what it was', (_what, text, name) => {
    expect(told(text, name)).toBe(told(text, name, WITHOUT))
    expect(told(text, name)).not.toBe('gliffy')
    expect(told(text, 'file')).toBe(told(text, 'file', WITHOUT))
  })

  it('tells a name alone by the ending of the format, and no general ending', () => {
    expect(toldByNameAmong('plan.gliffy', AMONG)).toBe('gliffy')
    for (const name of ['plan.json', 'plan', 'plan.gliffy.json', 'gliffy']) expect(toldByNameAmong(name, AMONG)).toBe(toldByNameAmong(name, WITHOUT))
  })
})

describe('a Gliffy file that is kept as a file', () => {
  it('can be handed to an agent: it is plain text', () => {
    expect(readable(typeOfBytes(sample.bytes), 'gliffy' as Parameters<typeof readable>[1], AMONG)).toBe('offer')
    expect(readableEntry({ name: 'plan.gliffy', type: typeOfBytes(sample.bytes), bytes: sample.bytes.length }, AMONG)).toBe('offer')
    expect(readableEntry({ name: 'attachment', type: typeOfBytes(sample.bytes), bytes: sample.bytes.length }, AMONG)).toBe('offer')
  })
})

const said = () => useUI.getState().toasts.map((toast) => toast.message)
const kept = () => Object.values(useDoc.getState().doc.files ?? {}).map((entry) => entry.name)
const onStage = () => {
  const { doc } = useDoc.getState()
  return { name: doc.name, labels: Object.values(doc.nodes).map((node) => node.label), connectors: Object.keys(doc.edges).length }
}
const carried = (name: string, text: string | Uint8Array<ArrayBuffer>): File => new File([text], name, { type: '' })
const opened = (name: string): string => `Opened “${name}” as a new diagram, in Superglass's own colours. The Gliffy file stays as it is.`

let before: string

beforeEach(() => {
  barGoes()
  vi.spyOn(waits, 'frame').mockImplementation(async () => undefined)
  vi.spyOn(waits, 'rest').mockImplementation(() => new Promise(() => undefined))
  const doc = createDocument('Test')
  before = doc.id
  useDoc.setState({ doc })
  useUI.setState({ appMode: 'basic', activeLayerId: doc.layers[0].id, selection: { nodeIds: [], edgeIds: [] }, toasts: [], tool: 'select' })
})

describe('a Gliffy file that is let go on the drawing', () => {
  it.each(['plan.gliffy', 'attachment', 'plan.json'])('opens as a new diagram under the name "%s", and says so', async (name) => {
    await takeChosenFiles([carried(name, JSON.stringify(PLAN))], AMONG)
    expect(useDoc.getState().doc.id).not.toBe(before)
    expect(onStage()).toEqual({ name: name.replace(/\.[a-z]+$/, ''), labels: ['Intake', 'Review'], connectors: 1 })
    expect(said()).toEqual([opened(name)])
  })

  it('is kept as a file with its sentence where a file with the ending is JSON of another kind, and what came with it is added', async () => {
    await takeChosenFiles([carried('rows.gliffy', OTHER_JSON), carried('notes.txt', 'Call back')], AMONG)
    expect(useDoc.getState().doc.id).toBe(before)
    expect(kept()).toEqual(['rows.gliffy', 'notes.txt'])
    expect(said()).toEqual(['2 files were added as shapes, kept inside this drawing. “rows.gliffy”: It is not a Gliffy diagram, so it was kept as a file.'])
  })

  it('is kept as a file with its sentence where it says its mark and holds no list of objects', async () => {
    await takeChosenFiles([carried('cut.gliffy', `{"contentType":"${MARK}","stage":{}}`)], AMONG)
    expect(kept()).toEqual(['cut.gliffy'])
    expect(said()).toEqual(['“cut.gliffy” was added as the file “Cut.gliffy”, kept inside this drawing. It is a Gliffy diagram, but the file is damaged or incomplete, so it was kept as a file.'])
  })
})

describe('a Gliffy file that is chosen in File, Open diagram', () => {
  const pick = (name: string, text: string | Uint8Array<ArrayBuffer>): Promise<boolean> => showPicked({ file: carried(name, text), handle: null }, AMONG)

  it.each(['plan.gliffy', 'plan.json'])('opens as a new diagram under the name "%s", and says so', async (name) => {
    expect(await pick(name, JSON.stringify(PLAN))).toBe(true)
    expect(onStage()).toEqual({ name: 'plan', labels: ['Intake', 'Review'], connectors: 1 })
    expect(said()).toEqual([opened(name)])
  })

  it('says what was left out, the larger count first', async () => {
    const drawn = file([box(1, 0, 0, 'Intake'), { ...box(2, 300, 0, 'Laptop'), uid: 'gliffy.shape.network.laptop' }, { ...box(3, 600, 0, 'Server'), uid: 'gliffy.shape.network.server' }, { id: 4, x: 0, y: 200, width: 80, height: 80, rotation: 0, graphic: { type: 'Image', Image: {} }, children: [] }])
    expect(await pick('plan.gliffy', JSON.stringify(drawn))).toBe(true)
    expect(said()).toEqual(["Opened “plan.gliffy” as a new diagram, in Superglass's own colours. Left out: 2 other shapes, now plain boxes; 1 picture, now a plain box. The Gliffy file stays as it is."])
  })

  it.each([
    ['JSON of another kind', OTHER_JSON, '“rows.gliffy” is not a Gliffy diagram, so nothing was opened.'],
    ['its mark and no list of objects', `{"contentType":"${MARK}","stage":{}}`, '“rows.gliffy” is a Gliffy diagram, but the file is damaged or incomplete, so nothing was opened.'],
    ['its mark and nothing drawn', JSON.stringify(file([])), '“rows.gliffy” has nothing drawn on it that Superglass can open, so nothing was opened.'],
    ['brackets too deep', `{"contentType":"${MARK}","stage":{"objects":${'['.repeat(65)}${']'.repeat(65)}}}`, '“rows.gliffy” holds more than 64 things inside one another, which is more than Superglass reads, so nothing was opened.'],
    ['JSON that is cut short', `{"contentType":"${MARK}","stage":{"objects":[`, '“rows.gliffy” is a Gliffy diagram, but the file is damaged or incomplete, so nothing was opened.'],
    ['bytes that are no UTF-8 text', new Uint8Array([0x7b, 0x22, 0xff, 0xfe, 0x22, 0x7d]), '“rows.gliffy” is not UTF-8 text, so nothing was opened: save it as UTF-8 and open that.'],
  ])('refuses a file with the ending that holds %s, in the sentence of the format, and the drawing stays', async (_what, text, sentence) => {
    expect(await pick('rows.gliffy', text)).toBe(false)
    expect(said()).toEqual([sentence])
    expect(useDoc.getState().doc.id).toBe(before)
  })

  it('refuses a file of more shapes than are opened with the count in the sentence', async () => {
    const many = file(Array.from({ length: 1001 }, (_, at) => box(at + 1, (at % 40) * 200, Math.floor(at / 40) * 100)))
    expect(await pick('many.gliffy', JSON.stringify(many))).toBe(false)
    expect(said()).toEqual(['“many.gliffy” holds 1,001 shapes and zones together, and 1,000 is the most that is opened, so nothing was opened.'])
  })
})
