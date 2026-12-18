// @vitest-environment jsdom
import { beforeEach, describe, expect, it, vi } from 'vitest'
import { LISTS, tell, TELL_BYTES, toldByNameAmong } from '../drop/tell'
import type { Lists } from '../drop/tell'
import { typeOfBytes } from '../files/kinds'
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
import { compound, DIAGRAMS_UNDER_UNREAD, textBytes, UNREAD, UNREAD_ENDINGS, unreadSays, VDX, zipped } from './testing/unread'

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

  it('tells a zip by the name .lucid whatever the zip holds, and no zip under another name: a .vsdx and a .docx are what they were', () => {
    for (const first of ['document.json', '[Content_Types].xml', '']) expect(told(zipped(first), 'plan.lucid')).toBe('lucidImport')
    for (const name of ['plan.vsdx', 'letter.docx', 'plan.lucid.zip', 'lucid']) expect(told(zipped('[Content_Types].xml'), name)).toBe(told(zipped('[Content_Types].xml'), name, BEFORE))
    expect(told(zipped(), 'plan.vsdx')).toBe('unknown')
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
  it.each(UNREAD)('"$name" is kept as a file with the sentence of what it is, and nothing is unpacked', async ({ name, bytes, shape, why }) => {
    expect(await dropped([carried(name, bytes)])).toEqual({
      opened: false,
      kept: [name],
      said: [`“${name}” was added as the file “${shape}”, kept inside this drawing. It ${why}, so it was kept as a file.`],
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
    expect(sentences).toEqual([`“letter.lucid” was added as the file “Letter”, kept inside this drawing. It is a Lucid import file, which Superglass does not open, so it was kept as a file.`])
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
  it.each(UNREAD)('"$name" is said what it is, nothing opens, and only its head is read', async ({ name, bytes, why }) => {
    const file = carried(name, bytes)
    const slices = vi.spyOn(file, 'slice')
    const whole = [vi.spyOn(file, 'arrayBuffer'), vi.spyOn(file, 'text')]
    expect(await picked(file)).toEqual({ opened: false, stays: true, said: [unreadSays(name, why, 'opened')] })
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

  it.each(UNREAD)('says of an empty "$name" what it said before', async ({ name }) => {
    expect(await picked(carried(name, new Uint8Array(0)))).toEqual(await picked(carried(name, new Uint8Array(0)), BEFORE))
  })
})

describe('a file that is told and never read, at a door that is handed a path', () => {
  it.each(UNREAD)('"$name" goes to no reader, and its sentence ends "so nothing was made"', ({ name, bytes, word, why }) => {
    const road = roadOf(bytes, bytes.length, name)
    expect(road).toMatchObject({ to: 'neverRead', row: { word } })
    if (road.to !== 'neverRead') return
    expect(notMadeSays(road, { name, bytes: bytes.length })).toBe(unreadSays(name, why, 'made'))
    expect(endsAsListed(`/srv/in/${name.toLowerCase()}`)).toBe(true)
    expect(endsAsListed(`/srv/in/${name.toLowerCase()}`, BEFORE)).toBe(false)
  })

  it('may be named by a path that ends as such a file does, after the endings of the formats that are read', () => {
    expect(endsSaid()).toBe(`${endsSaid(BEFORE).replace(' or ', ', ')}, .vsd, .vst, .vss, .vdx, .lucid or .laf`)
    expect(endsAsListed('/srv/in/plan.vsdx')).toBe(false)
  })

  it('a path that ends so over bytes that tell nothing is said as a file that no diagram is made from', () => {
    for (const name of ['plan.vsd', 'plan.vdx', 'plan.lucid']) {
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
