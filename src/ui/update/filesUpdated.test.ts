import { describe, expect, it, vi } from 'vitest'
import { FILES_UPDATED, LOOK_AGAIN_MS, watchFiles } from './filesUpdated'
import type { FilesUpdatedDeps } from './filesUpdated'

type Answer = Awaited<ReturnType<FilesUpdatedDeps['health']>>
const there = (filesVersion?: string): Answer => ({ answer: 'there', folder: '/srv/diagrams', ...(filesVersion === undefined ? {} : { filesVersion }) })

/** A page whose server answers what the row says, with a clock and a person who comes back to the window. */
async function page(first: Answer) {
  let answer = first
  let at = 0
  let came = (): void => undefined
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
    say: (sentence) => void said.push(sentence),
    now: () => at,
  })
  const returns = async (answers: Answer, after = LOOK_AGAIN_MS): Promise<void> => {
    answer = answers
    at += after
    came()
    await vi.dynamicImportSettled()
  }
  // The first look is answered before a person comes back.
  await vi.dynamicImportSettled()
  return { asked, said, returns, end }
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
