import { MeshBasicMaterial } from 'three'
import { describe, expect, it, vi } from 'vitest'
import { createPresence, paintOpacity, setPresence } from './presence'

describe('setPresence', () => {
  it('tells every piece about a new value, once', () => {
    const presence = createPresence()
    const a = vi.fn()
    const b = vi.fn()
    presence.painters.add(a)
    presence.painters.add(b)
    expect(setPresence(presence, 0.4)).toBe(true)
    expect(presence.value).toBe(0.4)
    // As usual a shape is drawn with its presence, and so are its marks.
    expect(a).toHaveBeenCalledWith(0.4, 0.4)
    expect(b).toHaveBeenCalledWith(0.4, 0.4)
    expect(setPresence(presence, 0.4)).toBe(false)
    expect(a).toHaveBeenCalledTimes(1)
  })

  it('starts solid and forward unless told otherwise', () => {
    expect(createPresence().value).toBe(1)
    expect(createPresence().emphasis).toBe(1)
    expect(createPresence(0.1).value).toBe(0.1)
    expect(createPresence(0.1, 0.25).emphasis).toBe(0.25)
  })

  it('draws a shape that has stepped back fainter, and leaves its marks as they were', () => {
    const presence = createPresence()
    const paint = vi.fn()
    presence.painters.add(paint)
    expect(setPresence(presence, 1, 0.25)).toBe(true)
    expect(presence.emphasis).toBe(0.25)
    expect(paint).toHaveBeenLastCalledWith(0.25, 1)
    // On a fading layer both count for the shape; the marks are as faint as the layer and no fainter.
    expect(setPresence(presence, 0.5, 0.25)).toBe(true)
    expect(paint).toHaveBeenLastCalledWith(0.125, 0.5)
    expect(setPresence(presence, 0.5, 0.25)).toBe(false)
    expect(paint).toHaveBeenCalledTimes(2)
  })

  it('says so when only the emphasis changed, on the way back as on the way out', () => {
    const presence = createPresence(1, 0.25)
    const paint = vi.fn()
    presence.painters.add(paint)
    expect(setPresence(presence, 1, 0.6)).toBe(true)
    expect(paint).toHaveBeenLastCalledWith(0.6, 1)
    // Asked without an emphasis, a shape stands forward: what Basic and a diagram with no run always get.
    expect(setPresence(presence, 1)).toBe(true)
    expect(presence.emphasis).toBe(1)
    expect(paint).toHaveBeenLastCalledWith(1, 1)
  })

  it('changes nothing of what a shape is drawn with while nothing is lit', () => {
    // Times one is the number itself, to the last bit: with no run on the stage the picture is the one it was.
    for (const value of [1, 0.22, 0.1, 1 / 3, 0.7 * 0.22, Number.MIN_VALUE]) {
      const presence = createPresence()
      const paint = vi.fn()
      presence.painters.add(paint)
      setPresence(presence, value, 1)
      if (value !== 1) expect(paint).toHaveBeenLastCalledWith(value, value)
      expect(presence.value * presence.emphasis).toBe(value)
    }
  })
})

describe('paintOpacity', () => {
  it('draws a solid surface as plain opaque geometry', () => {
    const material = new MeshBasicMaterial()
    paintOpacity(material, 1)
    expect(material.transparent).toBe(false)
    expect(material.depthWrite).toBe(true)
    expect(material.opacity).toBe(1)
  })

  it('blends a see-through surface and keeps it out of the depth buffer', () => {
    const material = new MeshBasicMaterial()
    const version = material.version
    paintOpacity(material, 0.1)
    expect(material.transparent).toBe(true)
    expect(material.depthWrite).toBe(false)
    expect(material.opacity).toBe(0.1)
    // Opaque or not is compiled into the shader: the material has to be rebuilt.
    expect(material.version).toBeGreaterThan(version)
  })

  it('comes back to solid, and rebuilds the shader only when it has to', () => {
    const material = new MeshBasicMaterial()
    paintOpacity(material, 0.5)
    const fading = material.version
    paintOpacity(material, 0.3)
    paintOpacity(material, 0.2)
    expect(material.version).toBe(fading)
    paintOpacity(material, 1)
    expect(material.transparent).toBe(false)
    expect(material.depthWrite).toBe(true)
    expect(material.version).toBeGreaterThan(fading)
  })

  it('keeps blending a surface that has see-through parts of its own, while it still hides what is under it', () => {
    const material = new MeshBasicMaterial()
    paintOpacity(material, 1, true)
    expect(material.transparent).toBe(true)
    expect(material.depthWrite).toBe(true)
    paintOpacity(material, 0.22, true)
    expect(material.depthWrite).toBe(false)
  })

  it('ignores a material that is not there', () => {
    expect(() => paintOpacity(null, 0.5)).not.toThrow()
    expect(() => paintOpacity(undefined, 0.5)).not.toThrow()
  })
})
