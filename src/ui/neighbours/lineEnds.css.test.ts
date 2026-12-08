import { describe, expect, it } from 'vitest'
import { declarations, sheet } from '../../styles/testing/sheet'

/*
 * The two ends of a connector are tiles of the map, in a part that never wears the map's class: the sizes a
 * tile and a stroke read are said a second time on that part. Held by the sheet's text: each is the map's own
 * figure, so that one cannot drift from the other.
 */

const css = sheet('ui/neighbours/neighbours.css')
const map = declarations(css, '.neighbours')
const ends = declarations(css, '.line-ends')

describe('the sizes of the two ends of a connector', () => {
  it.each(['--neighbours-picture', '--neighbours-gap', '--neighbours-tile-pad', '--neighbours-small', '--neighbours-stroke'])('%s is the map’s', (size) => {
    expect(ends.get(size)).toBeDefined()
    expect(ends.get(size)).toBe(map.get(size))
  })

  it('restates no other size of the map: what the rows of a map count by is the map’s alone', () => {
    expect([...ends.keys()].filter((name) => name.startsWith('--')).sort()).toEqual(['--neighbours-gap', '--neighbours-picture', '--neighbours-small', '--neighbours-stroke', '--neighbours-tile-pad'])
  })

  it('the stroke stands in the row, between the two tiles, at the middle of their pictures', () => {
    const stroke = declarations(css, '.line-ends > .neighbours__stroke')

    expect(stroke.get('position')).toBe('static')
    expect(stroke.get('margin-top')).toBe('calc(1px + var(--neighbours-tile-pad) + var(--neighbours-picture) / 2)')
  })

  it('fills the card’s inner width, as the three columns of the map do: a connector’s card is as wide as a shape’s', () => {
    expect(ends.get('width')).toBe('calc(var(--whatis-width) - 2 * var(--whatis-pad))')
    expect(ends.get('max-width')).toBe('100%')
  })

  it('is parted from what the card says above it by a hairline, as the map is', () => {
    expect([ends.get('margin-top'), ends.get('padding-top'), ends.get('border-top')]).toEqual([map.get('margin-top'), '0.5em', map.get('border-top')])
    expect(map.get('--neighbours-air-over')).toBe('0.5em')
  })
})
