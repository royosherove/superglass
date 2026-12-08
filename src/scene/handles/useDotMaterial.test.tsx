// @vitest-environment jsdom
import { act } from 'react'
import { createRoot } from 'react-dom/client'
import type { Root } from 'react-dom/client'
import type * as THREE from 'three'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import type { DotLook } from './dotMaterial'
import { useDotMaterial } from './useDotMaterial'

/** The scene's own "draw a frame", which the hook asks for: all of a scene this hook reads. */
const invalidate = vi.fn()
vi.mock('@react-three/fiber', () => ({
  useThree: (pick: (state: { invalidate: () => void }) => unknown) => pick({ invalidate }),
}))

const LOOK: DotLook = { shape: 'capsule', size: 14, fill: '#ffffff', stroke: '#2f6fed', border: 1.5, glyph: true }

let host: HTMLDivElement
let root: Root
/** The material each render of the dot was handed. */
let handed: THREE.ShaderMaterial[]

function Dot({ look }: { look: DotLook }) {
  handed.push(useDotMaterial(look))
  return null
}
const draw = (look: DotLook) => act(() => root.render(<Dot look={look} />))

beforeEach(() => {
  ;(globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }).IS_REACT_ACT_ENVIRONMENT = true
  invalidate.mockClear()
  handed = []
  host = document.createElement('div')
  root = createRoot(host)
})

afterEach(() => {
  act(() => root.unmount())
})

describe("a dot's material for as long as its component is drawn", () => {
  it('is one material through every render, with the look it was last given', () => {
    draw(LOOK)
    draw({ ...LOOK, size: 16, fill: '#2f6fed', stroke: '#ffffff' })
    expect(handed[1]).toBe(handed[0])
    const { uniforms } = handed[0]
    expect((uniforms.uFill.value as THREE.Color).getHexString()).toBe('2f6fed')
    expect((uniforms.uHalf.value as THREE.Vector2).toArray()).toEqual([8, 16])
    expect(uniforms.uGlyph.value).toBe(2)
  })

  it('asks for a frame when the look changes, and for none when the same look is written anew', () => {
    draw(LOOK)
    expect(invalidate).toHaveBeenCalledTimes(1)
    draw({ ...LOOK })
    expect(invalidate).toHaveBeenCalledTimes(1)
    draw({ ...LOOK, size: 16 })
    expect(invalidate).toHaveBeenCalledTimes(2)
  })

  it('is let go when its component goes', () => {
    draw(LOOK)
    const letGo = vi.spyOn(handed[0], 'dispose')
    act(() => root.render(null))
    expect(letGo).toHaveBeenCalledTimes(1)
  })
})
