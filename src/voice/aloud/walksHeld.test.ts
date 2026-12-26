import { describe, expect, it } from 'vitest'
import { leftAsWritten } from './linesAsWritten'
import { TEXTS_FOR_WALKS } from './testing/madeForWalks'
import { LEFT_OUT, ROUNDS_MOST, withoutSecrets } from './withoutSecrets'

const MOST = 1_000_000

/** A number of 32 bits that changes with every sign of what it is handed and with their order. */
function mixed(into: number, said: string): number {
  let mix = into
  for (let at = 0; at < said.length; at++) mix = Math.imul(mix ^ said.charCodeAt(at), 16777619) >>> 0
  return mix
}

/** What the walk of the lines as written says of each text: the places that it leaves out, how often it asked and how many signs it handed on. */
function asWritten(texts: readonly string[]): Record<string, number> {
  const sum = { texts: texts.length, linesLeftOut: 0, sentenceAlone: 0, asked: 0, signs: 0, mark: 2166136261 }
  for (const text of texts) {
    const [asked, walked] = [{ times: 0 }, { signs: 0 }]
    const left = leftAsWritten(text, LEFT_OUT, ROUNDS_MOST, asked, walked)
    const places = left === null ? 'none' : [...left].sort((one, other) => one - other).join(' ')
    sum.linesLeftOut += left?.size ?? 0
    if (left === null) sum.sentenceAlone++
    sum.asked += asked.times
    sum.signs += walked.signs
    sum.mark = mixed(sum.mark, `${places}|${asked.times}|${walked.signs}\n`)
  }
  return sum
}

/** What all walks together make of each text: what comes back, how often they asked and how many signs they handed on. */
function freed(texts: readonly string[]): Record<string, number> {
  const sum = { texts: texts.length, another: 0, sentenceAlone: 0, asked: 0, signs: 0, mark: 2166136261 }
  for (const text of texts) {
    const asked: { times: number; signs?: number } = { times: 0 }
    const back = withoutSecrets(text, MOST, asked)
    if (back !== text) sum.another++
    if (back === LEFT_OUT) sum.sentenceAlone++
    sum.asked += asked.times
    sum.signs += asked.signs ?? 0
    sum.mark = mixed(sum.mark, `${back}|${asked.times}|${asked.signs}\n`)
  }
  return sum
}

describe('what the walks leave out of the made texts', () => {
  it('the walk of the lines as written: the same places, askings and signs for each text', () => {
    expect(asWritten(TEXTS_FOR_WALKS)).toEqual({ texts: 8823, linesLeftOut: 10542, sentenceAlone: 2, asked: 18371, signs: 37639237, mark: 1839397267 })
  }, 120_000)

  it('all walks together: the same answer, askings and signs for each text', () => {
    expect(freed(TEXTS_FOR_WALKS)).toEqual({ texts: 8823, another: 7116, sentenceAlone: 553, asked: 49358, signs: 83526276, mark: 2946512349 })
  }, 120_000)
})
