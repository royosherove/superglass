import { readdirSync, readFileSync } from 'node:fs'
import { join } from 'node:path'
import { describe, expect, it } from 'vitest'
import { applyOps } from '../api'
import { createDocument } from '../model/defaults'
import type { ArchDocument } from '../model/types'
import { parseDocument, serializeDocument } from '../model/validate'
import { keptOf, withKept } from './kept'
import { applyLook, turned } from './palette'

/** A small drawing of plain things in stock colours on a light canvas. */
const DRAWN: ArchDocument = applyOps(createDocument('A look, kept'), [
  { op: 'setSettings', background: 'paper' },
  { op: 'addShape', id: 'white', kind: 'box', label: 'White box', style: { fill: 'white' } },
  { op: 'addShape', id: 'smoke', kind: 'box', label: 'Smoke box', style: { fill: 'smoke' } },
  { op: 'addShape', id: 'note', kind: 'note', label: 'A note' },
  { op: 'connect', id: 'line', from: 'white', to: 'smoke' },
]).doc

/** The drawing turned to a look, with the two settings that keep the way back, as a saved file says it. */
function savedIn(look: 'dark' | 'neon'): string {
  const turn = applyLook(DRAWN, look)
  return serializeDocument({ ...turn.doc, settings: withKept(turn.doc.settings, turn.kept) })
}

const opened = (text: string, change: (raw: { settings: Record<string, unknown> }) => void = () => {}): ArchDocument => {
  const raw = JSON.parse(text)
  change(raw)
  return parseDocument(raw).doc
}

describe('what a drawing file keeps of its look', () => {
  it('the two settings say what the rule answered to keep, and nothing where the drawing is as drawn', () => {
    const settings = DRAWN.settings
    expect(keptOf(settings)).toBeUndefined()
    expect(keptOf(withKept(settings, { look: 'neon', over: '#ffffff' }))).toEqual({ look: 'neon', over: '#ffffff' })
    expect(keptOf(withKept(settings, { look: 'dark' }))).toEqual({ look: 'dark' })
    expect(withKept(withKept(settings, { look: 'neon', over: '#ffffff' }), undefined)).toEqual(settings)
  })

  it('a saved drawing in a look comes back as it was drawn after it is opened again', () => {
    const again = opened(savedIn('neon'))
    const back = applyLook(again, 'none', keptOf(again.settings))
    expect(serializeDocument({ ...back.doc, settings: withKept(back.doc.settings, back.kept) })).toBe(serializeDocument(DRAWN))
  })

  it('a copy that drops the two settings leaves a sound drawing in its dark colours: as drawn turns nothing of it', () => {
    const dropped = opened(savedIn('dark'), (raw) => {
      delete raw.settings.palette
      delete raw.settings.paletteOver
    })
    const back = applyLook(dropped, 'none', keptOf(dropped.settings))
    expect(back.doc).toBe(dropped)
    expect(turned(back.count)).toBe(0)
  })

  it('a copy that keeps them after a box was recoloured and a shape added: as drawn gives back what still is of the look and leaves the rest', () => {
    const kept = opened(savedIn('dark'))
    const changed = applyOps(kept, [
      { op: 'updateShape', shape: 'white', style: { fill: '#c0ffee' } },
      { op: 'addShape', id: 'added', kind: 'box', label: 'Added since', style: { fill: 'red' } },
    ]).doc
    const back = applyLook(changed, 'none', keptOf(changed.settings)).doc
    expect(back.nodes.white.style.fill).toBe('#c0ffee')
    expect(back.nodes.added.style.fill).toBe(changed.nodes.added.style.fill)
    expect(back.nodes.smoke.style.fill).toBe(DRAWN.nodes.smoke.style.fill)
    expect(back.settings.background).toBe(DRAWN.settings.background)
  })

  it('a file that says a look that its drawing is not in does no harm: as drawn turns nothing', () => {
    const lying = opened(serializeDocument(DRAWN), (raw) => {
      raw.settings.palette = 'neon'
      raw.settings.paletteOver = '#123456'
    })
    const back = applyLook(lying, 'none', keptOf(lying.settings))
    expect(back.doc).toBe(lying)
    expect(turned(back.count)).toBe(0)
  })

  it('nothing draws from the two settings: no file of the stage, of the exports or of the artwork names them', () => {
    const SRC = join(import.meta.dirname, '..')
    const names = (folder: string): string[] =>
      readdirSync(join(SRC, folder), { recursive: true, encoding: 'utf8' })
        .filter((file) => /\.tsx?$/.test(file))
        .filter((file) => /paletteOver|settings\.palette\b/.test(readFileSync(join(SRC, folder, file), 'utf8')))
    expect(['scene', 'export', 'art'].flatMap(names)).toEqual([])
  })
})
