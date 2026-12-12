import fs from 'node:fs'
import { tmpdir } from 'node:os'
import path from 'node:path'
import { afterAll, beforeAll, describe, expect, it } from 'vitest'
import { PACK_LIMITS } from '../../src/extend/packs/manifest'
import { entriesOfFolder } from './folder'
import { lay, opened, readsEverything, SVG } from './testing/laid'

let root: string

beforeAll(() => {
  root = fs.mkdtempSync(path.join(tmpdir(), 'pack-folder-'))
})

afterAll(() => {
  fs.rmSync(root, { recursive: true, force: true })
})

const said = (folder: string): unknown[] => entriesOfFolder(folder).entries.map(({ path: inPack, kind, bytes }) => [inPack, kind, bytes])

describe('what a folder of this computer holds for the judge of a pack', () => {
  it('lists the top, then "icons", then "shapes", each name by what it is and its bytes, and hands every other folder back by its name', () => {
    const folder = lay(path.join(root, 'whole'), {
      'superglass-pack.json': '{}',
      'README.md': 'a page',
      icons: { 'b.svg': SVG, 'a.svg': 7 },
      shapes: { 'router.json': '{"name":"Router"}' },
      examples: { 'one.json': '{}', icons: { 'deep.svg': SVG } },
      docs: {},
    })
    const held = entriesOfFolder(folder)
    expect(said(folder)).toEqual([
      ['README.md', 'file', 6],
      ['superglass-pack.json', 'file', 2],
      ['icons/a.svg', 'file', 7],
      ['icons/b.svg', 'file', SVG.length],
      ['shapes/router.json', 'file', 17],
    ])
    expect(held.folders).toEqual([
      { name: 'docs', file: path.join(folder, 'docs') },
      { name: 'examples', file: path.join(folder, 'examples') },
    ])
    expect(held.entries.map((entry) => entry.file)).toEqual(['README.md', 'superglass-pack.json', path.join('icons', 'a.svg'), path.join('icons', 'b.svg'), path.join('shapes', 'router.json')].map((file) => path.join(folder, file)))
    expect({ unlisted: held.unlisted, cut: held.cut }).toEqual({ unlisted: false, cut: false })
  })

  it.skipIf(process.platform === 'win32')('tells a link, a pipe and a folder inside "icons" by what each is, follows none and opens no file', { timeout: 5_000 }, () => {
    const elsewhere = lay(path.join(root, 'elsewhere'), { icons: { 'far.svg': SVG }, 'far.svg': SVG })
    const folder = lay(path.join(root, 'hostile'), {
      'superglass-pack.json': 'fifo',
      'link.svg': { link: path.join(elsewhere, 'far.svg') },
      icons: { 'pipe.svg': 'fifo', 'link.svg': { link: path.join(elsewhere, 'far.svg') }, inside: { 'deep.svg': SVG }, 'nowhere.svg': { link: path.join(root, 'not-there') } },
      shapes: { link: path.join(elsewhere, 'icons') },
    })
    let entries: unknown[] = []
    const files = opened(() => (entries = said(folder)))
    expect(entries).toEqual([
      ['link.svg', 'link', null],
      ['shapes', 'link', null],
      ['superglass-pack.json', 'other', null],
      ['icons/inside', 'other', null],
      ['icons/link.svg', 'link', null],
      ['icons/nowhere.svg', 'link', null],
      ['icons/pipe.svg', 'other', null],
    ])
    expect(files).toEqual([])
  })

  it('looks at no more names of a folder than the reader of a pack does, and says that it stopped', () => {
    const names = Object.fromEntries(Array.from({ length: PACK_LIMITS.names + 1 }, (_, at) => [`i${at}.svg`, '']))
    const held = entriesOfFolder(lay(path.join(root, 'many'), { icons: names }))
    expect(held.entries).toHaveLength(PACK_LIMITS.names)
    expect(held.cut).toBe(true)
  })

  it.skipIf(readsEverything)('says a folder that cannot be listed: the folder itself, and "icons" as one name that is no file', () => {
    const folder = lay(path.join(root, 'closed'), { icons: { 'a.svg': SVG }, shut: { icons: {} } })
    fs.chmodSync(path.join(folder, 'icons'), 0o000)
    fs.chmodSync(path.join(folder, 'shut'), 0o000)
    try {
      expect(said(folder)).toEqual([['icons', 'other', null]])
      expect(entriesOfFolder(path.join(folder, 'shut'))).toEqual({ entries: [], folders: [], unlisted: true, cut: false, cutAtTop: false })
    } finally {
      fs.chmodSync(path.join(folder, 'icons'), 0o700)
      fs.chmodSync(path.join(folder, 'shut'), 0o700)
    }
  })
})
