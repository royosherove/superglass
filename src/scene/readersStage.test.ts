import { describe, expect, it } from 'vitest'
import { aReaderLooks, handedToTheStage, handToTheStage, stageIsAReaders } from './readersStage'

describe('the word for the stage of a reader', () => {
  it('is not said until a reader looks, and stands from then on', () => {
    const before = stageIsAReaders()
    aReaderLooks()
    aReaderLooks()
    expect([before, stageIsAReaders()]).toEqual([false, true])
  })
})

describe('what is handed to the stage of a reader', () => {
  it('is nothing until somebody hands it, and each thing handed is one entry more: what was handed before stands', () => {
    expect(handedToTheStage()).toEqual({})
    const showsInside = async () => true
    const pointerLeaves = () => () => {}
    handToTheStage({ showsInside })
    handToTheStage({ pointerLeaves })
    expect(handedToTheStage()).toEqual({ showsInside, pointerLeaves })
    const other = async () => false
    const stands = () => []
    handToTheStage({ showsInside: other, stands })
    expect(handedToTheStage()).toEqual({ showsInside: other, pointerLeaves, stands })
  })
})
