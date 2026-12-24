import { describe, expect, it } from 'vitest'
import { createDocument } from '../model/defaults'
import { markOf } from '../model/testing/unseenMarks'
import type { ArchDocument } from '../model/types'
import { parseDocument } from '../model/validate'
import { importer as dot } from './dot'
import { bytesOf as dotBytes, digraph, node } from './dot/testing/file'
import { importer as excalidraw } from './excalidraw'
import { box as sketchedBox, bytesOf as sketchBytes, scene } from './excalidraw/testing/file'
import { box as gliffyBox, file as gliffyFile, read as readGliffy } from './gliffy/testing/file'
import { laidOut } from './laid'
import { IMPORT_LIMITS } from './limits'
import { placedDocument } from './placed/document'

/** The name that a diagram gets from the name of its file: one rule, whether the file places its shapes or the app lays them out. */

const NAME = IMPORT_LIMITS.name
/** What the app names a new diagram: the name of a diagram whose file gives none. */
const UNNAMED = createDocument().name

/** Names of files, each with the name of its diagram. */
const NAMES: ReadonlyArray<readonly [what: string, fileName: string, diagram: string]> = [
  ['a plain name', 'Brew plan.gv', 'Brew plan'],
  ['a name with dots', 'brew.plan.v2.gv', 'brew.plan.v2'],
  ['the folders of a path with slashes', '/srv/cellar/brew.gv', 'brew'],
  ['the folders of a path with backslashes', 'C:\\cellar\\brew.gv', 'brew'],
  ['an ending alone', '.gv', UNNAMED],
  ['no name', '', UNNAMED],
  ['a tab and a line break', `brew${markOf(0x09)}plan${markOf(0x0a)}two.gv`, 'brew plan two'],
  ['a hundred letters more than a name may have', `${'n'.repeat(NAME + 100)}.gv`, 'n'.repeat(NAME)],
  ['half a letter where the name is cut', `${'n'.repeat(NAME - 1)}${markOf(0x1f600)}.gv`, 'n'.repeat(NAME - 1)],
  ['a control sign before DEL', `brew${markOf(0x1b)}plan.gv`, 'brew plan'],
  ['a control sign after DEL and a tag letter', `brew${markOf(0x9b)}${markOf(0xe0041)}plan.gv`, 'brewplan'],
  ['two blanks in a row', `brew${' '.repeat(2)}plan.gv`, 'brew plan'],
  ['the blanks 00a0 and 202f', `brew${markOf(0xa0)}plan${markOf(0x202f)}two.gv`, 'brew plan two'],
  ['a key that every object has', '__proto__.gv', '__proto__'],
  ['a name that every object has', 'constructor.gv', 'constructor'],
  ['one dot', '.', UNNAMED],
  ['two dots', '..', '.'],
  // No disk holds such a name: of a made one the end is read, not the beginning.
  ['more than four times the letters that a name may have', `${'b'.repeat(8)}${'a'.repeat(4 * NAME)}.gv`, 'a'.repeat(NAME)],
]

type Made = { doc: ArchDocument } | { refused: unknown }

/** Each way from a file to its diagram: the two roads themselves, and each reader of a file that places its shapes. */
const ROADS: ReadonlyArray<readonly [road: string, made: (fileName: string) => Made | Promise<Made>]> = [
  ['a drawing that says its places', (fileName) => placedDocument(fileName, { shapes: [{ kind: 'box', label: 'Kettle', x: 0, z: 0, width: 160, depth: 80 }], connectors: [], centre: true })],
  ['a drawing that the app lays out', (fileName) => laidOut(fileName, { shapes: [{ kind: 'box', label: 'Kettle' }], zones: [], connectors: [], direction: 'down' })],
  ['an Excalidraw file', (fileName) => excalidraw.read(sketchBytes(scene([sketchedBox('kettle', 0, 0)])), fileName)],
  ['a Gliffy file', (fileName) => readGliffy(gliffyFile([gliffyBox(1, 0, 0, 'Kettle')]), fileName)],
  ['a DOT file that says its places', (fileName) => dot.read(dotBytes(digraph(node('kettle', { pos: '10,20' }))), fileName)],
]

describe.each(NAMES)('the name of the diagram of a file: %s', (_what, fileName, diagram) => {
  it.each(ROADS)('is the same for %s, and the diagram is valid as it is written', async (_road, made) => {
    const read = await made(fileName)
    if ('refused' in read) throw new Error('the file was refused')
    expect(read.doc.name).toBe(diagram)
    const back = parseDocument(JSON.parse(JSON.stringify(read.doc)))
    expect([back.repairs, back.warnings]).toEqual([0, []])
  })
})
