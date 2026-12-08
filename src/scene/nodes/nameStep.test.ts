import { afterEach, describe, expect, it } from 'vitest'
import { nameStep, setNameStep } from './nameStep'

describe('how far the name under a shape lies from where it rests', () => {
  afterEach(() => {
    setNameStep('a', 0)
    setNameStep('b', 0)
  })

  it('is nothing for a shape that was never told of: its name rests', () => {
    expect(nameStep('a')).toBe(0)
  })

  it('is what the name said last, in the drawing’s units, shape by shape', () => {
    setNameStep('a', 15.4)
    expect(nameStep('a')).toBe(15.4)
    expect(nameStep('b')).toBe(0)
    setNameStep('a', 7.7)
    setNameStep('b', 3)
    expect(nameStep('a')).toBe(7.7)
    expect(nameStep('b')).toBe(3)
  })

  it('is nothing again once the name is taken down or rests where it is drawn, and for a step that is no step', () => {
    setNameStep('a', 15.4)
    setNameStep('a', 0)
    expect(nameStep('a')).toBe(0)
    setNameStep('b', -2)
    expect(nameStep('b')).toBe(0)
    setNameStep('b', Number.NaN)
    expect(nameStep('b')).toBe(0)
  })
})
