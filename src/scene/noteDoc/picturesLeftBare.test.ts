import { describe, expect, it } from 'vitest'
import { leftBare } from './picturesLeftBare'

describe('the pictures that a stage leaves bare', () => {
  it('are none on a stage where nobody waits', () => {
    expect(leftBare().count()).toBe(0)
  })

  it('are the sum of what each says, until it says otherwise', () => {
    const count = leftBare()
    const [slab, page] = [{}, {}]
    count.say(slab, 'photo', 1)
    count.say(page, 'note', 3)
    expect(count.count()).toBe(4)
    count.say(page, 'note', 2)
    expect(count.count()).toBe(3)
    count.say(slab, 'photo', 0)
    expect(count.count()).toBe(2)
  })

  it('are those of the shapes that a frame holds alone, where it does not hold the whole stage', () => {
    const count = leftBare()
    count.say({}, 'photo', 1)
    count.say({}, 'note', 3)
    count.say({}, undefined, 5)
    expect(count.count((shape) => shape === 'note')).toBe(3)
    expect(count.count((shape) => shape !== 'elsewhere')).toBe(4)
    expect(count.count(() => false)).toBe(0)
  })
})
