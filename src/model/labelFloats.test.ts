import { describe, expect, it } from 'vitest'
import { LABEL_MODES } from './choices'
import { createDocument, createNode } from './defaults'
import { captionFloats, labelFloats } from './labelFloats'
import type { ArchDocument, LabelMode, NodeItem } from './types'

/** A drawing whose names are shown this way, and a shape of it that says this of its own name, or nothing. */
function drawn(drawing: LabelMode, own?: LabelMode): { doc: ArchDocument; node: NodeItem } {
  const doc = createDocument()
  doc.settings.labelMode = drawing
  const node = createNode({ layerId: doc.layers[0].id, style: own === undefined ? {} : { labelMode: own } })
  return { doc, node }
}

const floats = (drawing: LabelMode, own?: LabelMode): boolean => {
  const { doc, node } = drawn(drawing, own)
  return labelFloats(doc, node)
}

describe('whether the name of a shape floats', () => {
  it('floats in a drawing whose labels face the camera, where the shape says nothing', () => {
    expect(floats('billboard')).toBe(true)
  })

  it('lies in a drawing whose labels lie flat, where the shape says nothing', () => {
    expect(floats('flat')).toBe(false)
  })

  it.each(LABEL_MODES)('goes by the word of the shape where it says one, whatever the drawing says: "%s"', (own) => {
    for (const drawing of LABEL_MODES) expect(floats(drawing, own)).toBe(own === 'billboard')
  })

  it('a new shape says nothing of its name, so every drawing shows it as it shows the others', () => {
    expect(Object.hasOwn(drawn('flat').node.style, 'labelMode')).toBe(false)
  })
})

describe('whether a name that belongs under its shape floats', () => {
  it('floats by the word of its own shape alone', () => {
    const says = (drawing: LabelMode, own?: LabelMode): boolean => captionFloats(drawn(drawing, own).node)
    expect([says('billboard'), says('flat')]).toEqual([false, false])
    expect([says('flat', 'billboard'), says('billboard', 'flat')]).toEqual([true, false])
  })
})
