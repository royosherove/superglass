// @vitest-environment jsdom
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { lettersStartNames } from '../../factory/words/leanLines'
import { memoryStorage } from '../../store/testkit'
import { messageLife } from '../../store/uiStore'

/*
 * The sentence that is said once in a browser to the hand that pressed one letter and closed the list of shapes
 * with Escape: when it is raised, its words, and that it counts as said only once it has lived its life.
 */

/** Under which key the browser keeps that it was said; and the command of the list of commands, whose key it names. */
const KEPT = 'superglass.lean.lettersSaid'
const FIND = 'help.palette'

/** The interface's store of the page that is loaded now. */
let ui: typeof import('../../store/uiStore').useUI

const messages = () => ui.getState().toasts.map((toast) => toast.message)
const takeDown = () => ui.getState().toasts.forEach((toast) => ui.getState().dismissToast(toast.id))
const kept = () => localStorage.getItem(KEPT)

/** A page newly loaded in the simple UI (`lean`) or the classic one (`full`), the list of commands with a key or with none: nothing raised yet, what the browser keeps read anew. Answers the list's word and the sentence as it is said there. */
async function page(shell: 'lean' | 'full' = 'lean', keys: string[] = ['Mod+K']) {
  vi.resetModules()
  ui = (await import('../../store/uiStore')).useUI
  const { registerCommands, shortcutLabel } = await import('../../commands/registry')
  registerCommands([{ id: FIND, title: 'Find a command', group: 'Help', keys, run: () => {} }])
  ;(await import('../../store/shellChoice')).startShell(shell)
  return { takenBack: (await import('./lettersSaid')).oneLetterTakenBack, said: lettersStartNames(shortcutLabel(FIND)) }
}

beforeEach(() => {
  vi.stubGlobal('localStorage', memoryStorage())
  vi.useFakeTimers()
})

afterEach(() => {
  vi.useRealTimers()
  vi.unstubAllGlobals()
})

describe('the sentence of the letters, said once in a browser', () => {
  it('is said when one letter is taken back, with the key that the registry prints for the list of commands; a second while it is up says no second one, and it counts as said only when it has lived its life', async () => {
    const { takenBack, said } = await page()
    expect(said).toMatch(/^Letters start a shape’s name\. For shortcuts instead: press \S+ and choose “Typed letters run shortcuts”\.$/)
    expect([messages(), kept()]).toEqual([[], null])
    takenBack()
    takenBack()
    expect(messages()).toEqual([said])
    vi.advanceTimersByTime(messageLife(said) - 101)
    expect(kept()).toBeNull()
    vi.advanceTimersByTime(1)
    expect(kept()).toBe('on')
    takeDown()
    takenBack()
    expect(messages()).toEqual([])
  })

  it('stays owed where it was taken down before its life ended, and is said at the next such Escape: three times at the most in one loading of the page', async () => {
    const { takenBack, said } = await page()
    for (let time = 1; time <= 4; time++) {
      takenBack()
      expect(messages(), `time ${time}`).toEqual(time <= 3 ? [said] : [])
      takeDown()
      vi.advanceTimersByTime(messageLife(said))
      expect(kept(), `time ${time}`).toBeNull()
    }
  })

  it('is never said again in a browser that keeps it as said, in a new loading of the page too', async () => {
    const first = await page()
    first.takenBack()
    vi.advanceTimersByTime(messageLife(first.said))
    expect(kept()).toBe('on')
    takeDown()
    const { takenBack } = await page()
    takenBack()
    expect(messages()).toEqual([])
  })

  it('is not said while the stage is presented, and is still owed after it', async () => {
    const { takenBack, said } = await page()
    ui.setState({ presenting: true })
    takenBack()
    expect(messages()).toEqual([])
    ui.setState({ presenting: false })
    takenBack()
    expect(messages()).toEqual([said])
  })

  it('names the list of commands where that list has no key', async () => {
    const { takenBack, said } = await page('lean', [])
    takenBack()
    expect([said, messages()]).toEqual(['Letters start a shape’s name. For shortcuts instead: choose “Typed letters run shortcuts” in the list of commands.', [said]])
  })

  it('says nothing and keeps nothing in the classic UI', async () => {
    const { takenBack, said } = await page('full')
    takenBack()
    vi.advanceTimersByTime(messageLife(said))
    expect([messages(), kept()]).toEqual([[], null])
  })
})
