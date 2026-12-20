import { mkdir, mkdtemp, rm, utimes, writeFile } from 'node:fs/promises'
import { tmpdir } from 'node:os'
import path from 'node:path'
import { afterAll, beforeAll, beforeEach, describe, expect, it } from 'vitest'
import { fileNamesRead } from '../src/model/fileEnds'
import { shelfHoldsAs } from './shelfFiles'

/** Whether the shelf of a workspace holds an id as an extension of a kind: asked of the files alone, the shelf not opened. */

let root: string
let folder: string

beforeAll(async () => {
  root = await mkdtemp(path.join(tmpdir(), 'shelf-files-'))
  folder = path.join(root, 'extensions')
})

afterAll(async () => {
  await rm(root, { recursive: true, force: true })
})

beforeEach(async () => {
  await rm(folder, { recursive: true, force: true })
})

async function lay(file: string, held: unknown): Promise<string> {
  const at = path.join(folder, file)
  await mkdir(path.dirname(at), { recursive: true })
  await writeFile(at, typeof held === 'string' ? held : JSON.stringify(held))
  return at
}

describe('whether a shelf holds an id as an extension of a kind', () => {
  it('holds it by its file, under every ending that is read, whatever the file says of being added or on', async () => {
    expect(shelfHoldsAs(root, 'x-mine', 'icons')).toBe(false)
    for (const name of fileNamesRead('extension', 'x-mine')) {
      await rm(folder, { recursive: true, force: true })
      await lay(name, { id: 'x-mine', kind: 'icons', accepted: false, on: false })
      expect(shelfHoldsAs(root, 'x-mine', 'icons'), name).toBe(true)
      expect(shelfHoldsAs(root, 'x-mine', 'view'), name).toBe(false)
      expect(shelfHoldsAs(root, 'x-other', 'icons'), name).toBe(false)
    }
  })

  it('holds it by a state that is kept to put back, on either pile, and by nothing else that lies beside the states', async () => {
    await lay('.history/x-mine/000001700000000.txt', { id: 'x-mine', kind: 'icons' })
    await lay('.history/x-other/000001700000000.json', { id: 'x-other', kind: 'icons' })
    expect(shelfHoldsAs(root, 'x-mine', 'icons')).toBe(false)
    await lay('.history/x-mine/000001700000001.ahead.json', { id: 'x-mine', kind: 'icons' })
    expect(shelfHoldsAs(root, 'x-mine', 'icons')).toBe(true)
    await rm(path.join(folder, '.history/x-mine'), { recursive: true })
    await lay('.history/x-mine/000001700000002.json', { id: 'x-mine', kind: 'icons' })
    await lay('x-mine.superglass-ext.json', { id: 'x-mine', kind: 'view' })
    expect(shelfHoldsAs(root, 'x-mine', 'icons')).toBe(true)
    expect(shelfHoldsAs(root, 'x-mine', 'view')).toBe(true)
  })

  it('reads a file that begins with a byte order mark as the door of the shelf does: the mark is no part of what it says', async () => {
    const mark = String.fromCharCode(0xfeff)
    await lay('x-mine.superglass-ext.json', `${mark}${JSON.stringify({ id: 'x-mine', kind: 'icons' })}`)
    expect(shelfHoldsAs(root, 'x-mine', 'icons')).toBe(true)
    await rm(folder, { recursive: true, force: true })
    await lay('.history/x-mine/000001700000000.json', `${mark}${JSON.stringify({ id: 'x-mine', kind: 'icons' })}`)
    expect(shelfHoldsAs(root, 'x-mine', 'icons')).toBe(true)
    await rm(folder, { recursive: true, force: true })
    await lay('x-mine.superglass-ext.json', `${mark}${mark}${JSON.stringify({ id: 'x-mine', kind: 'icons' })}`)
    expect(shelfHoldsAs(root, 'x-mine', 'icons')).toBe(false)
  })

  it('passes over a file that is kept under another id, that is no JSON, that says no kind in a text, or that is no file', async () => {
    const own = Object.create(null) as Record<string, unknown>
    own.__proto__ = { id: 'x-mine', kind: 'icons' }
    const cases: Array<[string, unknown]> = [
      ['another id', { id: 'x-theirs', kind: 'icons' }],
      ['no JSON', '{ "id": "x-mine", "kind": "icons"'],
      ['a kind that is no text', { id: 'x-mine', kind: ['icons'] }],
      ['a list', [{ id: 'x-mine', kind: 'icons' }]],
      ['what it says under a name of every object', JSON.stringify(own)],
    ]
    for (const [what, held] of cases) {
      await rm(folder, { recursive: true, force: true })
      await lay('x-mine.superglass-ext.json', held)
      expect(shelfHoldsAs(root, 'x-mine', 'icons'), what).toBe(false)
    }
    await rm(folder, { recursive: true, force: true })
    await mkdir(path.join(folder, 'x-mine.superglass-ext.json'), { recursive: true })
    expect(shelfHoldsAs(root, 'x-mine', 'icons')).toBe(false)
  })

  it('asks no file for an id that is none: nothing of an id becomes a path', async () => {
    await lay('x-mine.superglass-ext.json', { id: 'x-mine', kind: 'icons' })
    await mkdir(path.join(root, 'elsewhere'), { recursive: true })
    await writeFile(path.join(root, 'elsewhere', 'x-mine.superglass-ext.json'), JSON.stringify({ id: '../elsewhere/x-mine', kind: 'icons' }))
    for (const id of ['../elsewhere/x-mine', 'mine', 'x-Mine', 'x-mine/..', '']) expect(shelfHoldsAs(root, id, 'icons'), id).toBe(false)
  })

  it('reads a file again when it was written again, and sees it gone', async () => {
    const file = await lay('x-mine.superglass-ext.json', { id: 'x-mine', kind: 'view', about: 'A view.' })
    expect(shelfHoldsAs(root, 'x-mine', 'icons')).toBe(false)
    await writeFile(file, JSON.stringify({ id: 'x-mine', kind: 'icons' }))
    await utimes(file, new Date(2030, 0, 1), new Date(2030, 0, 1))
    expect(shelfHoldsAs(root, 'x-mine', 'icons')).toBe(true)
    await rm(file)
    expect(shelfHoldsAs(root, 'x-mine', 'icons')).toBe(false)
  })
})
