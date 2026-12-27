import fs from 'node:fs'
import { tmpdir } from 'node:os'
import path from 'node:path'
import { afterAll, beforeAll, describe, expect, it } from 'vitest'
import { bytesOf, entriesOf, heldFolder } from '../packs'
import type { HeldFolder } from '../packs'
import { foldersOpened, lay, readsEverything, seenIn } from './testing/laid'

/**
 * One holding of a folder for a reading of several steps: the folder is opened one time under its own name, a
 * folder inside is opened one time through it, and what is listed and read through the holding is of the folder
 * that was opened, whatever stands under its name afterwards. Every folder that is opened is closed.
 */

let root: string
let made = 0

beforeAll(() => {
  root = fs.mkdtempSync(path.join(tmpdir(), 'glazing-held-'))
})

afterAll(() => {
  fs.rmSync(root, { recursive: true, force: true })
})

const fresh = (): string => {
  made += 1
  return path.join(root, `case-${made}`)
}

/** A folder "kiln" with one note and a folder "racks" of two, and beside it a folder "other" of the same names and other words. */
const kiln = (): { folder: string; other: string } => {
  const at = fresh()
  const folder = lay(path.join(at, 'kiln'), { 'note.txt': 'fired at noon', racks: { 'top.txt': 'three bowls', 'low.txt': 'one jug' } })
  const other = lay(path.join(at, 'other'), { 'note.txt': 'never fired', racks: { 'top.txt': 'nine cups', 'low.txt': 'two lids' } })
  return { folder, other }
}

const held = (folder: string, heldOpen?: string | null): HeldFolder => {
  const answer = heldFolder(folder, heldOpen)
  if ('not' in answer) throw new Error(`not held: ${answer.not}`)
  return answer
}

const textAt = (through: string, name: string): string | undefined => bytesOf(path.join(through, name), 100)?.toString()

/** Lays the folder `other` under the name of `folder`, which is put aside. */
const swap = (folder: string, other: string): void => {
  fs.renameSync(folder, `${folder}-aside`)
  fs.renameSync(other, folder)
}

describe('a folder that is held for a reading of several steps', () => {
  it('is opened one time under its own name, as a folder alone, and listed and read through that opening', () => {
    const { folder } = kiln()
    let names: string[] = []
    let note: string | undefined
    const seen = seenIn(() => {
      const kept = held(folder)
      names = entriesOf(kept.through).entries.map(({ name }) => name)
      note = textAt(kept.through, 'note.txt')
      kept.close()
    })
    expect(names).toEqual(['note.txt', 'racks'])
    expect(note).toBe('fired at noon')
    expect(foldersOpened(seen.opened).map(({ file }) => file)).toEqual([folder])
    expect(seen.opened.filter(({ file }) => file.startsWith(folder))).toHaveLength(1)
    expect(seen.listed.filter((file) => file.startsWith(folder))).toEqual([])
    expect(seen.closed).toBe(seen.opened.length)
  })

  it('reads the folder that it opened where another folder is laid under its name afterwards', () => {
    const { folder, other } = kiln()
    const kept = held(folder)
    swap(folder, other)
    expect(textAt(kept.through, 'note.txt')).toBe('fired at noon')
    const racks = kept.enter('racks')
    expect('not' in racks ? racks.not : textAt(racks.through, 'top.txt')).toBe('three bowls')
    expect(kept.stayed()).toBe(false)
    kept.close()
  })

  it('opens a folder inside one time, through itself, and reads it where another folder is laid under either name', () => {
    const { folder, other } = kiln()
    const kept = held(folder)
    const seen = seenIn(() => kept.enter('racks'))
    expect(foldersOpened(seen.opened).map(({ file }) => file)).toEqual([path.join(kept.through, 'racks')])
    const racks = kept.enter('racks')
    if ('not' in racks) throw new Error(racks.not)
    expect(racks.stayed()).toBe(true)
    fs.renameSync(path.join(folder, 'racks'), path.join(folder, 'racks-aside'))
    fs.renameSync(path.join(other, 'racks'), path.join(folder, 'racks'))
    expect(entriesOf(racks.through).entries.map(({ name }) => name)).toEqual(['low.txt', 'top.txt'])
    expect(textAt(racks.through, 'low.txt')).toBe('one jug')
    expect(racks.stayed()).toBe(false)
    kept.close()
  })

  it('says a folder at rest stayed, itself and a folder inside', () => {
    const { folder } = kiln()
    const kept = held(folder)
    const racks = kept.enter('racks')
    expect(kept.stayed()).toBe(true)
    expect('not' in racks ? false : racks.stayed()).toBe(true)
    kept.close()
  })

  it.each([
    ['nothing', 'missing', (file: string) => fs.renameSync(file, `${file}-aside`)],
    ['a link to a folder', 'link', (file: string) => (fs.renameSync(file, `${file}-aside`), fs.symlinkSync(`${file}-aside`, file))],
    ['a file', 'file', (file: string) => (fs.renameSync(file, `${file}-aside`), fs.writeFileSync(file, 'no folder'))],
  ])('holds nothing where %s stands under the name, of the folder and of a folder inside, and says which', (_what, not, put) => {
    const { folder, other } = kiln()
    put(path.join(folder, 'racks'))
    const kept = held(folder)
    const seen = seenIn(() => expect(kept.enter('racks')).toEqual({ not }))
    expect(seen.closed).toBe(seen.opened.length)
    kept.close()
    put(other)
    const top = seenIn(() => expect(heldFolder(other)).toEqual({ not }))
    expect(top.closed).toBe(top.opened.length)
  })

  it.skipIf(readsEverything)('says shut of a folder that this user may not open', () => {
    const { folder } = kiln()
    fs.chmodSync(path.join(folder, 'racks'), 0o000)
    const kept = held(folder)
    expect(kept.enter('racks')).toEqual({ not: 'shut' })
    kept.close()
    fs.chmodSync(path.join(folder, 'racks'), 0o700)
    fs.chmodSync(folder, 0o000)
    expect(heldFolder(folder)).toEqual({ not: 'shut' })
    fs.chmodSync(folder, 0o700)
  })

  it('lets the folder go with every folder inside: as many closings as openings, and a second closing does nothing', () => {
    const { folder } = kiln()
    let kept: HeldFolder | undefined
    const seen = seenIn(() => {
      kept = held(folder)
      kept.enter('racks')
      kept.enter('racks')
      kept.close()
      kept.close()
    })
    expect(seen.opened).toHaveLength(3)
    expect(seen.closed).toBe(3)
    expect(kept?.held()).toBe(false)
    expect(kept?.stayed()).toBe(false)
    expect(kept?.enter('racks')).toEqual({ not: 'moved' })
  })

  it('lets a folder inside go alone, and the folder around it stays held', () => {
    const { folder } = kiln()
    const kept = held(folder)
    const racks = kept.enter('racks')
    if ('not' in racks) throw new Error(racks.not)
    const seen = seenIn(() => racks.close())
    expect(seen.closed).toBe(1)
    expect(racks.held()).toBe(false)
    expect(kept.held()).toBe(true)
    expect(textAt(kept.through, 'note.txt')).toBe('fired at noon')
    const after = seenIn(() => kept.close())
    expect(after.closed).toBe(1)
  })
})

describe('a folder that is held on a system that names nothing that a process holds open', () => {
  it('opens nothing and reaches the folder and a folder inside by their names', () => {
    const { folder } = kiln()
    const seen = seenIn(() => {
      const kept = held(folder, null)
      const racks = kept.enter('racks')
      expect(kept.through).toBe(folder)
      expect('not' in racks ? racks.not : racks.through).toBe(path.join(folder, 'racks'))
      kept.close()
    })
    expect(seen.opened).toEqual([])
    expect(seen.closed).toBe(0)
  })

  it('says that a folder did not stay where another folder is laid under its name or under the name of the folder around it', () => {
    const { folder, other } = kiln()
    const kept = held(folder, null)
    const racks = kept.enter('racks')
    if ('not' in racks) throw new Error(racks.not)
    expect(racks.stayed()).toBe(true)
    swap(folder, other)
    expect(kept.stayed()).toBe(false)
    expect(racks.stayed()).toBe(false)
  })

  it.each([
    ['a link to a folder', 'link', (file: string) => (fs.renameSync(file, `${file}-aside`), fs.symlinkSync(`${file}-aside`, file))],
    ['a file', 'file', (file: string) => (fs.renameSync(file, `${file}-aside`), fs.writeFileSync(file, 'no folder'))],
  ])('holds nothing where %s stands under the name', (_what, not, put) => {
    const { folder } = kiln()
    put(folder)
    expect(heldFolder(folder, null)).toEqual({ not })
  })
})
