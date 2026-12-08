import { describe, expect, it } from 'vitest'
import { DIM_LEVEL } from '../model/dimSetting'
import { parseDocument } from '../model/validate'
import { at, full, problems } from './testing/documents'

/** The fixture with its level of the step back written as `value`; left out for undefined. */
function withLevel(value: unknown): ReturnType<typeof full> {
  const doc = full()
  if (value === undefined) delete at(doc, 'settings').dimLevel
  else at(doc, 'settings').dimLevel = value
  return doc
}
const read = (value: unknown) => {
  const { doc, warnings } = parseDocument(withLevel(value))
  return { level: doc.settings.dimLevel, said: warnings.filter((warning) => warning.includes('dimLevel')) }
}

describe('a drawing\'s own level of the step back, in a file', () => {
  it('a share is kept as it is written', () => {
    expect(read(0.25)).toEqual({ level: 0.25, said: [] })
    expect(read(DIM_LEVEL.least).level).toBe(0.1)
    expect(read(DIM_LEVEL.most).level).toBe(0.9)
  })

  it('"auto" and nothing written are the same: no level is kept, and nothing is said', () => {
    expect(read('auto')).toEqual({ level: undefined, said: [] })
    expect(read(undefined)).toEqual({ level: undefined, said: [] })
    expect('dimLevel' in parseDocument(withLevel('auto')).doc.settings).toBe(false)
  })

  it('a share outside the bounds is brought to the nearer bound, and said', () => {
    expect(read(0)).toEqual({ level: 0.1, said: ['Settings: "dimLevel" was 0, raised to 0.1.'] })
    expect(read(4)).toEqual({ level: 0.9, said: ['Settings: "dimLevel" was 4, limited to 0.9.'] })
  })

  it('what is no share and not "auto" is dropped, and said', () => {
    expect(read('dark')).toEqual({ level: undefined, said: ['Settings: "dimLevel" was "dark", not a usable number; ignored.'] })
    expect(read(true).level).toBeUndefined()
  })

  it('the judge of a kept document refuses a level outside the bounds and one that is no number', () => {
    const kept = parseDocument(withLevel(0.4)).doc
    expect(problems(kept)).toEqual([])
    for (const wrong of [0.05, 0.95, 'auto', null]) {
      expect(problems({ ...kept, settings: { ...kept.settings, dimLevel: wrong as number } }).length, String(wrong)).toBeGreaterThan(0)
    }
  })
})
