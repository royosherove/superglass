import { describe, expect, it } from 'vitest'
import { hasOfficialArt } from '../art'
import { ICON_MODES } from './choices'
import { createNode } from './defaults'
import { colourParts, drawnFill } from './shapeColours'
import type { IconMode, NodeItem } from './types'

/** A shape with the way its icon is drawn set. */
const inMode = (node: NodeItem, iconMode: IconMode): NodeItem => ({ ...node, style: { ...node.style, iconMode } })

describe.each(ICON_MODES)('a shape that asks for its icon as "%s"', (mode) => {
  it('is drawn in its own fill: a maker\'s official picture too, which is otherwise drawn in its maker\'s colours', () => {
    const made = createNode({ layerId: 'l', concept: 'aws-lambda', theme: 'tiles' })
    const lambda = { ...made, style: { ...made.style, fill: '#111827' } }
    expect(hasOfficialArt(lambda)).toBe(true)
    expect(drawnFill(lambda)).not.toBe('#111827')
    expect(drawnFill(inMode(lambda, mode))).toBe('#111827')
  })

  it('has the ink of its picture to choose, also where the picture is a ground with no sign on it', () => {
    const ground = createNode({ layerId: 'l', artSvg: '<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 100 100"><rect width="100" height="100" fill="#c2410c"/></svg>' })
    expect(ground.kind).toBe('art')
    expect(colourParts(ground).text).not.toContain('markColor')
    expect(colourParts(inMode(ground, mode)).text).toContain('markColor')
  })
})
