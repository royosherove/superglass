import { describe, expect, it, vi } from 'vitest'
import { ENGINE_LIMITS, SINGLE_LAPS } from '../../factory/engine/simulate'
import * as brandRead from '../../look/brandRead'
import { brandOf, CRUMB } from '../../look/testing/brandsMadeUp'
import { NOW_IN_BROWSER } from '../../remote/sync'
import * as figureWords from '../../solid/words'
import { CHAT_COULD_NOT_START } from '../../ui/agent/words'
import * as noAgentQuestion from './noAgentQuestion.ts'
import * as noApartEdit from './noApartEdit.ts'
import * as noBrandRead from './noBrandRead.ts'
import * as noFigureWords from './noFigureWords.ts'
import * as noRunEngine from './noRunEngine.ts'
import * as noRunReader from './noRunReader.ts'
import * as noServerTalk from './noServerTalk.ts'
import * as noViewReach from './noViewReach.ts'
import * as noWaitChain from './noWaitChain.ts'
import { refusedIn } from './stageText.ts'

describe('a function of a stand-in of a part that a still drawing never calls', () => {
  it.each([
    ['the talk with a server', noServerTalk],
    ['the reach into the view', noViewReach],
    ['the questions to an agent', noAgentQuestion],
    ['the engine of the runs', noRunEngine],
    ['the reader of a run', noRunReader],
    ['the waits of a run', noWaitChain],
    ['the way back of an edit into the file', noApartEdit],
  ])('says in a sentence what a still drawing cannot do, to its caller and to the console, where it is called: %s', (_part, standIn) => {
    const told = vi.spyOn(console, 'error').mockImplementation(() => {})
    const calls = Object.values(standIn).filter((door) => typeof door === 'function') as (() => unknown)[]
    const said = calls.map((call) => {
      try {
        return `answered ${String(call())}`
      } catch (thrown) {
        return (thrown as Error).message
      }
    })
    expect(said).not.toEqual([])
    for (const sentence of said) expect(sentence).toMatch(/^The viewer shows a still drawing: it cannot [a-z ]+\.$/)
    // A caller that catches what is thrown hides nothing: the console was told each sentence as it was said.
    expect(told.mock.calls).toEqual(said.map((sentence) => [sentence]))
    told.mockRestore()
  })
})

describe('the stand-in of the engine of the runs', () => {
  it('gives the limits of a run and the laps of a single piece of work as the engine itself says them: the readers of a drawing take both', () => {
    expect(noRunEngine.ENGINE_LIMITS).toEqual(ENGINE_LIMITS)
    expect(Object.keys(noRunEngine.ENGINE_LIMITS)).toEqual(Object.keys(ENGINE_LIMITS))
    expect(noRunEngine.SINGLE_LAPS).toBe(SINGLE_LAPS)
  })
})

describe('the stand-in of the reader of a brand', () => {
  it('keeps none of the brand of a drawing and says nothing of it: the colours stand at the shapes', () => {
    expect(noBrandRead.readBrandKept({ name: brandOf(CRUMB).name })).toEqual({ faults: [], warnings: [] })
    expect(noBrandRead.readBrandKept('no brand')).toEqual({ faults: [], warnings: [] })
  })

  it('gives the mark and the limits of a brand as the reader itself says them', () => {
    const said = ({ BRAND_FORMAT, BRAND_LIMITS, BRAND_VERSION }: typeof brandRead) => [BRAND_FORMAT, BRAND_LIMITS, BRAND_VERSION]
    expect(said(noBrandRead)).toEqual(said(brandRead))
  })
})

describe('the stand-in of the sentences about the parts of a figure', () => {
  it('has the empty sentence wherever the app says one: nobody writes a part in a still drawing', () => {
    const { partWords, ...others } = noFigureWords
    expect(Object.values(others).filter((said) => (typeof said === 'string' ? said : (said as () => string)()) !== '')).toEqual([])
    const about = partWords(3) as unknown as Record<string, () => string>
    expect(Object.keys(figureWords.partWords(3)).filter((sentence) => about[sentence]() !== '')).toEqual([])
  })
})

describe('a text of the stage that holds the talk with a server or with an agent', () => {
  it('is refused by the build: the sentence that the app says as it lets go of a workspace', () => {
    expect(refusedIn(`say(${JSON.stringify(NOW_IN_BROWSER)})`)).toEqual(['the talk with a server'])
  })

  it('is refused by the build: the sentence of a chat that could not start', () => {
    expect(refusedIn(`say(${JSON.stringify(CHAT_COULD_NOT_START)})`)).toEqual(['the chat with an agent'])
  })
})
