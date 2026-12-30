// @vitest-environment jsdom
import { describe, expect, it } from 'vitest'
import { createFromOps } from '../api/ops'
import { inflateSync } from 'node:zlib'
import { fontAnew } from '../files/fontAnew'
import { readFont } from '../files/fontRead'
import { madeTtf } from '../files/testing/fontMade'
import { fileMade, fontSaid, inFont, typeSaid } from '../look/testing/fontsMadeUp'
import type { ArchDocument } from '../model/types'
import { brandFamily, cutsUsed, hasAllOf, inBrand, measureIn } from './brandInFiles'
import { brandFilesOf, lettersOfText } from '../look/brandFiles'
import type { BrandFiles } from '../look/brandFiles'
import { buildFlatDiagram } from './flat/build'
import { dataUrlBytes } from './flat/fonts'
import { buildPdf } from './pdf'
import { loadSvgFonts, renderSvg } from './svg'
import { measureText } from './text'

const WIDTH = 700
const type = typeSaid(fontSaid(WIDTH))
const unpack = (packed: Uint8Array): Uint8Array => inflateSync(packed)
const made = (cut: 'regular' | 'bold'): Uint8Array => {
  const font = fontAnew(madeTtf({ width: () => WIDTH }), unpack, { name: `made-${cut}`, cut })
  if ('refusal' in font) throw new Error(font.refusal)
  return font
}
const files: BrandFiles = { type, regular: made('regular'), bold: made('bold') }

const bakery = (label = 'Bread oven', style = {}): ArchDocument =>
  createFromOps('Bakery', [
    { op: 'addShape', id: 'oven', kind: 'box', label, style, position: { x: 0, z: 0 } },
    { op: 'addShape', id: 'till', kind: 'box', label: 'Till', position: { x: 400, z: 0 } },
    { op: 'connect', id: 'loaves', from: 'oven', to: 'till', label: 'warm loaves' },
  ]).doc
const worn = (label?: string, style?: object): ArchDocument => inFont(bakery(label, style), fontSaid(WIDTH))
const svgOf = async (doc: ArchDocument, brandFiles: BrandFiles | null, embedFont = true): Promise<string> => (await loadSvgFonts(), renderSvg(doc, { embedFont, brandFiles }).svg)
/** The faces that a file carries, as `family weight`. */
const facesIn = (svg: string): string[] => [...svg.matchAll(/@font-face\{font-family:(?:"|&quot;)([^"&]+)(?:"|&quot;);font-style:(\w+);font-weight:(\d+)/g)].map(([, family, , weight]) => `${family} ${weight}`)
/** How many letters a .ttf has, the one for a letter that it has not among them. */
function lettersIn(font: Uint8Array): number {
  const view = new DataView(font.buffer, font.byteOffset, font.byteLength)
  for (let entry = 12; entry < 12 + view.getUint16(4) * 16; entry += 16) if (String.fromCharCode(...font.subarray(entry, entry + 4)) === 'maxp') return view.getUint16(view.getUint32(entry + 8) + 4)
  throw new Error('No font.')
}
const differentIn = (words: string): number => new Set(words).size + 1

describe('words in the font of a brand, in a file', () => {
  it('are measured by the widths that the drawing keeps, and a letter it does not keep by the usual font', () => {
    expect(measureIn(type)('Bread', 10, false, false)).toBeCloseTo(35, 9)
    expect(measureIn(type)('é', 10, false, false)).toBeCloseTo(measureText('é', 10), 9)
    expect([hasAllOf(type, 'Bread\noven'), hasAllOf(type, 'Café')]).toEqual([true, false])
  })

  it('name the font by what it is, then by its name, then the usual one; a name that is no plain name is left out', () => {
    expect(brandFamily(type)).toMatch(/^'brand-[0-9a-f]{16}', 'Kettle Sans', 'Barlow Semi Condensed'/)
    const odd = typeSaid({ ...fontSaid(WIDTH), name: `Kettle${String.fromCharCode(39, 59)}Sans` })
    expect(brandFamily(odd)).toMatch(/^'brand-[0-9a-f]{16}', 'Barlow Semi Condensed'/)
  })

  it('stand at the names and at the connectors, and not where a style says the monospace font', () => {
    expect(inBrand(buildFlatDiagram(worn())).map(({ text }) => text).sort()).toEqual(['Bread oven', 'Till', 'warm loaves'])
    expect(inBrand(buildFlatDiagram(worn('bake', { font: 'mono' }))).map(({ text }) => text).sort()).toEqual(['Till', 'warm loaves'])
    expect(inBrand(buildFlatDiagram(bakery()))).toEqual([])
    expect(inBrand(buildFlatDiagram(worn(), { usualFont: true }))).toEqual([])
  })

  it('bring the letters that they use and no other', () => {
    const cuts = cutsUsed(files, inBrand(buildFlatDiagram(worn())))
    expect(Object.keys(cuts)).toEqual(['regular'])
    expect(lettersIn(cuts.regular!)).toBe(differentIn('Bread ovenTillwarm loaves'))
    expect(cuts.regular!.length).toBeLessThan(files.regular.length / 2)
  })
})

describe('the files of a font for a drawing', () => {
  it('are none where the font lacks a letter that the drawing says it has, and the words stand in the usual font', async () => {
    const few = fileMade('Bread')
    expect(await brandFilesOf(worn(), () => few)).toBeNull()
    expect(await brandFilesOf(worn(), () => fileMade())).toMatchObject({ type: { name: 'Kettle Sans' } })
    expect(facesIn(await svgOf(worn(), await brandFilesOf(worn(), () => few)))).toEqual(['Barlow Semi Condensed 700', 'Barlow Semi Condensed 500'])
  })
})

describe('an SVG of a drawing whose brand has a font', () => {
  it('carries that font, and no cut of the usual one where every letter stands in it', async () => {
    const svg = await svgOf(worn(), files)
    expect(facesIn(svg)).toEqual([`${type.short} 500`])
    expect(svg).toContain(`<text text-anchor="middle" font-family="${brandFamily(type)}"`)
    const [, data] = /src:url\((data:font\/ttf;base64,[^)]+)\)/.exec(svg)!
    expect(lettersIn(dataUrlBytes(data))).toBe(differentIn('Bread ovenTillwarm loaves'))
  })

  it('carries the usual font too for a letter that the brand has not', async () => {
    expect(facesIn(await svgOf(worn('Café'), files))).toEqual(['Barlow Semi Condensed 700', `${type.short} 500`])
  })

  it('carries the usual font where the file is not to be had, and breaks the lines in the same places', async () => {
    const [here, gone] = [await svgOf(worn('Bread and butter and buns'), files), await svgOf(worn('Bread and butter and buns'), null)]
    expect(facesIn(gone)).toEqual(['Barlow Semi Condensed 700', 'Barlow Semi Condensed 500'])
    const lines = (svg: string): string[] => [...svg.matchAll(/<tspan[^>]*>([^<]+)</g)].map(([, line]) => line)
    expect(lines(gone)).toEqual(lines(here))
    expect(lines(here).length).toBeGreaterThan(3)
  })

  it('carries no font where none is wanted', async () => {
    expect(facesIn(await svgOf(worn(), files, false))).toEqual([])
  })

  it('says nothing of a brand font where the drawing has none', async () => {
    const svg = await svgOf(bakery(), null)
    expect(svg).not.toContain('brand-')
    expect(svg).toBe(await svgOf(bakery(), files))
  })
})

describe('a PDF of a drawing whose brand has a font', () => {
  const pdfOf = async (doc: ArchDocument): Promise<string> => {
    const pdf = await buildPdf(doc)
    return new Promise((resolve) => {
      const reader = new FileReader()
      reader.onload = () => resolve(String(reader.result))
      reader.readAsBinaryString(pdf)
    })
  }
  const asked: string[] = []
  const answers = (font: Uint8Array | null) => {
    asked.length = 0
    globalThis.fetch = async (url) => (asked.push(String(url)), font ? new Response(new Uint8Array(font), { headers: { 'content-type': 'font/ttf' } }) : new Response('{}', { status: 404 }))
  }

  it('carries it beside the usual font of its titles, asked for by its hash', async () => {
    answers(files.regular)
    const pdf = await pdfOf(worn())
    expect(new Set(asked)).toEqual(new Set([`/api/fonts/${type.regular}`]))
    expect(pdf).toContain('/BaseFont /KettleSans-Regular-OfBrand')
  })

  it('carries the usual font alone where the file is not to be had, and asks for none without a brand font', async () => {
    answers(null)
    expect(await pdfOf(worn())).not.toContain('OfBrand')
    asked.length = 0
    expect(await pdfOf(bakery())).not.toContain('OfBrand')
    expect(asked).toEqual([])
  })
})

describe('the font for a page that asks no server', () => {
  it('has the letters of the drawing, each cut by the hash of its file, and one cut for a brand without a bold one', () => {
    const held = lettersOfText(files, 'Bread')
    expect(Object.keys(held)).toEqual([type.regular])
    expect(lettersIn(new Uint8Array(Buffer.from(held[type.regular], 'base64')))).toBe(differentIn('Bread'))
    const two = typeSaid(fontSaid(WIDTH, 800))
    expect(Object.keys(lettersOfText({ ...files, type: two }, 'Bread'))).toEqual([two.regular, two.bold])
  })

  it('is asked of whoever has it, and is none where that has it not', async () => {
    const hashes: string[] = []
    expect(await brandFilesOf(worn(), (hash) => (hashes.push(hash), files.regular))).toMatchObject({ type })
    expect(new Set(hashes)).toEqual(new Set([type.regular]))
    expect(await brandFilesOf(worn(), () => null)).toBeNull()
    expect(await brandFilesOf(bakery(), () => files.regular)).toBeNull()
    expect('refusal' in readFont(files.regular, unpack)).toBe(false)
  })
})
