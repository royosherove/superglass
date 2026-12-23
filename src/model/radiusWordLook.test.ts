import { beforeAll, describe, expect, it } from 'vitest'
import { CLASSIC_THEME, registerShapeTheme } from '../art/registry'
import { createNode } from './defaults'
import { radiusDrawn } from './radiusWord'
import { restyleNode } from './themes'
import { knownNodeStyle } from './validate'

const BUBBLE =
  '<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 110 90" data-height="18"><path d="M10 10 H100 V60 H40 L20 80 V60 H10 Z" fill="#4a154b" data-role="body"/></svg>'

beforeAll(() => {
  registerShapeTheme({ id: 'crates', name: 'Crates', description: 'A theme for tests.' }, { slack: BUBBLE })
})

const box = (radius?: number) => createNode({ layerId: 'base', kind: 'box', style: radius === undefined ? {} : { radius } })

describe('the radius of a shape is of its look', () => {
  it('a copied look carries the word, over the word of the shape that takes it', () => {
    expect(knownNodeStyle(box(12).style).radius).toBe(12)
    expect(knownNodeStyle(box(12).style, box(40).style).radius).toBe(12)
    expect(knownNodeStyle(box(12).style, box().style).radius).toBe(12)
  })

  it('a copied look that says none leaves none on the shape that takes it', () => {
    expect('radius' in knownNodeStyle(box().style, box(40).style)).toBe(false)
  })

  it('a switch of the shape theme and back leaves the word: the icon answers nothing, and the box answers again', () => {
    const shape = createNode({ layerId: 'base', concept: 'slack', theme: CLASSIC_THEME, style: { radius: 9 } })
    expect([shape.kind, radiusDrawn(shape.kind, shape.size, shape.style)]).toEqual(['roundedBox', 9])

    const icon = restyleNode(shape, CLASSIC_THEME, 'crates')
    expect([icon.kind, icon.style.radius, radiusDrawn(icon.kind, icon.size, icon.style)]).toEqual(['art', 9, undefined])

    const back = restyleNode(icon, 'crates', CLASSIC_THEME)
    expect([back.kind, back.style.radius, radiusDrawn(back.kind, back.size, back.style)]).toEqual(['roundedBox', 9, 9])
  })
})
