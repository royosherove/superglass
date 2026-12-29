import { describe, expect, it } from 'vitest'
import { listWords } from './listWords'

describe('listWords', () => {
  it.each([
    [[], ''],
    [['Queue'], 'Queue'],
    [['Queue', 'Worker'], 'Queue and Worker'],
    [['Queue', 'Worker', 'Store'], 'Queue, Worker and Store'],
  ])('says %j as a sentence lists it', (names, said) => {
    expect(listWords(names)).toBe(said)
  })

  it('writes "or" before the last name where that is asked', () => {
    expect(listWords([], 'or')).toBe('')
    expect(listWords(['Queue'], 'or')).toBe('Queue')
    expect(listWords(['Queue', 'Worker'], 'or')).toBe('Queue or Worker')
    expect(listWords(['Queue', 'Worker', 'Store'], 'or')).toBe('Queue, Worker or Store')
  })

  it('leaves the list that it is handed as it was', () => {
    const names = Object.freeze(['Queue', 'Worker', 'Store'])
    expect(listWords(names)).toBe('Queue, Worker and Store')
  })
})
