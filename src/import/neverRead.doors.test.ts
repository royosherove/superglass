// @vitest-environment jsdom
import { beforeEach, describe, expect, it, vi } from 'vitest'
import { LISTS, tell, TELL_BYTES, toldByNameAmong } from '../drop/tell'
import type { Lists } from '../drop/tell'
import { typeOfBytes } from '../files/kinds'
import { FILE_LIMITS } from '../files/limits'
import { fileWords } from '../files/words'
import { readable } from '../fromFile/readable'
import { createDocument } from '../model/defaults'
import { serializeDocument } from '../model/validate'
import { barGoes, waits } from '../persistence/converting'
import { showPicked } from '../persistence/files'
import { takeChosenFiles } from '../scene/overlay/FileDrop'
import * as zip from '../solid/model/zip'
import { useDoc } from '../store/docStore'
import { useUI } from '../store/uiStore'
import { endsAsListed, endsSaid, notMadeSays, roadOf } from './door'
import { FORMATS } from './formats'
import { BLANKS, compound, DIAGRAMS_UNDER_UNREAD, NOTES, textBytes, UNREAD, UNREAD_ENDINGS, unreadSays, VDX, wayAfter, wayOf, zipped } from './testing/unread'

/*
 * The files that are told and never read, at the doors of the page, with the lists of the app: what the one
 * teller says of each, what a drop and File, Open diagram do with it, and what a door that is handed a path
 * answers. `BEFORE` is the app with no such row: what a person had before, and what every other file still gets.
 */

vi.mock('../solid/model/zip', async (original) => {
  const real = await original<typeof import('../solid/model/zip')>()
  return { ...real, unpack: vi.fn(real.unpack), directoryOf: vi.fn(real.directoryOf), firstNameOf: vi.fn(real.firstNameOf), namedInHead: vi.fn(real.namedInHead) }
})

const BEFORE: Lists = { formats: FORMATS, neverRead: [] }
const UNPACKERS = [zip.unpack, zip.directoryOf, zip.firstNameOf, zip.namedInHead].map((one) => vi.mocked(one))
const unpacked = (): number => UNPACKERS.reduce((calls, one) => calls + one.mock.calls.length, 0)

const told = (bytes: Uint8Array, name: string, lists: Lists = LISTS): string => tell(bytes.subarray(0, TELL_BYTES), bytes.length, name, lists)
const carried = (name: string, bytes: Uint8Array): File => new File([bytes.slice()], name, { type: '' })
const said = () => useUI.getState().toasts.map((toast) => toast.message)
const kept = () => Object.values(useDoc.getState().doc.files ?? {}).map((entry) => entry.name)
/** A file that begins with these bytes and is one byte larger than `most`. */
const past = (most: number, name: string, head: Uint8Array): File => new File([head.slice(), new Uint8Array(most + 1 - head.length)], name, { type: '' })
/** What is read of a file of which the head alone is read: one slice, and those bytes. */
const HEAD_ALONE = { slices: [[0, TELL_BYTES]], bytes: [TELL_BYTES] }

/** What the name of a Visio drawing ends in, and each in capitals. */
const VISIO_ENDINGS = ['.vsdx', '.vsdm', '.vstx', '.vstm'].flatMap((ending) => [ending, ending.toUpperCase()])
/** A zip of 134 bytes that counts one triangle at its byte 80: the size of a binary STL. */
const zipSizedAsStl = (): Uint8Array => zipped('a', 103).fill(1, 80, 81)
/** Zips whose head says another file than their name: a zipped AMF, a 3MF, a binary STL by its size. */
const LYING_ZIPS = [
  { what: 'a first file that is named as an AMF', bytes: zipped('part.amf'), was: 'amf' },
  { what: 'the name of the model of a 3MF', bytes: zipped('3D/3dmodel.model'), was: '3mf' },
  { what: 'the size of a binary STL', bytes: zipSizedAsStl(), was: 'stl' },
] as const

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
  for (const one of UNPACKERS) one.mockClear()
  fresh()
})

/** What a drop leaves: whether a new diagram opened, the files that were kept, and what was said. */
async function dropped(files: File[], lists: Lists = LISTS) {
  fresh()
  await takeChosenFiles(files, lists)
  return { opened: useDoc.getState().doc.id !== before, kept: kept(), said: said() }
}

/** What a drop of one file leaves, and what was read of any file meanwhile: each slice that was asked for, and the size of each thing whose bytes were read. */
async function droppedAndRead(file: File) {
  const slices = vi.spyOn(Blob.prototype, 'slice')
  const reads = vi.spyOn(Blob.prototype, 'arrayBuffer')
  const left = await dropped([file])
  const read = { slices: slices.mock.calls, bytes: reads.mock.contexts.map((blob) => (blob as Blob).size) }
  slices.mockRestore()
  reads.mockRestore()
  return { left, read }
}

/** What File, Open diagram leaves: whether a diagram opened, whether the drawing is the one before, and what was said. */
async function picked(file: File, lists: Lists = LISTS) {
  fresh()
  const opened = await showPicked({ file, handle: null }, lists)
  return { opened, stays: useDoc.getState().doc.id === before, said: said() }
}

describe('the one teller, of a file that is told and never read', () => {
  it.each(UNREAD)('tells "$name" the word $word, and told nothing of it before', ({ name, bytes, word }) => {
    expect(told(bytes, name)).toBe(word)
    expect(told(bytes, name, BEFORE)).toBe('unknown')
  })

  it.each(['old.doc', 'sheet.xls', 'plan.vsdx', 'plan.vsd.bak', 'vsd', 'plan.lucid', ''])('tells nothing new of the bytes of a compound file under the name "%s"', (name) => {
    expect(told(compound(), name)).toBe(told(compound(), name, BEFORE))
  })

  it.each(['plan.vsd', 'base.vst', 'shapes.vss'])('tells nothing new of "%s" where its bytes are no compound file: a text, a zip, one byte short of the mark', (name) => {
    for (const bytes of [textBytes('a plan'), zipped(), compound().subarray(0, 7)]) expect(told(bytes, name)).toBe(told(bytes, name, BEFORE))
    expect(toldByNameAmong(name, LISTS)).toBe('unknown')
  })

  it('tells a zip by the name .lucid whatever the zip holds, and no zip under another name: a .docx is what it was', () => {
    for (const first of ['document.json', '[Content_Types].xml', '']) expect(told(zipped(first), 'plan.lucid')).toBe('lucidImport')
    for (const name of ['letter.docx', 'plan.lucid.zip', 'lucid']) expect(told(zipped('[Content_Types].xml'), name)).toBe(told(zipped('[Content_Types].xml'), name, BEFORE))
  })

  it.each(VISIO_ENDINGS)('tells a zip whose name ends %s a Visio drawing whatever the zip holds, and one cut short after its mark too', (ending) => {
    for (const first of ['document.json', '[Content_Types].xml', 'inner.zip', '']) expect(told(zipped(first), `plan${ending}`)).toBe('visioDrawing')
    expect(told(zipped().subarray(0, 4), `plan${ending}`)).toBe('visioDrawing')
  })

  it.each(['letter.docx', 'plan.zip', 'plan.vsdx.zip', 'plan.vssx', 'plan.vssm', 'vsdx', 'plan'])('tells a zip named "%s" what it told before', (name) => {
    for (const first of ['document.json', '[Content_Types].xml']) expect(told(zipped(first), name)).toBe(told(zipped(first), name, BEFORE))
  })

  it.each(VISIO_ENDINGS)('tells nothing new of what is no zip under the ending %s: a text, a compound file, an empty zip, three bytes of the mark', (ending) => {
    const emptyZip = Uint8Array.from([0x50, 0x4b, 0x05, 0x06, ...new Array<number>(18).fill(0)])
    for (const bytes of [textBytes('a plan'), compound(), emptyZip, zipped().subarray(0, 3)]) expect(told(bytes, `plan${ending}`)).toBe(told(bytes, `plan${ending}`, BEFORE))
    expect(toldByNameAmong(`plan${ending}`.toLowerCase(), LISTS)).toBe('unknown')
  })

  it.each(LYING_ZIPS)('tells a zip with $what nothing under the ending of a Visio drawing, where it told a model before', ({ bytes, was }) => {
    for (const ending of VISIO_ENDINGS) {
      expect(told(bytes, `plan${ending}`)).toBe('unknown')
      expect(told(bytes, `plan${ending}`, BEFORE)).toBe(was)
    }
  })

  it.each(BLANKS)('tells a zip whose name ends .vsdx and $point nothing: the name of a Visio drawing ends at its ending', ({ mark }) => {
    expect(told(zipped('[Content_Types].xml'), `plan.vsdx${mark}`)).toBe('unknown')
  })

  it('tells the old XML form of Visio by its first element under any name, with a byte order mark, a comment and blanks before it', () => {
    const mark = String.fromCodePoint(0xfeff)
    for (const text of [VDX, `${mark}${VDX}`, `\n  <!-- made today -->\n<VisioDocument xml:space="preserve">`, '<VisioDocument/>']) {
      for (const name of ['plan.vdx', 'plan.xml', 'plan']) expect(told(textBytes(text), name)).toBe('visioOldXml')
    }
  })

  it.each([
    ['another first element', '<VisioDocuments></VisioDocuments>'],
    ['the element in small letters', '<visiodocument></visiodocument>'],
    ['the element inside another', '<Pages><VisioDocument></VisioDocument></Pages>'],
    ['a declaration that never closes', '<?xml version="1.0" <VisioDocument>'],
    ['a comment that never closes', '<!-- <VisioDocument>'],
    ['the word as text', 'VisioDocument'],
    ['a picture in SVG', '<svg xmlns="http://www.w3.org/2000/svg"><VisioDocument/></svg>'],
    ['a draw.io file', '<mxfile><diagram name="VisioDocument"></diagram></mxfile>'],
  ])('tells a .vdx that holds %s nothing', (_what, text) => {
    expect(told(textBytes(text), 'plan.vdx')).toBe('unknown')
  })

  it('tells a name that ends .laf where the bytes tell nothing, and a drawing or a picture under that name is told nothing', () => {
    for (const bytes of [textBytes('anything'), zipped(), compound(), new Uint8Array(64)]) expect(told(bytes, 'ALL.LAF')).toBe('lucidBackup')
    expect(toldByNameAmong('all.laf', LISTS)).toBe('lucidBackup')
    for (const text of [JSON.stringify(createDocument('Plan')), '<svg xmlns="http://www.w3.org/2000/svg"></svg>']) expect(told(textBytes(text), 'all.laf')).toBe('unknown')
  })

  it.each(UNREAD)('tells an empty file named "$name" empty, as before', ({ name }) => {
    expect(tell(new Uint8Array(0), 0, name)).toBe('empty')
  })

  it('tells by the end of a name of a megabyte, and looks at no byte past the head', () => {
    const long = 'a'.repeat(1024 * 1024)
    expect(told(compound(), `${long}.vsd`)).toBe('visioOld')
    expect(told(zipped(), `${long}.lucid`)).toBe('lucidImport')
    expect(told(zipped(), `${long}.vsdx`)).toBe('visioDrawing')
    // Bytes past the head that would tell another file: a compound mark and a first element that begin at byte 1,024.
    const late = Uint8Array.from([...new Array<number>(TELL_BYTES).fill(0x20), ...compound(), ...textBytes(VDX)])
    for (const name of ['plan.vsd', 'plan.vdx']) expect(tell(late, late.length, name)).toBe(tell(late, late.length, name, BEFORE))
  })

  it('tells a zip that is cut short after its mark a Lucid import file, and one cut inside its mark nothing new', () => {
    expect(told(zipped().subarray(0, 4), 'plan.lucid')).toBe('lucidImport')
    expect(told(zipped().subarray(0, 3), 'plan.lucid')).toBe(told(zipped().subarray(0, 3), 'plan.lucid', BEFORE))
  })
})

describe('a file that is told and never read, let go on the drawing', () => {
  it.each(UNREAD)('"$name" is kept as a file, what it is is said before its name, and nothing is unpacked', async ({ name, bytes, shape, why, way }) => {
    expect(await dropped([carried(name, bytes)])).toEqual({
      opened: false,
      kept: [name],
      said: [`This file ${why}, so it was kept as a file${wayAfter(way)}. “${name}” was added as the file “${shape}”, kept inside this drawing.`],
    })
    expect(unpacked()).toBe(0)
  })

  it('was kept before as well, with no word of what it is', async () => {
    for (const { name, bytes, shape } of UNREAD) {
      expect(await dropped([carried(name, bytes)], BEFORE)).toEqual({ opened: false, kept: [name], said: [`“${name}” was added as the file “${shape}”, kept inside this drawing.`] })
    }
  })

  it('a .docx that is named .lucid is said as a Lucid import file and is never unpacked', async () => {
    const { said: sentences } = await dropped([carried('letter.lucid', zipped('[Content_Types].xml'))])
    expect(sentences).toEqual([`This file is a Lucid import file, which Superglass does not open, so it was kept as a file: copy the diagram in Lucidchart, paste it into draw.io, save it there as a .drawio file and open that. “letter.lucid” was added as the file “Letter”, kept inside this drawing.`])
    expect(unpacked()).toBe(0)
  })

  it.each(UNREAD)('"$name" larger than a drawing keeps inside itself is said as what it is before its size, in one message, and only its head is read', async ({ name, bytes, why, way }) => {
    const file = past(FILE_LIMITS.inside, name, bytes)
    const { left, read } = await droppedAndRead(file)
    expect(left).toEqual({ opened: false, kept: [], said: [`This file ${why}, so nothing was opened${wayAfter(way)}. ${fileWords.tooLargeInside(name, file.size)}`] })
    expect(read).toEqual(HEAD_ALONE)
    expect(unpacked()).toBe(0)
  })

  it.each(UNREAD)('"$name" larger than any store takes is said as what it is before its size, in one message, and only its head is read', async ({ name, bytes, why, way }) => {
    const file = past(FILE_LIMITS.file, name, bytes)
    const { left, read } = await droppedAndRead(file)
    expect(left).toEqual({ opened: false, kept: [], said: [`This file ${why}, so nothing was opened${wayAfter(way)}. ${fileWords.tooLarge(name, file.size)}`] })
    expect(read).toEqual(HEAD_ALONE)
    expect(unpacked()).toBe(0)
  })

  it('a file of another kind that is larger than a drawing keeps inside itself says its size alone, as before', async () => {
    const file = past(FILE_LIMITS.inside, 'notes.bin', textBytes(NOTES))
    expect(await dropped([file])).toEqual({ opened: false, kept: [], said: [fileWords.tooLargeInside('notes.bin', file.size)] })
    expect(await dropped([file], BEFORE)).toEqual({ opened: false, kept: [], said: [fileWords.tooLargeInside('notes.bin', file.size)] })
  })

  it.each(LYING_ZIPS)('a zip with $what that is named plan.vsdx is kept as a file with no word more, is no model, and nothing is unpacked', async ({ bytes }) => {
    const file = carried('plan.vsdx', bytes)
    const slices = vi.spyOn(file, 'slice')
    expect(await dropped([file])).toEqual({ opened: false, kept: ['plan.vsdx'], said: ['“plan.vsdx” was added as the file “Plan”, kept inside this drawing.'] })
    expect(Object.values(useDoc.getState().doc.nodes).map((node) => node.kind)).toEqual(['image'])
    expect(slices.mock.calls).toEqual([[0, TELL_BYTES]])
    expect(unpacked()).toBe(0)
  })

  it.each(['old.doc', 'sheet.xls'])('a compound file named "%s" is kept as before, letter for letter', async (name) => {
    expect(await dropped([carried(name, compound())])).toEqual(await dropped([carried(name, compound())], BEFORE))
  })

  it('kept, it cannot be handed to an agent as text', () => {
    for (const { bytes, word } of UNREAD) expect(readable(typeOfBytes(bytes), word)).toBe('notText')
  })
})

describe('a file that is told and never read, chosen in File, Open diagram', () => {
  it.each(UNREAD)('"$name" is said what it is, nothing opens, and only its head is read', async ({ name, bytes, why, way }) => {
    const file = carried(name, bytes)
    const slices = vi.spyOn(file, 'slice')
    const whole = [vi.spyOn(file, 'arrayBuffer'), vi.spyOn(file, 'text')]
    expect(await picked(file)).toEqual({ opened: false, stays: true, said: [unreadSays(name, why, 'opened', way)] })
    expect(slices.mock.calls).toEqual([[0, TELL_BYTES]])
    expect(whole.map((read) => read.mock.calls.length)).toEqual([0, 0])
    expect(unpacked()).toBe(0)
  })

  it.each(LYING_ZIPS)('a zip with $what that is named plan.vsdx opens nothing, only its head is read, and nothing is unpacked', async ({ bytes }) => {
    const file = carried('plan.vsdx', bytes)
    const slices = vi.spyOn(file, 'slice')
    const whole = [vi.spyOn(file, 'arrayBuffer'), vi.spyOn(file, 'text')]
    const { opened, stays, said: sentences } = await picked(file)
    expect({ opened, stays }).toEqual({ opened: false, stays: true })
    expect(sentences).toHaveLength(1)
    expect(sentences[0].startsWith('“plan.vsdx” is not a Superglass diagram. ')).toBe(true)
    expect(slices.mock.calls).toEqual([[0, TELL_BYTES]])
    expect(whole.map((read) => read.mock.calls.length)).toEqual([0, 0])
    expect(unpacked()).toBe(0)
  })

  it('says a name of a megabyte in a sentence of a few hundred characters, and no mark that turns the line', async () => {
    const turns = String.fromCodePoint(0x202e)
    const { said: sentences } = await picked(carried(`${'a'.repeat(1024 * 1024)}${turns}.vsd`, compound()))
    expect(sentences).toHaveLength(1)
    expect(sentences[0].length).toBeLessThan(400)
    expect(sentences[0].endsWith(`” is in Visio's old file format, which Superglass does not open, so nothing was opened.`)).toBe(true)
    expect(sentences[0]).not.toContain(turns)
  })

  it.each([
    { ending: '.lucid', bytes: zipped(), most: 263 },
    { ending: '.laf', bytes: compound(), most: 258 },
  ])('says a name of 240 letters that ends $ending in $most characters at the most, and the sentence ends in the way that works', async ({ ending, bytes, most }) => {
    const { said: sentences } = await picked(carried(`${'a'.repeat(240)}${ending}`, bytes))
    expect(sentences).toHaveLength(1)
    expect(sentences[0].endsWith(`, so nothing was opened: ${wayOf('lucidImport')}.`)).toBe(true)
    expect(sentences[0].length).toBeLessThanOrEqual(most)
  })

  it.each(UNREAD)('says of an empty "$name" what it said before', async ({ name }) => {
    expect(await picked(carried(name, new Uint8Array(0)))).toEqual(await picked(carried(name, new Uint8Array(0)), BEFORE))
  })
})

describe('a file that is told and never read, at a door that is handed a path', () => {
  it.each(UNREAD)('"$name" goes to no reader, and its sentence ends "so nothing was made"', ({ name, bytes, word, why, way }) => {
    const road = roadOf(bytes, bytes.length, name)
    expect(road).toMatchObject({ to: 'neverRead', row: { word } })
    if (road.to !== 'neverRead') return
    expect(notMadeSays(road, { name, bytes: bytes.length })).toBe(unreadSays(name, why, 'made', way))
    expect(endsAsListed(`/srv/in/${name.toLowerCase()}`)).toBe(true)
    expect(endsAsListed(`/srv/in/${name.toLowerCase()}`, BEFORE)).toBe(false)
  })

  it('may be named by a path that ends as such a file does, after the endings of the formats that are read', () => {
    expect(endsSaid()).toBe(`${endsSaid(BEFORE).replace(' or ', ', ')}, .vsdx, .vsdm, .vstx, .vstm, .vsd, .vst, .vss, .vdx, .lucid or .laf`)
    for (const stencil of ['/srv/in/plan.vssx', '/srv/in/plan.vssm']) expect(endsAsListed(stencil)).toBe(false)
  })

  it('a path that ends so over bytes that tell nothing is said as a file that no diagram is made from', () => {
    for (const name of ['plan.vsdx', 'plan.vstm', 'plan.vsd', 'plan.vdx', 'plan.lucid']) {
      const bytes = textBytes('a plan')
      const road = roadOf(bytes, bytes.length, name)
      expect(road).toEqual({ to: 'nowhere', named: undefined })
      if (road.to === 'nowhere') expect(notMadeSays(road, { name, bytes: bytes.length })).toBe(notMadeSays(road, { name, bytes: bytes.length }, BEFORE))
    }
  })
})

describe('a file of another kind under the ending of a file that is told and never read', () => {
  /** Each read of a file that File, Open diagram is handed: its slices, and how often it was read whole. */
  const readsOf = (file: File) => {
    const slices = vi.spyOn(file, 'slice')
    const whole = [vi.spyOn(file, 'arrayBuffer'), vi.spyOn(file, 'text')]
    return () => ({ slices: slices.mock.calls, whole: whole.map((read) => read.mock.calls.length) })
  }
  const HEAD_ALONE = { slices: [[0, TELL_BYTES]], whole: [0, 0] }
  const notADiagram = (name: string): string => `“${name}” is not a Superglass diagram. `
  /** A drawing of the app as Save writes it, under each of the endings. */
  const DRAWINGS = UNREAD_ENDINGS.map((ending) => ({ name: `plan${ending}`, bytes: textBytes(serializeDocument(createDocument('Saved'))) }))

  it.each(DIAGRAMS_UNDER_UNREAD)('the teller tells a $format diagram named "$name" nothing, where it told its format before', ({ name, text }) => {
    expect(told(textBytes(text), name)).toBe('unknown')
    expect(FORMATS.map((row) => row.word)).toContain(told(textBytes(text), name, BEFORE))
  })

  it.each(DRAWINGS)('the teller tells a drawing of the app named "$name" nothing', ({ name, bytes }) => {
    expect(told(bytes, name)).toBe('unknown')
    expect(told(bytes, name, BEFORE)).toBe('diagram')
  })

  it.each(DIAGRAMS_UNDER_UNREAD)('a $format diagram named "$name" that is let go on the drawing is kept as a file', async ({ name, text }) => {
    expect(await dropped([carried(name, textBytes(text))])).toMatchObject({ opened: false, kept: [name] })
  })

  it.each(DIAGRAMS_UNDER_UNREAD)('a $format diagram named "$name" that is chosen in File, Open diagram opens nothing, and only its head is read', async ({ name, text }) => {
    const file = carried(name, textBytes(text))
    const reads = readsOf(file)
    const { opened, stays, said: sentences } = await picked(file)
    expect({ opened, stays }).toEqual({ opened: false, stays: true })
    expect(sentences).toHaveLength(1)
    expect(sentences[0].startsWith(notADiagram(name))).toBe(true)
    expect(reads()).toEqual(HEAD_ALONE)
  })

  it.each(DRAWINGS)('a drawing of the app named "$name" opens nothing in File, Open diagram and on a drop, and only its head is read', async ({ name, bytes }) => {
    const file = carried(name, bytes)
    const reads = readsOf(file)
    const { opened, stays, said: sentences } = await picked(file)
    expect({ opened, stays }).toEqual({ opened: false, stays: true })
    expect(sentences[0].startsWith(notADiagram(name))).toBe(true)
    expect(reads()).toEqual(HEAD_ALONE)
    expect(await dropped([carried(name, bytes)])).toMatchObject({ opened: false, kept: [name] })
  })
})
