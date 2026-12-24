import { describe, expect, it } from 'vitest'
import { FROM_THE_FRONT, headingFor } from './phoneView'

describe('the heading of a diagram that is shown for a phone', () => {
  it('is near the front in an upright frame, and the corner, as everywhere else, in a wide one', () => {
    expect([[390, 508], [360, 404], [390, 844], [414, 342]].map(([width, height]) => headingFor({ width, height }))).toEqual(Array(4).fill(FROM_THE_FRONT))
    expect([[590, 342], [844, 390]].map(([width, height]) => Math.round(headingFor({ width, height })))).toEqual([35, 35])
  })
})
