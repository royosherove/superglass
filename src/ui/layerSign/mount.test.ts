import { readFileSync } from 'node:fs'
import { describe, expect, it } from 'vitest'

/*
 * Where the app mounts the layer's words (src/App.tsx, two lines):
 * over the stage, beside the line while presenting and outside what a hidden interface takes away, so that the
 * words stand in a distraction-free build too. Held from the file's text, as src/tutorials/entry.test.ts holds
 * what the app imports of the tutorials.
 */

const app = readFileSync(new URL('../../App.tsx', import.meta.url), 'utf8')

describe('the layer in hand on the page', () => {
  it('is imported by the app from this folder', () => {
    expect(app).toContain("import { LayerSign } from './ui/layerSign/LayerSign'")
  })

  it('is mounted once, in the overlay of the stage, before what is there only while the interface is shown', () => {
    expect(app.split('<LayerSign />')).toHaveLength(2)
    const overlay = app.indexOf('<div className="app__overlay">')
    const mount = app.indexOf('<LayerSign />')
    const whileShown = app.indexOf('{showUI && (', overlay)
    expect(overlay).toBeGreaterThan(-1)
    expect(mount).toBeGreaterThan(overlay)
    expect(mount).toBeLessThan(whileShown)
  })

  it('is not mounted while the simple UI is in use: its one line hangs on the choice that the app holds', () => {
    expect(app).toContain('const lean = useLeanInUse()')
    const mounts = app.split('\n').filter((line) => line.includes('<LayerSign />'))
    expect(mounts.map((line) => line.trim())).toEqual(['{!lean && <LayerSign />}'])
  })
})
