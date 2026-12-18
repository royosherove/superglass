import { describe, expect, it } from 'vitest'
import { LINE_COLORS } from '../../model/defaults'
import { lineColor } from '../../samples/palette'
import { START_COLOR } from './startMark'

describe('the colour of the shape that a view starts at', () => {
  it('is the red of the palette of lines, which the example gives to its flow that nothing checks', () => {
    expect(START_COLOR).toBe(lineColor('red'))
    expect(LINE_COLORS.map((swatch) => swatch.color)).toContain(START_COLOR)
  })
})
