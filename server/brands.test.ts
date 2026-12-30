import { existsSync, mkdirSync, mkdtempSync, readdirSync, readFileSync, rmSync, symlinkSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import path from 'node:path'
import { deflateSync } from 'node:zlib'
import { afterEach, beforeEach, describe, expect, it } from 'vitest'
import { sha256 } from '../src/files/sha256'
import { madeTtf, madeWoff } from '../src/files/testing/fontMade'
import { BRAND_LIMITS } from '../src/look/brandRead'
import { CRUMB, file, HEAVY_PICTURE, SPOKE } from '../src/look/testing/brandsMadeUp'
import { brandAt, brandFile, brandIds, brandsOf, folderStands, layBrand, layFont, MOST_BRANDS, removeBrandFile } from './brands'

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

describe('the font of a brand', () => {
  const file = (name: string): string => path.join(dir, 'brands', name)
  const give = (bytes: Uint8Array, cut: 'regular' | 'bold' = 'regular', replace = false) => layFont(dir, 'spoke', cut, bytes, undefined, replace)
  beforeEach(() => void layBrand(dir, 'spoke', SPOKE, false))

  it('lies beside it under a name made of its id, and the brand names it', () => {
    const [plain, bold] = [madeTtf(), madeTtf({ width: () => 610 })]
    expect(give(plain)).toMatchObject({ file: 'brands/spoke.regular.ttf', changed: true, brand: { font: { name: 'Kettle Sans', regular: 'spoke.regular.ttf', cuts: { regular: { hash: sha256(plain) } } } } })
    expect(give(bold, 'bold')).toMatchObject({ file: 'brands/spoke.bold.ttf', changed: true })
    expect(new Uint8Array(readFileSync(file('spoke.regular.ttf')))).toEqual(plain)
    expect(JSON.parse(readFileSync(at('spoke'), 'utf8'))).toEqual({ ...SPOKE, font: { name: 'Kettle Sans', regular: 'spoke.regular.ttf', bold: 'spoke.bold.ttf' } })
    const found = brandsOf(dir).named('spoke')
    expect(found && 'brand' in found && found.brand.font?.cuts?.bold?.widths).toEqual([[0x20, Array.from({ length: 95 }, () => 610)]])
  })

  it('gives way to another only where that is said, and the same one twice is no change', () => {
    give(madeTtf())
    expect(give(madeTtf())).toMatchObject({ changed: false })
    for (const other of [madeTtf({ width: () => 610 }), madeWoff(deflateSync)]) expect(give(other)).toEqual({ refused: 'stands' })
    expect(new Uint8Array(readFileSync(file('spoke.regular.ttf')))).toEqual(madeTtf())
    expect(give(madeWoff(deflateSync, { family: 'Spoke Sans' }), 'regular', true)).toMatchObject({ changed: true, brand: { font: { name: 'Spoke Sans', regular: 'spoke.regular.woff' } } })
  })

  it('given to a brand with more pictures than are judged in one go takes none of them away', () => {
    const pictures = { p1: HEAVY_PICTURE, p2: HEAVY_PICTURE, p3: HEAVY_PICTURE, logo: HEAVY_PICTURE }
    writeFileSync(at('spoke'), JSON.stringify({ ...SPOKE, pictures }))
    expect(give(madeTtf())).toMatchObject({ changed: true })
    expect(JSON.parse(readFileSync(at('spoke'), 'utf8')).pictures).toEqual(pictures)
  })

  it('that is refused leaves the folder as it was', () => {
    const before = readdirSync(path.join(dir, 'brands'))
    expect(give(madeTtf({ allows: 2 }))).toEqual({ faults: [expect.stringContaining('fsType 2')] })
    expect(give(madeTtf(), 'bold')).toEqual({ refused: 'regular' })
    expect(give(madeTtf({ family: ' ' }))).toEqual({ refused: 'name' })
    expect(layFont(dir, 'crumb', 'regular', madeTtf(), undefined, true)).toEqual({ refused: 'none' })
    expect(readdirSync(path.join(dir, 'brands'))).toEqual(before)
    expect(JSON.parse(readFileSync(at('spoke'), 'utf8'))).toEqual(SPOKE)
  })

  it('is read where it lies by its brand: one that is not there is said, and one that is no font keeps the brand out', () => {
    const named = { ...SPOKE, font: { name: 'Kettle Sans', regular: 'KettleSans.ttf' } }
    expect(layBrand(dir, 'spoke', named, true)).toMatchObject({ absent: [expect.stringContaining('KettleSans.ttf does not lie in the folder "brands"')] })
    writeFileSync(file('KettleSans.ttf'), madeTtf({ allows: 2 }))
    expect(layBrand(dir, 'spoke', named, true)).toEqual({ faults: [expect.stringContaining('may not be put into files')] })
    writeFileSync(file('KettleSans.ttf'), madeTtf())
    expect(layBrand(dir, 'spoke', named, true)).toMatchObject({ absent: [], brand: { font: { cuts: { regular: { hash: sha256(madeTtf()) } } } } })
  })

  it('is not read through a link, nor written through one', () => {
    const outside = path.join(root, 'outside.ttf')
    writeFileSync(outside, madeTtf())
    symlinkSync(outside, file('spoke.regular.ttf'))
    expect(layBrand(dir, 'spoke', { ...SPOKE, font: { name: 'Kettle Sans', regular: 'spoke.regular.ttf' } }, true)).toMatchObject({ absent: [expect.stringContaining('spoke.regular.ttf')] })
    expect(give(madeTtf({ width: () => 610 }))).toEqual({ refused: 'stands' })
    expect(give(madeTtf({ width: () => 610 }), 'regular', true)).toMatchObject({ changed: true })
    expect(new Uint8Array(readFileSync(outside))).toEqual(madeTtf())
  })
})
