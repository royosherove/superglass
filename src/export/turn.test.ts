import { describe, expect, it } from 'vitest'
import { aTurnOfThePage } from './turn'

describe('a turn of the page', () => {
  it('lets a task that the page had waiting run: a row of awaited answers alone never does', async () => {
    let ran = false
    setTimeout(() => {
      ran = true
    }, 0)
    for (let answered = 0; answered < 1_000; answered += 1) await Promise.resolve()
    expect(ran).toBe(false)
    for (let turn = 0; !ran && turn < 100_000; turn += 1) await aTurnOfThePage()
    expect(ran).toBe(true)
  })
})
