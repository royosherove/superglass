import { describe, expect, it } from 'vitest'
import { isNeverRead, NEVER_READ } from './neverRead'
import type { NeverRead } from './neverRead'

describe('the list of the files that are told and never read', () => {
  it('holds no row yet: no word is such a file', () => {
    expect(NEVER_READ).toEqual([])
    for (const word of ['drawio', 'unknown', 'visioOld', 'constructor', '__proto__']) expect(isNeverRead(word)).toBe(false)
  })

  it('knows the words of the rows that it is handed, and no word that every object answers to', () => {
    const rows: NeverRead[] = [{ word: 'oldPack', name: (lowerName) => lowerName.endsWith('.old'), endings: ['.old'], why: 'is a file that is not read' }]
    expect(['oldPack', 'drawio', 'constructor', 'toString'].map((word) => isNeverRead(word, rows))).toEqual([true, false, false, false])
  })
})
