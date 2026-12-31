import { describe, expect, it } from 'vitest'
import { saidOfSeveral } from './saidOfSeveral'

const FLAT = '"options.view" changed nothing.'

describe('what is said of several files', () => {
  it('says a sentence once where it is the same for all, and else behind those that it is said of', () => {
    expect(saidOfSeveral([{ label: 'oven', said: [FLAT, 'It is cold.'] }, { label: 'shop', said: [FLAT] }, { label: 'till', said: [FLAT, 'It is cold.'] }])).toEqual([FLAT, 'oven, till: It is cold.'])
    expect(saidOfSeveral([{ label: 'oven', said: [FLAT] }])).toEqual([FLAT])
  })

  it('says nothing where nothing is said, and keeps a sentence on one line', () => {
    expect(saidOfSeveral([{ label: 'oven', said: [] }, { label: 'shop', said: [] }])).toEqual([])
    expect(saidOfSeveral([{ label: 'oven', said: [`one${String.fromCodePoint(10)}two`] }])).toEqual(['one two'])
  })

  it('has eight lines at the most, and then counts what is left', () => {
    const many = Array.from({ length: 11 }, (_, at) => ({ label: `d${at}`, said: [`Its number is ${at}.`] }))
    const lines = saidOfSeveral(many)
    expect(lines).toHaveLength(9)
    expect(lines[7]).toBe('d7: Its number is 7.')
    expect(lines[8]).toBe('3 more sentences, of d8, d9, d10: ask for one of them alone to read what is said of it.')
    expect(saidOfSeveral(many.slice(0, 2), 1).at(-1)).toBe('1 more sentence, of d1: ask for one of them alone to read what is said of it.')
  })
})
