import { describe, expect, it, vi } from 'vitest'
import { FILES_UPDATED, LOOK_AGAIN_MS, TRIES, TRY_AGAIN_MS, watchFiles } from './filesUpdated'
import type { FilesUpdatedDeps } from './filesUpdated'
import type { PressedHere } from './pressed'
import { UPDATED_ELSEWHERE } from './versionNow'

type Answer = Awaited<ReturnType<FilesUpdatedDeps['health']>>
const there = (filesVersion?: string): Answer => ({ answer: 'there', folder: '/srv/diagrams', ...(filesVersion === undefined ? {} : { filesVersion }) })

/** A page whose server answers what the row says, with a clock and a person who comes back to the window. */
async function page(first: Answer, pressed: PressedHere | null = null) {
  let answer = first
  let at = 0
  let came = (_line?: boolean): void => undefined
  let mine = pressed
  let due: (() => void) | null = null
  const reloads: string[] = []
  const asked: boolean[] = []
  const said: string[] = []
  const end = watchFiles({
    health: async (again) => {
      asked.push(again)
      return answer
    },
    onReturn: (heard) => {
      came = heard
      return () => void (came = () => undefined)
    },
    say: (sentence, reload) => void (reload ? reloads : said).push(sentence),
    pressed: () => mine,
    forget: () => void (mine = null),
    later: (run, ms) => {
      expect(ms).toBe(TRY_AGAIN_MS)
      due = run
      return () => void (due = null)
    },
    now: () => at,
  })
  const returns = async (answers: Answer, after = LOOK_AGAIN_MS, line = false): Promise<void> => {
    answer = answers
    at += after
    came(line)
    await vi.dynamicImportSettled()
  }
  // The first look is answered before a person comes back.
  await vi.dynamicImportSettled()
  return { asked, said, reloads, returns, end, pressed: () => mine, waits: () => due !== null, again: async (answers: Answer) => {
    answer = answers
    const run = due
    due = null
    run?.()
    await vi.dynamicImportSettled()
  } }
}

describe('the sentence that the files of the app were updated', () => {
  it('is said when a person comes back to the window after the update, once for each version', async () => {
    const { asked, said, returns } = await page(there())
    await returns(there())
    expect(said).toEqual([])
    await returns(there('2.0.0'))
    await returns(there('2.0.0'))
    expect(said).toEqual(['The files of this app were updated. To use them, stop it and start it again.'])
    await returns(there('3.0.0'))
    expect(said).toEqual([FILES_UPDATED, FILES_UPDATED])
    // The first question reads what the page knows of its server; every later one is asked anew.
    expect(asked).toEqual([false, true, true, true, true])
  })

  it('is said again where the app was started anew in between and its files were updated once more', async () => {
    const { said, returns } = await page(there('2.0.0'))
    await returns(there())
    await returns(there('2.0.0'))
    expect(said).toHaveLength(2)
  })

  it('asks a server once for a window that is left and entered in one go, and never one that did not answer before', async () => {
    const quick = await page(there())
    await quick.returns(there(), 0)
    await quick.returns(there(), LOOK_AGAIN_MS - 1)
    expect(quick.asked).toHaveLength(1)
    const plain = await page({ answer: 'not-there', folder: null })
    await plain.returns(there('2.0.0'))
    expect([plain.asked.length, plain.said]).toEqual([1, []])
  })

  it('says nothing once the page has let go', async () => {
    const { said, returns, end } = await page(there())
    end()
    await returns(there('2.0.0'))
    expect(said).toEqual([])
  })
})

describe('the sentence that another version of the app answers', () => {
  const runs = (version: string, filesVersion?: string): Answer => ({ ...there(filesVersion), version })
  const back = [0, true] as const

  it('is said with the way to load the page again as the line to the server is back, however soon, once for each version', async () => {
    const { said, reloads, returns } = await page(runs('1.0.0'))
    await returns(runs('1.0.0'), ...back)
    expect(reloads).toEqual([])
    await returns(runs('2.0.0'), ...back)
    await returns(runs('2.0.0'), ...back)
    expect([reloads, said]).toEqual([[UPDATED_ELSEWHERE], []])
    await returns(runs('3.0.0'))
    expect(reloads).toHaveLength(2)
  })

  it('is not said by the page that was pressed: it loads itself again', async () => {
    const { reloads, returns, pressed } = await page(runs('1.0.0'), { version: '2.0.0', then: [] })
    await returns(runs('2.0.0'), ...back)
    expect([reloads, pressed()?.version]).toEqual([[], '2.0.0'])
  })

  it('that page, loaded again, says once which version runs, with what is left to do', async () => {
    const { said, returns, pressed } = await page(runs('2.0.0'), { version: '2.0.0', then: ['Type /mcp.'] })
    expect([said, pressed()]).toEqual([['Superglass 2.0.0 runs now. Type /mcp.'], null])
    await returns(runs('2.0.0'), ...back)
    expect(said).toHaveLength(1)
  })

  it('is asked after again where a busy server did not answer as the line came back, a few times at the most', async () => {
    const { asked, reloads, returns, again, waits } = await page(runs('1.0.0'))
    const none: Answer = { answer: 'no-answer', folder: null }
    await returns(none, ...back)
    await again(runs('2.0.0'))
    expect([reloads, waits()]).toEqual([[UPDATED_ELSEWHERE], false])
    const before = asked.length
    await returns(none, ...back)
    for (let turn = 0; turn < 2 * TRIES; turn++) await again(none)
    expect([asked.length - before, waits()]).toEqual([1 + TRIES, false])
  })
})
