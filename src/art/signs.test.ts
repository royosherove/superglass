import { existsSync, readFileSync } from 'node:fs'
import { fileURLToPath, pathToFileURL } from 'node:url'
import { describe, expect, it } from 'vitest'
import { glyphNodes } from '../glyphs'
import { drawableConcepts, signNodes } from './grammar'
import { SIGN_GLYPHS } from './signGlyphs'
import signs from './signs.json'
import { KEPT } from './testing/setSizes'

/**
 * The table of signs every generated set shares (./signs.json: it was scripts/themes/glyphs.json), and the
 * signs the app's own glyph set has
 * no drawing for (./signGlyphs.ts).
 */

const path = (relative: string) => fileURLToPath(new URL(relative, import.meta.url))
const TABLE = signs as Record<string, { glyph: string; why: string }>
const NAMES = [...new Set(Object.values(TABLE).map((row) => row.glyph))]

describe('the table of signs', () => {
  it('has a sign for every concept a set can draw, and no row but those and the four that a built-in folder keeps and never shows', () => {
    for (const concept of drawableConcepts()) expect(TABLE[concept.id]?.glyph, concept.id).toBeTypeOf('string')
    const drawable = new Set(drawableConcepts().map((concept) => concept.id))
    expect(Object.keys(TABLE).filter((id) => !drawable.has(id)).sort()).toEqual([...KEPT].sort())
  })

  it('gives Table a grid: a frame with a line across it and a line down it', () => {
    const nodes = signNodes(TABLE.table.glyph) ?? []
    const frame = nodes.find(([tag]) => tag === 'rect')?.[1]
    const [left, top] = [Number(frame?.x), Number(frame?.y)]
    const [right, bottom] = [left + Number(frame?.width), top + Number(frame?.height)]
    // One straight stroke as lucide writes it: "M3 12h18" runs across, "M12 3v18" runs down.
    const strokes = nodes.flatMap(([tag, attrs]) => (tag === 'path' ? [/^M([\d.]+) ([\d.]+)([hv])[\d.]+$/.exec(attrs.d)] : [])).filter((stroke) => stroke !== null)
    expect(strokes.some(([, , y, way]) => way === 'h' && Number(y) > top && Number(y) < bottom)).toBe(true)
    expect(strokes.some(([, x, , way]) => way === 'v' && Number(x) > left && Number(x) < right)).toBe(true)
  })

  // The table moved into the app. Until the old file is taken out at the seat's cut the
  // two are ONE table in two places: this fails the moment they differ, and goes with the old file.
  it.skipIf(!existsSync(path('../../scripts/themes/glyphs.json')))('is byte for byte the file it came from, while that file is still there', () => {
    expect(readFileSync(path('./signs.json'), 'utf8')).toBe(readFileSync(path('../../scripts/themes/glyphs.json'), 'utf8'))
  })
})

describe('the signs the app\'s glyph set does not have', () => {
  const missing = NAMES.filter((name) => glyphNodes(name) === null).sort()

  it('each have a drawing here, and nothing else is here', () => {
    expect(Object.keys(SIGN_GLYPHS).sort()).toEqual(missing)
  })

  it('are each what the installed lucide draws', async () => {
    const icons = path('../../node_modules/lucide-react/dist/esm/icons')
    for (const name of missing) {
      let source = `${icons}/${name}.mjs`
      for (let hop = 0; hop < 4; hop++) {
        const alias = /^export \{ default \} from '\.\/([a-z0-9-]+\.mjs)';/m.exec(readFileSync(source, 'utf8'))
        if (!alias) break
        source = `${icons}/${alias[1]}`
      }
      const module = (await import(/* @vite-ignore */ pathToFileURL(source).href)) as { __iconData?: { node?: [string, Record<string, unknown>][] } }
      const nodes = (module.__iconData?.node ?? []).map(([tag, attrs]) => [tag, Object.fromEntries(Object.entries(attrs).filter(([key]) => key !== 'key').map(([key, value]) => [key, String(value)]))])
      expect(nodes.length, name).toBeGreaterThan(0)
      expect(SIGN_GLYPHS[name], name).toEqual(nodes)
    }
  })
})
