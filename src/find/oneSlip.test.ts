import { describe, expect, it } from 'vitest'
import { isOneSlipOf, wordSlippedFrom } from './oneSlip'

describe('a word that was typed with one slip of the finger', () => {
  it('has a letter left out, typed twice, typed for another, or changed in place with the one beside it', () => {
    for (const typed of ['oastery', 'rostery', 'roaster', 'rroastery', 'roasstery', 'roasteryy', 'rpastery', 'roasteru', 'raostery', 'roasetry', 'roasteyr']) expect(isOneSlipOf(typed, 'roastery'), typed).toBe(true)
    expect(isOneSlipOf('canery', 'cannery')).toBe(true)
  })

  it('is not the word itself, nor one with two slips, nor one with another letter more', () => {
    for (const typed of ['roastery', 'rstery', 'raosteyr', 'rpastwry', 'roasterys', 'roasxtery', 'yretsaor', '']) expect(isOneSlipOf(typed, 'roastery'), typed).toBe(false)
  })

  it('is of a word of five letters or more, so what is typed has four at the least', () => {
    for (const typed of ['bakes', 'bakr', 'aker', 'bake']) expect(isOneSlipOf(typed, 'baker'), typed).toBe(true)
    for (const [typed, word] of [['bkr', 'baker'], ['ovn', 'oven'], ['milll', 'mill'], ['ovne', 'oven']]) expect(isOneSlipOf(typed, word), typed).toBe(false)
  })

  it('never differs in a digit or a mark: that is another name', () => {
    for (const [typed, word] of [['oven12', 'oven13'], ['oven12', 'oven21'], ['oven1', 'oven12'], ['oven122', 'oven12'], ['rye/oat', 'rye-oat'], ['oven-rye', 'ovenrye']]) expect(isOneSlipOf(typed, word), typed).toBe(false)
    expect(isOneSlipOf('ovne12', 'oven12')).toBe(true)
  })

  it('is read in any alphabet', () => {
    expect(isOneSlipOf('пекаря', 'пекарня')).toBe(true)
    expect(isOneSlipOf('brulée', 'brûlée')).toBe(true)
  })
})

describe('the word of a name that was typed so', () => {
  it('is what stands between two blanks, or a part of it between its marks', () => {
    expect(wordSlippedFrom('west flour-mill roastery', 'raostery')).toBe('roastery')
    expect(wordSlippedFrom('the bakers’ oven', 'bakrs')).toBe('bakers')
    expect(wordSlippedFrom('the baker', 'bakr')).toBe('baker')
    expect(wordSlippedFrom('the sugar/butter shelf', 'buter')).toBe('butter')
    expect(wordSlippedFrom('the sugar/butter shelf', 'sugar/buter')).toBe('sugar/butter')
  })

  it('is the first of them, and none where no word of the name is one slip away', () => {
    expect(wordSlippedFrom('baked bakes', 'baker')).toBe('baked')
    for (const [key, typed] of [['', 'baker'], ['flour mill', 'baker'], ['baker', 'baker'], ['bike shop', 'bikke']]) expect(wordSlippedFrom(key, typed), typed).toBeUndefined()
  })
})
