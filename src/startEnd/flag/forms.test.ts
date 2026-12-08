import { describe, expect, it } from 'vitest'
import { boxAcross, FLAG_FORMS, flagBox, GROWS_AT, SHRINKS_UNDER, sizeForRoom } from './forms'

describe('the sizes of a start or an end flag', () => {
  it('are the table: box, pole, cloth and chequer of Small, Medium and Large', () => {
    expect(FLAG_FORMS.small).toEqual({ box: { width: 20, height: 26 }, pole: 2, cloth: { width: 18, height: 12 }, chequer: { across: 2, down: 2 } })
    expect(FLAG_FORMS.medium).toEqual({ box: { width: 26, height: 32 }, pole: 2, cloth: { width: 24, height: 16 }, chequer: { across: 2, down: 2 } })
    expect(FLAG_FORMS.large).toEqual({ box: { width: 38, height: 46 }, pole: 2, cloth: { width: 36, height: 24 }, chequer: { across: 3, down: 2 } })
  })

  it.each(['small', 'medium', 'large'] as const)('a %s box is its pole and its cloth side by side, and a square of its chequer is 4 px wide or more at a third', (size) => {
    const { box, pole, cloth, chequer } = FLAG_FORMS[size]
    expect(pole + cloth.width).toBe(box.width)
    if (size !== 'small') expect(cloth.width / chequer.across / 3).toBeGreaterThanOrEqual(4)
  })

  it('a flag with two cloths is taller by one cloth and no wider', () => {
    expect(flagBox('small', 'both')).toEqual({ width: 20, height: 38 })
    expect(flagBox('medium', 'both')).toEqual({ width: 26, height: 48 })
    expect(flagBox('large', 'both')).toEqual({ width: 38, height: 70 })
    expect(flagBox('medium', 'start')).toEqual(FLAG_FORMS.medium.box)
    expect(flagBox('large', 'end')).toEqual(FLAG_FORMS.large.box)
  })

  it('is Large where the shape is 64 px wide or more and Medium below', () => {
    expect(sizeForRoom(132, null, 'large')).toBe('large')
    expect(sizeForRoom(GROWS_AT, null, 'large')).toBe('large')
    expect(sizeForRoom(GROWS_AT - 1, null, 'large')).toBe('medium')
    expect(sizeForRoom(24, null, 'large')).toBe('medium')
  })

  it('keeps the size it wore between 56 and 64 px: it grows at 64 and shrinks under 56', () => {
    expect(sizeForRoom(60, 'medium', 'large')).toBe('medium')
    expect(sizeForRoom(60, 'large', 'large')).toBe('large')
    expect(sizeForRoom(SHRINKS_UNDER, 'large', 'large')).toBe('large')
    expect(sizeForRoom(SHRINKS_UNDER - 1, 'large', 'large')).toBe('medium')
    expect(sizeForRoom(GROWS_AT, 'medium', 'large')).toBe('large')
  })

  it('drawn narrower than its table has it keeps its form, in whole pixels, and is never drawn larger than the table', () => {
    expect(boxAcross(flagBox('large', 'start'), 19)).toEqual({ width: 19, height: 23 })
    expect(boxAcross(flagBox('large', 'both'), 19)).toEqual({ width: 19, height: 35 })
    expect(boxAcross(flagBox('medium', 'end'), 4)).toEqual({ width: 4, height: 5 })
    expect(boxAcross(flagBox('large', 'start'), 60)).toEqual({ width: 38, height: 46 })
  })

  it('is never larger than the most a person chose, and Small only where a person chose it', () => {
    expect(sizeForRoom(132, null, 'medium')).toBe('medium')
    expect(sizeForRoom(132, 'large', 'medium')).toBe('medium')
    expect(sizeForRoom(132, null, 'small')).toBe('small')
    expect(sizeForRoom(24, null, 'small')).toBe('small')
    expect(sizeForRoom(24, 'small', 'large')).toBe('medium')
    expect(sizeForRoom(132, 'small', 'large')).toBe('large')
  })
})
