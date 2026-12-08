import { describe, expect, it } from 'vitest'
import { typesText } from './chord'

const key = (name: string, held: Partial<Pick<KeyboardEvent, 'metaKey' | 'ctrlKey' | 'altKey'>> = {}) => ({ key: name, metaKey: false, ctrlKey: false, altKey: false, ...held })

describe('typesText: what the app reckons as typing', () => {
  it('is a key of one character: a letter, a capital, a digit, a sign, Space, and one that needs two units of text', () => {
    for (const name of ['a', 'G', '7', ':', '/', 'é', ' ', '𝒳']) expect(typesText(key(name)), name).toBe(true)
  })

  it('is no named key, unless the caller counts it as typing', () => {
    const corrects = new Set(['Enter', 'Backspace', 'Delete'])
    for (const name of ['Enter', 'Backspace', 'Delete', 'Tab', 'Escape', 'ArrowLeft', 'F2', 'Shift', 'Dead']) expect(typesText(key(name)), name).toBe(false)
    expect(['Enter', 'Backspace', 'Delete', 'Tab', 'ArrowLeft'].map((name) => typesText(key(name), corrects))).toEqual([true, true, true, false, false])
  })

  it('is nothing pressed with ⌘, Ctrl or Alt held: that is a command\'s chord, a counted key too', () => {
    for (const held of [{ metaKey: true }, { ctrlKey: true }, { altKey: true }]) {
      expect([typesText(key('a', held)), typesText(key('Backspace', held), new Set(['Backspace']))], JSON.stringify(held)).toEqual([false, false])
    }
  })
})
