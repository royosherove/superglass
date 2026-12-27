import fs from 'node:fs'
import { tmpdir } from 'node:os'
import path from 'node:path'
import { afterAll, beforeAll, describe, expect, it } from 'vitest'
import { EXTENSION_LIMITS } from '../src/extend/format'
import { LEFT_SAYS } from '../src/extend/packs/leftSays'
import { PACK_FILE, PACK_LIMITS } from '../src/extend/packs/manifest'
import { lay, smallFile, SVG } from './packInstall/testing/laid'
import { ownPictureLine, readPack } from './packs'

/**
 * The reader of a pack that stands, of a shape with a picture of its own whose style says the font, a prompt or
 * the inks of its label: the pack and the shape are taken as before, and one line under the name of the file
 * says that the shape placed with its picture comes without those words. Held with the packs of a made-up saddler.
 */
const ID = 'tack-room'
const TAG = { name: 'Bridle tag', hint: 'What hangs on each bridle', group: 'Work and code', kind: 'note', style: { fill: '#efe3cc', font: 'mono', inks: 'code' } }
const TAG_LINE = '"shapes/bridle-tag.json": "style.font" and "style.inks" are for the shape as its outline: a shape placed with its own picture comes without them.'
const MOST = EXTENSION_LIMITS.problems
/** The lines of this piece among what was left: each says where the words are lost. */
const mine = (left: readonly string[]): string[] => left.filter((line) => line.includes('placed with its own picture'))
const stem = (at: number): string => `strap-${String(at).padStart(2, '0')}`

let root: string

beforeAll(() => {
  root = fs.mkdtempSync(path.join(tmpdir(), 'pack-own-picture-line-'))
})

afterAll(() => {
  fs.rmSync(root, { recursive: true, force: true })
})

const packOf = (under: string, shapes: Record<string, string>): string => lay(path.join(root, under, ID), { [PACK_FILE]: smallFile('Tack room', 'shapes'), shapes })

describe('the reader of a standing pack, of a shape with its own picture that says words of its label', () => {
  it('takes the pack and the shape as before, lays the picture on its shape, and says the line once under the name of the file', () => {
    const pack = readPack(packOf('one', { 'bridle-tag.json': JSON.stringify(TAG), 'bridle-tag.svg': SVG }), ID)
    expect(pack.row.faults).toEqual([])
    expect(pack.row.shapes).toEqual(['bridle-tag'])
    expect(pack.shapes.files.get('bridle-tag')?.picture).not.toBeNull()
    expect(mine(pack.row.left)).toEqual([TAG_LINE])
  })

  it('says no line of the twin with no picture, and the shape as read keeps the words', () => {
    const pack = readPack(packOf('twin', { 'bridle-twin.json': JSON.stringify(TAG) }), ID)
    expect(pack.row.shapes).toEqual(['bridle-twin'])
    expect(pack.shapes.files.get('bridle-twin')).toMatchObject({ picture: null, shape: { style: { font: 'mono', inks: 'code' } } })
    expect(mine(pack.row.left)).toEqual([])
  })

  it('says no line of a picture that goes with no shape, nor of a shape with a picture whose style says none of the three', () => {
    const plain = { ...TAG, style: { fill: '#efe3cc', bold: true } }
    const pack = readPack(packOf('stray', { 'bridle-twin.json': JSON.stringify(TAG), 'loose-strap.svg': SVG, 'girth-peg.json': JSON.stringify(plain), 'girth-peg.svg': SVG }), ID)
    expect(pack.row.shapes).toEqual(['bridle-twin', 'girth-peg'])
    expect(pack.row.left).toContain(LEFT_SAYS.stray(1))
    expect(mine(pack.row.left)).toEqual([])
  })

  it('of sixty such shapes says twelve lines and one that counts the rest: the line of a picture that goes with no shape stands before them', () => {
    const shapes = Object.fromEntries(Array.from({ length: 60 }, (_, at) => [[`${stem(at)}.json`, JSON.stringify({ ...TAG, name: `Strap ${at}` })], [`${stem(at)}.svg`, SVG]]).flat())
    const pack = readPack(packOf('sixty', { ...shapes, 'loose-strap.svg': SVG }), ID)
    expect(pack.row.shapes).toHaveLength(60)
    expect(pack.row.left).toHaveLength(MOST + 1)
    expect(pack.row.left[0]).toBe(LEFT_SAYS.stray(1))
    expect(mine(pack.row.left)).toHaveLength(MOST - 1)
    expect(pack.row.left.at(-1)).toBe(`and ${60 + 1 - MOST} more.`)
    expect(Math.max(...pack.row.left.map((line) => line.length))).toBeLessThan(300)
  })

  it('says a line of 180 letters for the longest name that a file of a pack may bear: the name is said by its first 40 letters', () => {
    const longest = ownPictureLine('s'.repeat(PACK_LIMITS.fileName), { ...TAG, id: 's', label: 'Bridle tag', group: 'Work and code', kind: 'note', style: { font: 'mono', prompt: '%', inks: 'shell' } })
    expect(longest).toHaveLength(1)
    expect(longest[0].length).toBe(180)
  })
})
