import { describe, expect, it } from 'vitest'
import { applyOps, createFromOps } from '../src/api'
import { appliedText } from './text'

/*
 * What apply_ops answers for setSettings: where the operation brings a sentence (what is drawn now, a colour that
 * is kept and not shown), the text says it after the fixed words.
 */

const SUMMARY = { name: 'x', shapeTheme: 'tiles', layers: 1, shapes: 0, connectors: 0, views: 0, subDiagrams: 0, totalShapes: 0, totalConnectors: 0 }

describe('the text of apply_ops for setSettings', () => {
  it('says the sentence of the operation after the fixed words, and the fixed words alone where it brings none', () => {
    const { results } = applyOps(createFromOps('Settings', []).doc, [
      { op: 'setSettings', bundles: true },
      { op: 'setSettings', showGrid: false },
    ])
    expect(results[0].say).toMatch(/\.$/)
    const lines = appliedText({ id: 'd1', revision: 2, results, warnings: [], summary: SUMMARY }, []).split('\n')
    expect(lines[0]).toBe(`1. changed the settings; ${results[0].say!.slice(0, -1)}`)
    expect(lines[1]).toBe('2. changed the settings')
  })

  it('says the picture of the canvas that the operation laid: the id of its file, its name and the width of a tile', () => {
    const { results } = applyOps(createFromOps('Settings', []).doc, [{ op: 'setSettings', backgroundPicture: { hash: '6a'.repeat(32), bytes: 51_200, type: 'image/png', name: 'Cork.png' } }])
    const text = appliedText({ id: 'd1', revision: 2, results, warnings: [], summary: SUMMARY }, [])
    expect(text.split('\n')[0]).toBe('1. changed the settings; The canvas picture is "Cork.png" (file "f1"), one tile 40 units wide')
  })
})
