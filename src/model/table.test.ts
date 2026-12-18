import { readFileSync } from 'node:fs'
import { describe, expect, it } from 'vitest'
import { applyOps } from '../api/ops'
import { parseArtwork } from '../art/parse'
import { packArtwork, shapeThemes } from '../art/registry'
import { wearsPictureOf } from '../art/wears'
import { conceptById, conceptLook, CONCEPTS, createDocument } from './defaults'
import type { ConceptSpec } from './defaults'
import { resolveNodeFactory } from './factory'

const FILL = '#8fb0ff'

function table(): ConceptSpec {
  const concept = conceptById('table')
  if (!concept) throw new Error('The catalogue has no shape with the id table.')
  return concept
}

describe('the shape Table', () => {
  it('stands in Architecture right after Database and before Cache, with its name and hint', () => {
    const pack = CONCEPTS.filter((concept) => concept.group === 'Architecture').map((concept) => concept.id)
    const at = pack.indexOf('database')
    expect(pack.slice(at, at + 3)).toEqual(['database', 'table', 'cache'])
    const { name, hint, kind, glyph, style } = table()
    expect({ name, hint, kind, glyph, fill: style?.fill }).toEqual({
      name: 'Table',
      hint: 'A table of a database: one shape for the whole table',
      kind: 'box',
      glyph: undefined,
      fill: FILL,
    })
  })

  it('answers as a database does when a diagram runs: the work of a system that takes 0.02 seconds', () => {
    const drawn = applyOps(createDocument('A store and one of its tables'), [
      { op: 'addShape', id: 'store', concept: 'database' },
      { op: 'addShape', id: 'rides', concept: 'table' },
    ]).doc
    const run = resolveNodeFactory(drawn, drawn.nodes.rides)
    expect({ by: run.by, takes: run.takes }).toEqual({ by: 'system', takes: 0.02 })
    expect(run).toEqual(resolveNodeFactory(drawn, drawn.nodes.store))
  })

  it('has a picture of its own in each of the shipped icon sets, and is its outline in its colour in Classic shapes', () => {
    const sets = shapeThemes().map((set) => set.id).filter((set) => set !== 'classic')
    expect(sets).toHaveLength(8)
    expect(wearsPictureOf('table')).toBeUndefined()
    for (const set of sets) {
      expect(conceptLook(table(), set), set).toMatchObject({ kind: 'art', art: `${set}/table` })
      const file = readFileSync(new URL(`../../builtin/${set}/iconSet/table.svg`, import.meta.url), 'utf8')
      expect(packArtwork(`${set}/table`), set).toEqual(parseArtwork(file).artwork)
    }
    expect(new Set(sets.map((set) => JSON.stringify(packArtwork(`${set}/table`)))).size).toBe(8)
    const classic = conceptLook(table(), 'classic')
    expect({ kind: classic.kind, art: classic.art, fill: classic.style.fill }).toEqual({ kind: 'box', art: undefined, fill: FILL })
  })
})
