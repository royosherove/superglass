import { describe, expect, it } from 'vitest'
import { createDocument } from '../model/defaults'
import { OpError } from './fields'
import { applyOps } from './ops'

const levelAfter = (...levels: unknown[]): number | undefined => applyOps(createDocument('Drawing'), levels.map((dimLevel) => ({ op: 'setSettings', dimLevel }))).doc.settings.dimLevel
function refusal(dimLevel: unknown): string {
  try {
    applyOps(createDocument('Drawing'), [{ op: 'setSettings', dimLevel }])
  } catch (error) {
    expect(error).toBeInstanceOf(OpError)
    return (error as OpError).message
  }
  return ''
}

describe('setSettings "dimLevel": how far the rest steps back while a step is lit', () => {
  it('a share is written into the drawing; the quarter of before is one of them', () => {
    expect(levelAfter(0.25)).toBe(0.25)
    expect([levelAfter(0.1), levelAfter(0.9)]).toEqual([0.1, 0.9])
  })

  it('"auto" takes the drawing\'s own level away again: the level is then reckoned from the background', () => {
    const { doc } = applyOps(createDocument('Drawing'), [{ op: 'setSettings', dimLevel: 0.25 }, { op: 'setSettings', dimLevel: 'auto' }])
    expect('dimLevel' in doc.settings).toBe(false)
    expect(levelAfter('auto')).toBeUndefined()
  })

  it('another setting leaves the level as it was', () => {
    const { doc } = applyOps(createDocument('Drawing'), [{ op: 'setSettings', dimLevel: 0.4 }, { op: 'setSettings', background: 'paper' }])
    expect(doc.settings.dimLevel).toBe(0.4)
  })

  it.each([0.05, 0.95, 4, 'dark', true])('%s is refused in words that say what can be written', (wrong) => {
    expect(refusal(wrong)).toBe(
      `ops[0] (setSettings): "dimLevel" must be "auto" (reckoned from the background) or a number from 0.1 (the rest nearly gone) to 0.9 (the rest almost as drawn), not ${JSON.stringify(wrong)}.`,
    )
  })
})
