import { describe, expect, it } from 'vitest'
import { MONO_ADVANCE } from '../../look/mono'
import { EDGE_LABEL, estimateLabel } from './look'

const TEN = 'ten letter'

describe('the size of a label before the text renderer has measured it, by its font', () => {
  it('reckons every letter of the monospace font at the width that the font sets it', () => {
    expect(TEN).toHaveLength(10)
    expect(estimateLabel(TEN, 13, 'mono').width).toBe(10 * 13 * MONO_ADVANCE)
    expect(estimateLabel(TEN, 13, 'mono').width).toBe(78.2666015625)
  })

  it('answers for no font the number it answered before a font could be said', () => {
    expect(estimateLabel(TEN, 13)).toEqual({ width: 59.800000000000004, height: 13 * EDGE_LABEL.lineHeight })
  })

  it('keeps the height of the lines whatever the font, and is as wide as the longest line', () => {
    const usual = estimateLabel('one\nlonger', 13)
    expect(estimateLabel('one\nlonger', 13, 'mono')).toEqual({ width: 6 * 13 * MONO_ADVANCE, height: usual.height })
  })
})
