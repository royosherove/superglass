import { describe, expect, it } from 'vitest'
import { gridStyleOf } from './gridLook'

describe('the style that a grid is drawn in', () => {
  it('is the word of the drawing where it is lines or dots, and lines for any other value and for none', () => {
    expect(['dots', 'lines', undefined, 'hatch', 'DOTS', 'constructor', null, 7].map(gridStyleOf)).toEqual(['dots', 'lines', 'lines', 'lines', 'lines', 'lines', 'lines', 'lines'])
  })
})
