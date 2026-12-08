import { describe, expect, it } from 'vitest'
import { declarations, sheet } from '../../styles/testing/sheet'

/**
 * What the stylesheet says of a decision's tag on the stage (./DecisionMarks.tsx, which places it by its middle).
 * What a window paints is measured in the app.
 */

const css = sheet('scene/decisions/tag.css')

describe('a tag on the stage', () => {
  it('is a block of its own: the box it is placed by is as tall as the tag, so a small tag stands level with its corner', () => {
    expect(declarations(css, '.decision-tag--on-stage').get('display')).toBe('flex')
  })
})
