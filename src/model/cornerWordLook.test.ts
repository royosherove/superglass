import { beforeAll, describe, expect, it } from 'vitest'
import { CLASSIC_THEME, registerShapeTheme } from '../art/registry'
import { createNode } from './defaults'
import { cornerDrawn, CUT_CORNER } from './radiusWord'
import { restyleNode } from './themes'
import type { NodeStyle } from './types'
import { knownNodeStyle } from './validate'

const PENNANT = '<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 120 80" data-height="16"><path d="M10 10 H110 L80 40 L110 70 H10 Z" fill="#1d4e89" data-role="body"/></svg>'

beforeAll(() => {
  registerShapeTheme({ id: 'quays', name: 'Quays', description: 'A theme for tests.' }, { slack: PENNANT })
})

const box = (corner?: string) => createNode({ layerId: 'base', kind: 'box', style: corner === undefined ? { radius: 12 } : { radius: 12, corner } })

describe('the word for the corners of a shape is of its look', () => {
  it('a copied look carries the word with the radius, over the word of the shape that takes it', () => {
    expect(knownNodeStyle(box(CUT_CORNER).style)).toMatchObject({ radius: 12, corner: CUT_CORNER })
    expect(knownNodeStyle(box(CUT_CORNER).style, box('notch-2').style).corner).toBe(CUT_CORNER)
    expect(knownNodeStyle(box('notch-2').style, box(CUT_CORNER).style).corner).toBe('notch-2')
    expect(knownNodeStyle(box(CUT_CORNER).style, box().style).corner).toBe(CUT_CORNER)
  })

  it('a copied look that says none leaves none on the shape that takes it', () => {
    expect('corner' in knownNodeStyle(box().style, box(CUT_CORNER).style)).toBe(false)
  })

  it('a word under a name that no build knows does not travel with a look, where the word for the corners does', () => {
    const twin = { ...box().style, bevel: CUT_CORNER } as NodeStyle
    expect('bevel' in knownNodeStyle(twin)).toBe(false)
    expect('bevel' in knownNodeStyle(twin, box().style)).toBe(false)
  })

  it('a switch of the shape theme and back leaves the word: the icon answers nothing, and the box answers again', () => {
    const shape = createNode({ layerId: 'base', concept: 'slack', theme: CLASSIC_THEME, style: { radius: 9, corner: CUT_CORNER } })
    expect([shape.kind, cornerDrawn(shape.kind, shape.size, shape.style)]).toEqual(['roundedBox', { size: 9, cut: true }])

    const icon = restyleNode(shape, CLASSIC_THEME, 'quays')
    expect([icon.kind, icon.style.corner, cornerDrawn(icon.kind, icon.size, icon.style)]).toEqual(['art', CUT_CORNER, undefined])

    const back = restyleNode(icon, 'quays', CLASSIC_THEME)
    expect([back.kind, back.style.corner, cornerDrawn(back.kind, back.size, back.style)]).toEqual(['roundedBox', CUT_CORNER, { size: 9, cut: true }])
  })
})
