import { mkdtemp, writeFile, mkdir } from 'node:fs/promises'
import { tmpdir } from 'node:os'
import path from 'node:path'
import { createHash } from 'node:crypto'
import { beforeAll, describe, expect, it } from 'vitest'
import { createFromOps } from '../src/api/ops'
import { madeTtf } from '../src/files/testing/fontMade'
import { BRAND_FORMAT, BRAND_VERSION } from '../src/look/brandRead'
import { fontSaid } from '../src/look/testing/fontsMadeUp'
import type { ArchDocument } from '../src/model/types'
import { brandFontOut } from './brandFontOut'
import { brandFile } from './brands'
import { Exporter } from './render'

/** A folder whose brand has a font, and a drawing that wears it; the same drawing where no brand has it. */
let dir: string
let worn: ArchDocument
const plain = createFromOps('Bakery', [{ op: 'addShape', id: 'oven', kind: 'box', label: 'Bread oven', position: { x: 0, z: 0 } }]).doc

beforeAll(async () => {
  dir = await mkdtemp(path.join(tmpdir(), 'brand-font-out-'))
  await mkdir(path.join(dir, 'brands'))
  const file = madeTtf()
  await writeFile(path.join(dir, 'brands', 'crumb.regular.ttf'), file)
  await writeFile(path.join(dir, brandFile('crumb')), JSON.stringify({ format: BRAND_FORMAT, version: BRAND_VERSION, name: 'Crumb & Kettle', font: { name: 'Kettle Sans', regular: 'crumb.regular.ttf' } }))
  const font = fontSaid(550)
  font.cuts!.regular!.hash = createHash('sha256').update(file).digest('hex')
  worn = { ...plain, settings: { ...plain.settings, brand: { name: 'Crumb & Kettle', font } } }
})

describe('an export of a drawing whose brand has a font', () => {
  it('has the font inside an SVG that the server makes, and says so', async () => {
    const { bytes, said } = await new Exporter({ appUrl: () => null, files: dir }).export(worn, 'svg')
    expect(Buffer.from(bytes).toString()).toMatch(/@font-face\{font-family:"?(?:&quot;)?brand-/)
    expect(said).toBe('The file holds the letters of the font "Kettle Sans" that it uses.')
  })

  it('is in the usual font where no brand here has the file, and says so', async () => {
    const { bytes, said } = await new Exporter({ appUrl: () => null }).export(worn, 'svg')
    expect(Buffer.from(bytes).toString()).not.toContain('font/ttf')
    expect(said).toBe('The font "Kettle Sans" of the brand is not here, or may not be put into files: the words of the file are in the usual font.')
  })

  it('takes the font of the folder that it is told of', async () => {
    const { bytes } = await new Exporter({ appUrl: () => null, fontsOf: () => dir }).export(worn, 'svg')
    expect(Buffer.from(bytes).toString()).toContain('data:font/ttf;base64,')
  })

  it('says of a 3D model that its words are in the usual font', async () => {
    expect(await brandFontOut(worn, 'glb', dir)).toBe('The words of a 3D model are in the usual font, not in the font "Kettle Sans" of the brand.')
  })

  it('says that a PDF holds the font, and nothing of a picture or of a file that was asked to carry none', async () => {
    expect(await brandFontOut(worn, 'pdf', dir)).toBe('The file holds the letters of the font "Kettle Sans" that it uses.')
    expect(await Promise.all([brandFontOut(worn, 'png', dir), brandFontOut(worn, 'svg', dir, false)])).toEqual([undefined, undefined])
  })

  it('has the usual font where the drawing says letters that the font lacks', async () => {
    const claims = structuredClone(worn)
    claims.settings.brand!.font!.cuts!.regular!.widths.push([0xe9, [550]])
    const { bytes, said } = await new Exporter({ appUrl: () => null, files: dir }).export(claims, 'svg')
    expect(Buffer.from(bytes).toString()).not.toContain('font/ttf')
    expect(said).toContain('the words of the file are in the usual font')
  })

  it('says nothing of slides, of a file of the drawing itself, and of a drawing in no brand font', async () => {
    expect(await Promise.all(['pptx', 'json'].map((format) => brandFontOut(worn, format, undefined)))).toEqual([undefined, undefined])
    expect(await Promise.all(['svg', 'glb', 'pdf'].map((format) => brandFontOut(plain, format, undefined)))).toEqual([undefined, undefined, undefined])
  })
})
