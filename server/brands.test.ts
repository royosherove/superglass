import { existsSync, mkdirSync, mkdtempSync, readdirSync, readFileSync, rmSync, symlinkSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import path from 'node:path'
import { afterEach, beforeEach, describe, expect, it } from 'vitest'
import { BRAND_LIMITS } from '../src/look/brandRead'
import { CRUMB, file, SPOKE } from '../src/look/testing/brandsMadeUp'
import { brandAt, brandFile, brandIds, brandsOf, folderStands, layBrand, MOST_BRANDS, removeBrandFile } from './brands'

let root: string
let dir: string
beforeEach(() => {
  root = mkdtempSync(path.join(tmpdir(), 'brands-'))
  dir = path.join(root, 'workspace')
  mkdirSync(dir)
})
afterEach(() => rmSync(root, { recursive: true, force: true }))

/** The name of a brand's file in its folder. */
const named = (id: string): string => path.basename(brandFile(id))
const at = (id: string): string => path.join(dir, brandFile(id))

describe('the brands of a workspace', () => {
  it('are files of the folder "brands": laid, listed by id, read back and removed', () => {
    expect([brandIds(dir), folderStands(dir)]).toEqual([{ ids: [], more: false }, 'none'])
    expect(layBrand(dir, 'spoke', SPOKE, false)).toMatchObject({ replaced: false, changed: true })
    layBrand(dir, 'crumb', CRUMB, false)
    expect(readdirSync(path.join(dir, 'brands')).sort()).toEqual([named('crumb'), named('spoke')])
    expect(brandIds(dir).ids).toEqual(['crumb', 'spoke'])
    expect(brandAt(dir, 'crumb')).toMatchObject({ written: CRUMB })
    expect([removeBrandFile(dir, 'crumb'), removeBrandFile(dir, 'crumb'), brandAt(dir, 'crumb')]).toEqual([true, false, null])
  })

  it('keep the words that they were written with: a rule goes on naming its colour', () => {
    layBrand(dir, 'crumb', CRUMB, false)
    expect(JSON.parse(readFileSync(at('crumb'), 'utf8'))).toEqual(CRUMB)
  })

  it('one that stands is replaced only where that is said', () => {
    layBrand(dir, 'crumb', CRUMB, false)
    const before = readFileSync(at('crumb'), 'utf8')
    expect(layBrand(dir, 'crumb', SPOKE, false)).toEqual({ refused: 'stands' })
    expect(readFileSync(at('crumb'), 'utf8')).toBe(before)
    expect(layBrand(dir, 'crumb', CRUMB, true)).toMatchObject({ replaced: true, changed: false })
    expect(layBrand(dir, 'crumb', SPOKE, true)).toMatchObject({ replaced: true, changed: true })
  })

  it('one with a fault makes no file and no folder', () => {
    expect(layBrand(dir, 'crumb', { ...CRUMB, shapes: [{ where: {}, style: { fill: 'plumm' } }] }, false)).toHaveProperty('faults')
    expect(existsSync(path.join(dir, 'brands'))).toBe(false)
  })

  it('a file that somebody wrote is read by the reader of brands, and what is wrong with it is said', () => {
    mkdirSync(path.join(dir, 'brands'))
    writeFileSync(at('torn'), '{')
    writeFileSync(at('large'), ' '.repeat(BRAND_LIMITS.bytes + 1))
    expect(brandAt(dir, 'torn')).toHaveProperty('unreadable')
    expect(brandAt(dir, 'large')).toHaveProperty('unreadable')
    writeFileSync(at('ahead'), JSON.stringify(file({ shapes: [{ where: { concept: 'bread-slicer' }, style: { bold: true } }, { where: {}, style: { italic: true } }] })))
    expect(brandAt(dir, 'ahead')).toMatchObject({ brand: { shapes: [{ style: { italic: true } }] }, left: [{ concept: 'bread-slicer' }] })
  })

  it('an id that is no plain id names no file, and a file of such a name is no brand', () => {
    for (const id of ['../crumb', 'a/b', '..', '', 'Crumb', `a${String.fromCodePoint(0)}`]) {
      expect(brandAt(dir, id)).toBeNull()
      expect(() => layBrand(dir, id, CRUMB, true)).toThrow()
      expect(() => removeBrandFile(dir, id)).toThrow()
    }
    mkdirSync(path.join(dir, 'brands'))
    writeFileSync(path.join(dir, 'brands', named('crumb').replace('crumb', 'Crumb Two')), JSON.stringify(CRUMB))
    writeFileSync(path.join(dir, 'brands', 'notes.txt'), 'x')
    expect(brandIds(dir).ids).toEqual([])
  })

  it('no link is followed: neither one that stands for the folder nor one in it', () => {
    const outside = path.join(root, 'outside')
    mkdirSync(outside)
    const kept = path.join(outside, named('crumb'))
    writeFileSync(kept, JSON.stringify(CRUMB))
    symlinkSync(outside, path.join(dir, 'brands'))
    expect([folderStands(dir), brandIds(dir).ids, brandAt(dir, 'crumb'), removeBrandFile(dir, 'crumb')]).toEqual(['other', [], null, false])
    expect(layBrand(dir, 'spoke', SPOKE, true)).toEqual({ refused: 'folder' })
    expect(readdirSync(outside)).toEqual([named('crumb')])

    const second = path.join(root, 'second')
    mkdirSync(path.join(second, 'brands'), { recursive: true })
    symlinkSync(kept, path.join(second, brandFile('crumb')))
    expect(brandAt(second, 'crumb')).toHaveProperty('unreadable')
    expect(removeBrandFile(second, 'crumb')).toBe('other')
    layBrand(second, 'crumb', SPOKE, true)
    expect(JSON.parse(readFileSync(kept, 'utf8'))).toEqual(CRUMB)
  })

  it('a workspace keeps so many and no more', () => {
    mkdirSync(path.join(dir, 'brands'))
    for (let n = 0; n < MOST_BRANDS; n++) writeFileSync(at(`b${n}`), '{}')
    expect(layBrand(dir, 'crumb', CRUMB, false)).toEqual({ refused: 'full' })
    expect(layBrand(dir, 'b7', CRUMB, true)).toMatchObject({ replaced: true })
  })

  it('a batch reads a brand once, however often it names it', () => {
    layBrand(dir, 'crumb', CRUMB, false)
    const door = brandsOf(dir)
    const first = door.named('crumb')
    removeBrandFile(dir, 'crumb')
    expect(door.named('crumb')).toBe(first)
    expect(brandsOf(dir).named('crumb')).toBeNull()
  })
})
