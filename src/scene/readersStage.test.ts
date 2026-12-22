import { describe, expect, it } from 'vitest'
import { aReaderLooks, stageIsAReaders } from './readersStage'

describe('the word for the stage of a reader', () => {
  it('is not said until a reader looks, and stands from then on', () => {
    const before = stageIsAReaders()
    aReaderLooks()
    aReaderLooks()
    expect([before, stageIsAReaders()]).toEqual([false, true])
  })
})
