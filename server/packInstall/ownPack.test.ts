import { describe, expect, it } from 'vitest'
import { packFacts } from '../../src/model/packFacts'
import { packOfTheApp } from './ownPack'

describe('the pack of the app that an id names', () => {
  it('is each pack of shapes that comes with the app, under its own id', () => {
    const ids = packFacts().map(({ id }) => id)
    expect(ids).toContain('c4')
    expect(ids.map(packOfTheApp)).toEqual(ids)
  })

  it('is found by an id that a disk holds under the same name: capitals', () => {
    expect([packOfTheApp('C4'), packOfTheApp('Cloud')]).toEqual(['c4', 'cloud'])
  })

  it('is none for an id that no pack of the app has', () => {
    expect([packOfTheApp('hello'), packOfTheApp('c4 '), packOfTheApp(''), packOfTheApp('toString')]).toEqual([undefined, undefined, undefined, undefined])
  })
})
