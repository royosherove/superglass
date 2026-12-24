// @vitest-environment jsdom
import { beforeEach, describe, expect, it } from 'vitest'
import { LISTS } from '../../drop/tell'
import type { Lists, OtherProgramForm } from '../../drop/tell'
import { exportInstead, saidName, shapeNameOf, takenWords } from '../../drop/words'
import { fileWords } from '../../files/words'
import type { NeverRead } from '../../import/neverRead'
import { neverReadSays } from '../../import/words'
import { createDocument } from '../../model/defaults'
import { useDoc } from '../../store/docStore'
import { useUI } from '../../store/uiStore'
import { takeChosenFiles } from './FileDrop'

/**
 * A drop that holds files of other 3D programs of which one is larger than the store takes says what to export
 * instead once: at the head of the error, for every such file of the drop, added or left out. Every other drop
 * says what it said.
 */

const letters = (text: string): number[] => Array.from(text, (letter) => letter.charCodeAt(0))

/** What a made file of each ending holds: a few bytes, as its program begins one. */
const BEGINS: ReadonlyArray<readonly [ending: string, bytes: number[]]> = [
  ['.fbx', [...letters('Kaydara FBX Binary  '), 0, 0x1a, 0, 0xe8, 0x1c, 0, 0]],
  ['.dae', letters('<?xml version="1.0"?>\n<COLLADA version="1.4.1"><asset/></COLLADA>\n')],
  ['.usda', letters('#usda 1.0\ndef Xform "Stool"\n{\n}\n')],
  ['.usdz', [0x50, 0x4b, 0x03, 0x04, ...letters('stool.usdc')]],
  ['.blend', [...letters('BLENDER-v293REND'), 0, 0, 0, 0]],
  ['.pdf', letters('%PDF-1.4 a page')],
]
const FORTY_MB = 40 * 1024 * 1024

/** A made file by the ending of its name; any other name is a plain text. */
function made(name: string, type = ''): File {
  const bytes = BEGINS.find(([ending]) => name.endsWith(ending))?.[1] ?? letters('a note')
  return new File([Uint8Array.from(bytes)], name, { type })
}
/** A stand-in that says 40 MB and holds a few bytes. */
function large(name: string, type = ''): File {
  const file = made(name, type)
  Object.defineProperty(file, 'size', { value: FORTY_MB })
  return file
}
const empty = (name: string): File => new File([], name)

/** A file that is told by its name and never read, of a list of this file. */
const LEDGER: NeverRead = { word: 'ledger', name: (lowerName) => lowerName.endsWith('.ledger'), endings: ['.ledger'], why: 'is a ledger of a program that is made up here' }
const AMONG: Lists = { ...LISTS, neverRead: [...LISTS.neverRead, LEDGER] }
const LEDGER_IS = neverReadSays('', LEDGER, 'opened')

const tooLarge = (name: string): string => fileWords.tooLarge(name, FORTY_MB)
/** What is said of one file that was added as a file shape; `other`: with what to export instead of its form said first. */
const added = (file: string, other?: OtherProgramForm): string => takenWords([{ file, shape: shapeNameOf(file, 'File'), as: 'file', kept: 'drawing', other }])
const THREE_ADDED = '3 files were added as shapes, kept inside this drawing.'

const said = () => useUI.getState().toasts.map((toast) => toast.message)
const shapes = () => Object.values(useDoc.getState().doc.nodes).length
const entries = () => Object.values(useDoc.getState().doc.files ?? {}).length

const EXPORT = ': export an STL, an OBJ or a GLB instead.'
/** How often all that a drop said says what to export instead. */
const timesSaid = (): number => said().join('\n').split(EXPORT).length - 1

/** A drop, what it says to the letter, how many of its files become shapes, and how often it says what to export. */
type Drop = readonly [title: string, files: () => File[], says: string[], shapes: number, times: number]

/** The drops in which a file of another 3D program is larger than the store takes. */
const ONCE: Drop[] = [
  ['two files of one form that both say 40 MB', () => [large('stool.dae'), large('bench.dae')], [`${exportInstead(['collada'])} ${tooLarge('stool.dae')} ${tooLarge('bench.dae')}`], 0, 1],
  ['two files of two forms that both say 40 MB', () => [large('stool.blend'), large('stool.dae')], [`${exportInstead(['collada', 'blender'])} ${tooLarge('stool.blend')} ${tooLarge('stool.dae')}`], 0, 1],
  ['one that is added and one of its form that says 40 MB', () => [made('stool.usda'), large('bench.usdz')], [added('stool.usda'), `${exportInstead(['usd'])} ${tooLarge('bench.usdz')}`], 1, 1],
  ['one that is added and one of another form that says 40 MB', () => [made('stool.blend'), large('bench.fbx')], [added('stool.blend'), `${exportInstead(['fbx', 'blender'])} ${tooLarge('bench.fbx')}`], 1, 1],
  [
    'two that are added beside a text, and one of a third form that says 40 MB',
    () => [made('stool.dae'), made('notes.txt', 'text/plain'), made('bench.usda'), large('crate.blend')],
    [THREE_ADDED, `${exportInstead(['collada', 'usd', 'blender'])} ${tooLarge('crate.blend')}`],
    3,
    1,
  ],
  [
    'one that says 40 MB beside an empty one and a PDF that says 40 MB',
    () => [large('stool.dae'), empty('bench.blend'), large('paper.pdf', 'application/pdf')],
    [`${exportInstead(['collada'])} ${tooLarge('stool.dae')} ${tooLarge('paper.pdf')} ${saidName('bench.blend', 'That file')} is empty, so nothing was added.`],
    0,
    1,
  ],
  ['one that says 40 MB beside a file that is told and never read and says 40 MB', () => [large('old.ledger'), large('stool.dae')], [`${exportInstead(['collada'])} ${LEDGER_IS} ${tooLarge('old.ledger')} ${tooLarge('stool.dae')}`], 0, 1],
]

/** The drops in which none is: each says what it said before. */
const AS_BEFORE: Drop[] = [
  ['one alone that says 40 MB', () => [large('stool.fbx')], [`${exportInstead(['fbx'])} ${tooLarge('stool.fbx')}`], 0, 1],
  ['one alone that is added', () => [made('stool.dae')], [added('stool.dae', 'collada')], 1, 1],
  ['three that are added, two of them of two forms', () => [made('stool.blend'), made('notes.txt', 'text/plain'), made('stool.usda')], [`${THREE_ADDED} ${exportInstead(['usd', 'blender'])}`], 3, 1],
  ['one that is added beside an empty one', () => [made('stool.dae'), empty('bench.blend')], [added('stool.dae', 'collada'), `${saidName('bench.blend', 'That file')} is empty, so nothing was added.`], 1, 1],
  ['one that is added beside a PDF that says 40 MB', () => [made('stool.dae'), large('paper.pdf', 'application/pdf')], [added('stool.dae', 'collada'), tooLarge('paper.pdf')], 1, 1],
  ['one that is added beside a plain text that says 40 MB', () => [made('stool.blend'), large('notes.txt', 'text/plain')], [added('stool.blend', 'blender'), tooLarge('notes.txt')], 1, 1],
  ['a file that is told and never read and says 40 MB, alone', () => [large('old.ledger')], [`${LEDGER_IS} ${tooLarge('old.ledger')}`], 0, 0],
  ['a file that is told and never read and says 40 MB, beside one that is added', () => [large('old.ledger'), made('stool.dae')], [added('stool.dae', 'collada'), `${LEDGER_IS} ${tooLarge('old.ledger')}`], 1, 1],
]

describe.each(['basic', 'factory'] as const)('what to export instead of the files of other 3D programs of one drop, in the interface %s', (appMode) => {
  beforeEach(() => {
    const doc = createDocument('Test')
    useDoc.setState({ doc })
    useUI.setState({ appMode, activeLayerId: doc.layers[0].id, selection: { nodeIds: [], edgeIds: [] }, toasts: [], tool: 'select' })
  })

  it.each(ONCE)('is said once, at the head of the error, for %s: every file that the store takes is added and no other', async (_title, files, says, count, times) => {
    await takeChosenFiles(files(), AMONG)
    expect(said()).toEqual(says)
    expect([shapes(), entries(), timesSaid()]).toEqual([count, count, times])
  })

  it.each(AS_BEFORE)('is said as before for %s', async (_title, files, says, count, times) => {
    await takeChosenFiles(files(), AMONG)
    expect(said()).toEqual(says)
    expect([shapes(), entries(), timesSaid()]).toEqual([count, count, times])
  })

  it('holds no letter of a name, and each saying stays one line, whatever a stranger wrote into the names', async () => {
    // Marks that turn the text, break a line or have no width, and quotation marks of every kind: each by its number.
    const marks = [0x202e, 0x2066, 0x0a, 0x0d, 0x2028, 0x200b, 0x22, 0x27, 0x60, 0x201c, 0x201d, 0x2018, 0x2019, 0xab, 0xbb]
    const unseen = new RegExp(`[${[0x0a, 0x0d, 0x2028, 0x2029, 0x202a, 0x202b, 0x202c, 0x202d, 0x202e, 0x2066, 0x2067, 0x2068, 0x2069, 0x200b].map((mark) => `\\u{${mark.toString(16)}}`).join('')}]`, 'u')
    const names = [...marks.map((mark) => `plan${String.fromCodePoint(mark)}of a stool`), 'n'.repeat(300)]
    for (const name of names) {
      useUI.setState({ toasts: [] })
      await takeChosenFiles([made(`${name}.dae`), large(`${name}.blend`)], AMONG)
      // What to export stands before any name; each name is said as the sentence of its file and of the store say one.
      expect(said()).toEqual([added(`${name}.dae`), `${exportInstead(['collada', 'blender'])} ${tooLarge(`${name}.blend`)}`])
      expect(said().map((saying) => unseen.test(saying))).toEqual([false, false])
      expect(timesSaid()).toBe(1)
    }
  })
})
