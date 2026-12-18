import { MeshBasicMaterial, ShaderLib } from 'three'
import { describe, expect, it } from 'vitest'
import { SANKEY_PICTURE } from '../../model/sankeyStyle'
import { fadeAfter, fadesByPoint } from './bandFade'

describe('the share of the fade one frame on', () => {
  const whole = SANKEY_PICTURE.fade.seconds

  it('goes evenly to 1 while something is pointed at, and never past it', () => {
    expect(fadeAfter(0, 1, whole / 4, false)).toBeCloseTo(0.25, 9)
    expect(fadeAfter(0.25, 1, whole / 4, false)).toBeCloseTo(0.5, 9)
    expect(fadeAfter(0.9, 1, whole, false)).toBe(1)
  })

  it('goes back to nought as evenly once nothing is, and never under it', () => {
    expect(fadeAfter(1, 0, whole / 4, false)).toBeCloseTo(0.75, 9)
    expect(fadeAfter(0.1, 0, whole, false)).toBe(0)
  })

  it('is there at once for a person who asked for less motion', () => {
    expect(fadeAfter(0, 1, 0.001, true)).toBe(1)
    expect(fadeAfter(1, 0, 0.001, true)).toBe(0)
  })
})

describe('a material of bands that fades by the point', () => {
  /** What the library hands to a material before it compiles its program: the text of the plain material. */
  const handed = () => ({ uniforms: {} as Record<string, { value: number }>, fragmentShader: ShaderLib.basic.fragmentShader })

  it('reads the one share that it was given, and says so', () => {
    const material = new MeshBasicMaterial({ vertexColors: true })
    const fade = { value: 0 }
    fadesByPoint(material, fade)
    const shader = handed()
    material.onBeforeCompile(shader as never, null as never)
    expect(shader.uniforms.sankeyFade).toBe(fade)
    expect(material.userData.fade).toBe(fade)
  })

  it('draws each point as strongly as the fourth number of its colour says by that share, in the place where the plain material takes the colour whole', () => {
    const material = new MeshBasicMaterial({ vertexColors: true })
    fadesByPoint(material, { value: 0 })
    const shader = handed()
    expect(shader.fragmentShader).toContain('#include <color_fragment>')
    material.onBeforeCompile(shader as never, null as never)
    expect(shader.fragmentShader).not.toContain('#include <color_fragment>')
    expect(shader.fragmentShader).toContain('uniform float sankeyFade;')
    expect(shader.fragmentShader).toContain('diffuseColor.a *= mix( 1.0, vColor.a, sankeyFade );')
  })

  it('is given a program of its own, apart from the plain material', () => {
    const material = new MeshBasicMaterial({ vertexColors: true })
    const plain = material.customProgramCacheKey()
    fadesByPoint(material, { value: 0 })
    expect(material.customProgramCacheKey()).not.toBe(plain)
  })
})
