// @vitest-environment jsdom
import { describe, expect, it } from 'vitest'
import { turnCanvasGradient, whyNoCanvasGradient } from '../commands/defs/canvasGradientCommand'
import { LOOKS } from '../look/palette'
import { canvasGradientSays } from '../look/words'
import { createDocument } from '../model/defaults'
import { canvasRun, fillRunShade, withCanvasRun } from '../model/fillRun'
import type { ArchDocument } from '../model/types'
import { serializeDocument } from '../model/validate'
import { useDoc } from '../store/docStore'
import { applyOps } from './ops'
import { refusal } from './testing/refusal'

/**
 * The operation `setSettings` leaves the canvas as the command of a person leaves it ("Add a gradient to the
 * canvas", ../commands/defs/canvasGradientCommand.ts): the same file to the byte after a press, the same after the
 * second press, and under a look both wait with the same words.
 */

function drawing(background: string): ArchDocument {
  const doc = createDocument('Canvas')
  return { ...doc, settings: { ...doc.settings, background } }
}

/** The drawing as a press of the command leaves it. */
function pressed(doc: ArchDocument): ArchDocument {
  useDoc.setState({ doc })
  turnCanvasGradient()
  return useDoc.getState().doc
}

const byOperation = (doc: ArchDocument, op: object): ArchDocument => applyOps(doc, [{ op: 'setSettings', ...op }]).doc

/** The colour that stands and the shade that a first press lays beside it. */
const firstPress = (doc: ArchDocument): object => ({ backgroundFrom: doc.settings.background, backgroundTo: fillRunShade(doc.settings.background) })

const CANVASES: ReadonlyArray<[name: string, background: string]> = [
  ['a light canvas in capitals', '#F4E9D8'],
  ['a dark canvas', '#1b2a41'],
  ['a canvas of three digits', '#9cf'],
]

describe('the operation leaves the canvas as the command of a person leaves it', () => {
  it.each(CANVASES)('%s: the colour that stands and its shade lay the file of a first press, to the byte', (_name, background) => {
    const doc = drawing(background)
    const press = pressed(doc)
    expect(canvasRun(press.settings)).toBeDefined()
    expect(serializeDocument(byOperation(doc, firstPress(doc)))).toBe(serializeDocument(press))
  })

  it.each(CANVASES)('%s: the taking off after it is the file of before, to the byte, as the second press', (_name, background) => {
    const doc = drawing(background)
    const laid = byOperation(doc, firstPress(doc))
    const off = serializeDocument(byOperation(laid, { backgroundTo: null }))
    expect(off).toBe(serializeDocument(pressed(pressed(doc))))
    expect(off).toBe(serializeDocument(doc))
  })

  it('ends that the canvas no longer draws, a direction among them: written over as a press writes over them', () => {
    const base = drawing('#e8eef4')
    const stale: ArchDocument = { ...base, settings: { ...withCanvasRun(base.settings, { from: '#12355b', to: '#f4a261', direction: 'left' }), background: '#345678' } }
    expect(canvasRun(stale.settings)).toBeUndefined()
    const press = pressed(stale)
    expect(press.settings.backgroundDirection).toBeUndefined()
    expect(serializeDocument(byOperation(stale, firstPress(stale)))).toBe(serializeDocument(press))
  })
})

describe('under a look that colours the canvas the operation waits as the command waits', () => {
  it.each(LOOKS)('%s: the refusal holds the very text that the command says for the same drawing, and the way of an agent behind it', (look) => {
    const doc = byOperation(drawing('#e8eef4'), { palette: look })
    useDoc.setState({ doc })
    const why = whyNoCanvasGradient()
    expect(why).toBeDefined()
    const waits = `ops[0] (setSettings): ${why} (an operation before this one: setSettings "palette": "none", in the same batch or an earlier one).`
    const both = { backgroundFrom: '#405060', backgroundTo: '#8090a0' }
    for (const op of [{ backgroundFrom: '#405060' }, { backgroundTo: '#405060' }, { backgroundDirection: 'up' }, both, { backgroundTo: null }, { ...both, palette: 'none' }]) {
      expect(refusal(doc, { op: 'setSettings', ...op })).toBe(waits)
    }
    expect(canvasGradientSays.waits(look).startsWith(`${why} (`)).toBe(true)
  })

  it.each(LOOKS)('%s with a canvas colour of its own: neither waits', (look) => {
    const doc = byOperation(byOperation(drawing('#e8eef4'), { palette: look }), { background: '#6a4c93' })
    useDoc.setState({ doc })
    expect(whyNoCanvasGradient()).toBeUndefined()
    expect(serializeDocument(byOperation(doc, firstPress(doc)))).toBe(serializeDocument(pressed(doc)))
  })
})
