import {
  AlwaysStencilFunc,
  ConstantAlphaFactor,
  CustomBlending,
  KeepStencilOp,
  MeshBasicMaterial,
  NormalBlending,
  NotEqualStencilFunc,
  OneMinusConstantAlphaFactor,
  ReplaceStencilOp,
} from 'three'
import { afterEach, describe, expect, it } from 'vitest'
import { createDocument, createLayer } from '../../model/defaults'
import { GHOST_OPACITY, resetDive, stepDive } from '../layerDive'
import { FADED_ORDER, fadedOut, fadeMaterial, fadeNow, fadeRamp, LAID_DOWN, laidOrder, layOnce, laysOnce, STEPPED_BACK_BIAS, steppedBack } from './fade'
import { DIMMED_OPACITY } from './look'

describe('fadeNow', () => {
  afterEach(() => resetDive())

  it('is 1 for a connector that is in focus on solid layers', () => {
    expect(fadeNow({ layers: { source: 'a', target: 'b' }, opacity: 1 })).toBe(1)
  })

  it('is the dimmed opacity out of focus, and fainter still on a ghost layer', () => {
    const doc = createDocument('fade')
    doc.layers.push(createLayer('Upper', 1, 'upper'))
    const lower = doc.layers[0].id
    const layers = { source: lower, target: 'upper' }
    expect(fadeNow({ layers, opacity: DIMMED_OPACITY })).toBeCloseTo(0.22, 9)
    for (let i = 0; i < 400; i++) stepDive(doc, { y: doc.settings.layerSpacing + 1, forwardY: -1 }, true, 0.05)
    expect(fadeNow({ layers, opacity: 1 })).toBeCloseTo(GHOST_OPACITY, 6)
    expect(fadeNow({ layers, opacity: DIMMED_OPACITY })).toBeCloseTo(DIMMED_OPACITY * GHOST_OPACITY, 6)
  })

  it('never leaves 0..1', () => {
    expect(fadeNow({ layers: { source: 'a', target: 'b' }, opacity: 7 })).toBe(1)
    expect(fadeNow({ layers: { source: 'a', target: 'b' }, opacity: -1 })).toBe(0)
  })

  it('fades a connector that is on its way out by what is left of it, read afresh every time', () => {
    const layers = { source: 'a', target: 'b' }
    let left = 1
    const fade = { layers, opacity: 1, presence: () => left }
    expect(fadeNow(fade)).toBe(1)
    left = 0.4
    expect(fadeNow(fade)).toBeCloseTo(0.4, 9)
    expect(fadeNow({ ...fade, opacity: DIMMED_OPACITY })).toBeCloseTo(0.4 * DIMMED_OPACITY, 9)
    left = 0
    expect(fadedOut(fadeNow(fade))).toBe(true)
    left = Number.NaN
    expect(fadeNow(fade)).toBe(0)
  })

  it('steps a connector back by what the run leaves of it, read afresh every time', () => {
    const layers = { source: 'a', target: 'b' }
    let emphasis = 1
    const fade = { layers, opacity: 1, emphasis: () => emphasis }
    expect(fadeNow(fade)).toBe(1)
    emphasis = 0.25
    expect(fadeNow(fade)).toBe(0.25)
    // On top of everything else that makes it faint: out of focus, and on its way out.
    expect(fadeNow({ ...fade, opacity: DIMMED_OPACITY })).toBeCloseTo(0.25 * DIMMED_OPACITY, 9)
    expect(fadeNow({ ...fade, presence: () => 0.4 })).toBeCloseTo(0.1, 9)
    // Stepped back it is still drawn: a quarter is far from nothing, also out of focus.
    expect(fadedOut(fadeNow({ ...fade, opacity: DIMMED_OPACITY }))).toBe(false)
    emphasis = 0.625
    expect(fadeNow(fade)).toBe(0.625)
  })

  it('is the very same number with an emphasis of 1 as with none: nothing changes without a run', () => {
    const doc = createDocument('fade')
    doc.layers.push(createLayer('Upper', 1, 'upper'))
    const layers = { source: doc.layers[0].id, target: 'upper' }
    for (let i = 0; i < 7; i++) stepDive(doc, { y: doc.settings.layerSpacing + 1, forwardY: -1 }, true, 0.05)
    for (const opacity of [1, DIMMED_OPACITY, 0.37]) {
      for (const presence of [undefined, () => 0.61]) {
        const plain = fadeNow({ layers, opacity, presence })
        expect(plain).toBeGreaterThan(0)
        expect(fadeNow({ layers, opacity, presence, emphasis: () => 1 })).toBe(plain)
      }
    }
  })
})

describe('steppedBack', () => {
  const layers = { source: 'a', target: 'b' }

  it('is false for a connector nothing is said about: Basic, and a part that is the mark of a selection', () => {
    expect(steppedBack({ layers, opacity: 1 })).toBe(false)
    // Out of focus is not stepped back: it is faint, and keeps its place among the other connectors.
    expect(steppedBack({ layers, opacity: 0.22 })).toBe(false)
    expect(steppedBack({ layers, opacity: 1, presence: () => 0.3 })).toBe(false)
  })

  it('is true from the moment something else is lit until the connector is drawn as usual again', () => {
    let emphasis = 1
    const fade = { layers, opacity: 1, emphasis: () => emphasis }
    expect(steppedBack(fade)).toBe(false)
    for (emphasis of [0.99, 0.6, 0.25, 0]) expect(steppedBack(fade)).toBe(true)
    emphasis = 1
    expect(steppedBack(fade)).toBe(false)
  })

  it('puts a stepped-back connector behind every connector that is not, and in front of what lies level with it', () => {
    // The nearest a connector is ever drawn at rest is two depth steps in front of its level (EdgeMesh.tsx).
    expect(STEPPED_BACK_BIAS).toBeGreaterThan(-2)
    expect(STEPPED_BACK_BIAS).toBeLessThan(0)
  })
})

describe('reveal on zoom', () => {
  afterEach(() => resetDive())

  /** Far enough up that the top layer fits the view with room to spare. */
  const ZOOMED_OUT = 100_000
  /** Just above the upper layer, which by then has grown far past the view. */
  const CLOSE_IN = createDocument('probe').settings.layerSpacing + 1

  /** Two layers, the camera looking straight down from `height`, with the dive and the reveal settled. */
  function settle(height: number, dive = true) {
    const doc = createDocument('reveal')
    doc.layers.push(createLayer('Upper', 1, 'upper'))
    for (let i = 0; i < 400; i++) stepDive(doc, { y: height, forwardY: -1 }, { dive, reveal: true }, 0.05)
    return { lower: doc.layers[0].id, upper: 'upper' }
  }

  it('leaves nothing of a connector that reaches a layer not yet revealed', () => {
    const { lower, upper } = settle(ZOOMED_OUT)
    // Zoomed out, only the top layer is there: connectors on it are whole …
    const onTop = fadeNow({ layers: { source: upper, target: upper }, opacity: 1 })
    expect(onTop).toBe(1)
    expect(fadedOut(onTop)).toBe(false)
    // … and anything that touches the layer underneath is not drawn, a riser down into it included.
    for (const layers of [
      { source: lower, target: lower },
      { source: upper, target: lower },
      { source: lower, target: upper },
    ]) {
      expect(fadeNow({ layers, opacity: 1 })).toBe(0)
      expect(fadedOut(fadeNow({ layers, opacity: 1 }))).toBe(true)
    }
  })

  it('brings the connectors of the lower layer in as the camera closes in, handing over from the layer above', () => {
    const { lower, upper } = settle(CLOSE_IN)
    // The lower layer has turned up, whole; the one above has faded to a ghost, and so have the risers.
    expect(fadeNow({ layers: { source: lower, target: lower }, opacity: 1 })).toBe(1)
    const riser = fadeNow({ layers: { source: upper, target: lower }, opacity: 1 })
    expect(riser).toBeCloseTo(GHOST_OPACITY, 6)
    expect(fadedOut(riser)).toBe(false)
  })

  it('turns the lower layer up underneath a solid one when layers do not fade', () => {
    const { lower, upper } = settle(CLOSE_IN, false)
    for (const layers of [
      { source: lower, target: lower },
      { source: upper, target: lower },
      { source: upper, target: upper },
    ]) {
      expect(fadeNow({ layers, opacity: 1 })).toBe(1)
    }
  })

  it('is on its way in between: drawn, see-through, never above the layer it waits for', () => {
    const doc = createDocument('reveal')
    doc.layers.push(createLayer('Upper', 1, 'upper'))
    const lower = doc.layers[0].id
    const layers = { source: 'upper', target: lower }
    // One short step toward "not there": mostly still there.
    stepDive(doc, { y: ZOOMED_OUT, forwardY: -1 }, { dive: true, reveal: true }, 0.02)
    const leaving = fadeNow({ layers, opacity: 1 })
    expect(leaving).toBeGreaterThan(0.5)
    expect(leaving).toBeLessThan(1)
    expect(fadedOut(leaving)).toBe(false)
  })
})

describe('fadedOut', () => {
  it('is only for what would not show at all: a ghost and a dimmed ghost are still drawn', () => {
    expect(fadedOut(0)).toBe(true)
    expect(fadedOut(0.003)).toBe(true)
    expect(fadedOut(Number.NaN)).toBe(true)
    expect(fadedOut(GHOST_OPACITY)).toBe(false)
    expect(fadedOut(GHOST_OPACITY * DIMMED_OPACITY)).toBe(false)
    expect(fadedOut(1)).toBe(false)
  })
})

describe('fadeMaterial', () => {
  it('leaves a solid material exactly as it was', () => {
    const material = new MeshBasicMaterial()
    const version = material.version
    expect(fadeMaterial(material, 1)).toBe(false)
    expect(material.transparent).toBe(false)
    expect(material.blending).toBe(NormalBlending)
    expect(material.depthWrite).toBe(true)
    expect(material.version).toBe(version)
  })

  it('blends by a constant, without writing depth, so what is behind shows through', () => {
    const material = new MeshBasicMaterial()
    const version = material.version
    expect(fadeMaterial(material, 0.1)).toBe(true)
    expect(material.transparent).toBe(true)
    expect(material.blending).toBe(CustomBlending)
    expect(material.blendSrc).toBe(ConstantAlphaFactor)
    expect(material.blendDst).toBe(OneMinusConstantAlphaFactor)
    expect(material.blendAlpha).toBe(0.1)
    expect(material.depthWrite).toBe(false)
    // Nothing here asks for the material to be compiled again: it happens every frame of a fade.
    expect(material.version).toBe(version)
  })

  it('follows the fade from frame to frame and comes back solid', () => {
    const material = new MeshBasicMaterial()
    fadeMaterial(material, 0.6)
    fadeMaterial(material, 0.3)
    expect(material.blendAlpha).toBe(0.3)
    expect(fadeMaterial(material, 1)).toBe(false)
    expect(material.transparent).toBe(false)
    expect(material.blending).toBe(NormalBlending)
    expect(material.depthWrite).toBe(true)
  })

  it('can keep a see-through part writing depth, to mask the part drawn after it', () => {
    const material = new MeshBasicMaterial()
    expect(fadeMaterial(material, 0.1, true)).toBe(true)
    expect(material.depthWrite).toBe(true)
    expect(FADED_ORDER.head).toBeLessThan(FADED_ORDER.line)
    expect(FADED_ORDER.line).toBeLessThan(FADED_ORDER.plate)
    expect(FADED_ORDER.plate).toBeLessThan(FADED_ORDER.text)
  })

  it('treats a hair below 1 as solid and never blends with a negative factor', () => {
    const material = new MeshBasicMaterial()
    expect(fadeMaterial(material, 0.9995)).toBe(false)
    expect(fadeMaterial(material, -2)).toBe(true)
    expect(material.blendAlpha).toBe(0)
  })
})

describe('fadeRamp: a line that fades along its length', () => {
  it('is blended by the alpha its shader writes, without writing depth, with the one number of the draw in its opacity', () => {
    const material = new MeshBasicMaterial()
    const version = material.version
    expect(fadeRamp(material, 1)).toBe(true)
    expect(material.transparent).toBe(true)
    expect(material.blending).toBe(NormalBlending)
    expect(material.depthWrite).toBe(false)
    expect(material.opacity).toBe(1)
    fadeRamp(material, 0.22)
    expect(material.opacity).toBe(0.22)
    fadeRamp(material, -3)
    expect(material.opacity).toBe(0)
    // Nothing here asks for the material to be compiled again: it happens every frame.
    expect(material.version).toBe(version)
  })

  it('takes the blend over from a line that was faded by a constant', () => {
    const material = new MeshBasicMaterial()
    fadeMaterial(material, 0.22)
    expect(material.blending).toBe(CustomBlending)
    fadeRamp(material, 0.22)
    expect(material.blending).toBe(NormalBlending)
    expect(material.opacity).toBe(0.22)
  })

  it('comes back: whole again, and `fadeMaterial` says the rest', () => {
    const material = new MeshBasicMaterial()
    fadeRamp(material, 0.22)
    expect(fadeRamp(material, null)).toBe(false)
    expect(material.transparent).toBe(false)
    expect(material.depthWrite).toBe(true)
    expect(material.opacity).toBe(1)
    expect(material.blending).toBe(NormalBlending)
    // Dimmed and whole, it is the constant blend again.
    expect(fadeMaterial(material, 0.22)).toBe(true)
    expect(material.blending).toBe(CustomBlending)
    expect(material.blendAlpha).toBe(0.22)
    expect(material.opacity).toBe(1)
  })

  it('leaves a material alone that never faded along its length', () => {
    const material = new MeshBasicMaterial({ opacity: 0.5, transparent: true })
    expect(fadeRamp(material, null)).toBe(false)
    expect(material.opacity).toBe(0.5)
    expect(material.transparent).toBe(true)
  })
})

describe('laysOnce', () => {
  const layers = { source: 'a', target: 'b' }
  const back = () => 0.6

  it('is true for a connector that stepping back alone makes see-through', () => {
    expect(laysOnce({ layers, opacity: 1, emphasis: back })).toBe(true)
    expect(laysOnce({ layers, opacity: 1, emphasis: back, presence: () => 1 })).toBe(true)
  })

  it('is false while the connector is drawn as usual: Basic, a part that is the mark of a selection, nothing lit', () => {
    expect(laysOnce({ layers, opacity: 1 })).toBe(false)
    expect(laysOnce({ layers, opacity: 1, emphasis: () => 1 })).toBe(false)
  })

  it('is false for a connector that is fainter than stepping back makes it: a stretch it shares is not drawn that faint', () => {
    // Its style draws it under its full strength.
    expect(laysOnce({ layers, opacity: 1, emphasis: back, faintByStyle: true })).toBe(false)
    // Out of focus, or a ghost.
    expect(laysOnce({ layers, opacity: DIMMED_OPACITY, emphasis: back })).toBe(false)
    // An end in flight, and a connector on its way out.
    expect(laysOnce({ layers, opacity: 1, emphasis: back, presence: () => 0.3 })).toBe(false)
  })
})

describe('laidOrder', () => {
  const kinds = [FADED_ORDER.head, FADED_ORDER.line]
  // From the farthest to the nearest.
  const biases = [0, -1, -2, -4, -24, -26]

  it('leaves a part that is blended by itself at the turn of its kind, before every part that is laid once', () => {
    for (const kind of kinds) {
      for (const bias of biases) {
        expect(laidOrder(kind, bias, false)).toBe(kind)
        expect(laidOrder(kind, bias, true)).toBeGreaterThan(kind)
      }
    }
  })

  it('gives the first turn to the part that lies on top while nothing is stepped back: the nearer, the earlier', () => {
    for (const kind of kinds) {
      const turns = biases.map((bias) => laidOrder(kind, bias, true))
      for (let i = 1; i < turns.length; i++) expect(turns[i]).toBeLessThan(turns[i - 1])
    }
  })

  it('keeps every turn inside its kind: a head before every line, a line before every plate', () => {
    for (const bias of [...biases, -1000]) {
      expect(laidOrder(FADED_ORDER.head, bias, true)).toBeLessThan(FADED_ORDER.line)
      expect(laidOrder(FADED_ORDER.line, bias, true)).toBeLessThan(FADED_ORDER.plate)
    }
  })
})

describe('layOnce', () => {
  it('leaves a material that was never laid down once exactly as it was made: no stencil test, nothing written', () => {
    const material = new MeshBasicMaterial()
    const made = { write: material.stencilWrite, func: material.stencilFunc, ref: material.stencilRef, pass: material.stencilZPass, version: material.version }
    layOnce(material, false)
    expect({ write: material.stencilWrite, func: material.stencilFunc, ref: material.stencilRef, pass: material.stencilZPass, version: material.version }).toEqual(made)
    expect(made.write).toBe(false)
  })

  it('draws only where no stepped-back part has drawn, and marks where it draws', () => {
    const material = new MeshBasicMaterial()
    layOnce(material, true)
    expect(material.stencilWrite).toBe(true)
    // Passes where the mark is not there yet…
    expect(material.stencilFunc).toBe(NotEqualStencilFunc)
    expect(material.stencilRef).toBe(LAID_DOWN)
    // …and leaves it where the part is really drawn: not behind a shape, not where the test said no.
    expect(material.stencilZPass).toBe(ReplaceStencilOp)
    expect(material.stencilZFail).toBe(KeepStencilOp)
    expect(material.stencilFail).toBe(KeepStencilOp)
    // It reads and writes its own bit alone, so another mark there stays, and says nothing to it.
    expect([material.stencilFuncMask, material.stencilWriteMask]).toEqual([LAID_DOWN, LAID_DOWN])
    // The mark is a value no material has by itself.
    expect(LAID_DOWN).not.toBe(new MeshBasicMaterial().stencilRef)
  })

  it('is as it was made again once the connector is lit, and nothing of it needs a new program', () => {
    const material = new MeshBasicMaterial()
    const version = material.version
    layOnce(material, true)
    layOnce(material, true)
    layOnce(material, false)
    expect(material.stencilWrite).toBe(false)
    expect(material.stencilFunc).toBe(AlwaysStencilFunc)
    expect(material.stencilRef).toBe(0)
    expect(material.stencilZPass).toBe(KeepStencilOp)
    expect([material.stencilFuncMask, material.stencilWriteMask]).toEqual([0xff, 0xff])
    expect(material.version).toBe(version)
  })
})
