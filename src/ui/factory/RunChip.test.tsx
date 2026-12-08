// @vitest-environment jsdom
import { act } from 'react'
import { createRoot } from 'react-dom/client'
import type { Root } from 'react-dom/client'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { splitDefs } from '../../commands/meta'
import type { CommandDef } from '../../commands/meta'
import { registerCommands, unregisterCommands } from '../../commands/registry'
import type { ChipWords } from '../../factory'
import { KEEP_ARRIVING_TITLE, PLAY_ALL_TITLE } from '../../factory/words/loadTitles'
import { useUI } from '../../store/uiStore'
import { RunChip } from './RunChip'
import { registerWhatIfActions, WHAT_IFS_NOT_READY, whatIfActions } from './whatIfActions'

/**
 * The strip's line of what the lead waited for and its button, as the chip draws them (ai-factory-toc.md, T2.6).
 * The words are `chipWords`' (held word for word in src/factory/words/headlineWaits.test.ts) and are handed in
 * by the test here; the commands and the stores are the real ones.
 */

(globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }).IS_REACT_ACT_ENVIRONMENT = true

const PLAIN: ChipWords = { before: '', text: 'Done in 1.4 h, $2.10', tone: 'plain', after: '', busy: false, toFix: false }
const given = vi.hoisted(() => ({ words: null as unknown }))

vi.mock('../../factory', async (importOriginal) => ({
  ...(await importOriginal<object>()),
  chipWords: () => given.words,
}))

let host: HTMLDivElement
let root: Root

const part = (testid: string) => host.querySelector<HTMLElement>(`[data-testid="${testid}"]`)
const order = () => [...host.querySelectorAll<HTMLElement>('[data-testid="run-chip"] [data-testid]')].map((el) => el.dataset.testid)
const said = (): string[] => useUI.getState().toasts.map((toast) => toast.message)

function show(words: ChipWords): void {
  given.words = words
  act(() => root.render(<RunChip />))
}

function click(el: HTMLElement): void {
  act(() => {
    el.dispatchEvent(new MouseEvent('click', { bubbles: true, cancelable: true, detail: 1 }))
  })
}

/** "Play all the work from the start" as the registry has it: hidden or not, it runs when it can. */
function streamCommand(run: () => void, enabled = true): CommandDef {
  return { id: 'factory.stream', title: PLAY_ALL_TITLE, group: 'Factory', run, enabled: () => enabled, meta: { hint: 'Opens Bottleneck with all the work at its start' } }
}

beforeEach(() => {
  host = document.createElement('div')
  document.body.append(host)
  root = createRoot(host)
})

afterEach(() => {
  act(() => root.unmount())
  host.remove()
  act(() => {
    unregisterCommands(['factory.stream'])
    for (const toast of useUI.getState().toasts) useUI.getState().dismissToast(toast.id)
  })
})

describe('the run chip: what the lead waited for (T2.6)', () => {
  it('draws nothing more while the words have no such line', () => {
    show(PLAIN)
    expect(part('run-chip-headline')?.textContent).toBe('Done in 1.4 h, $2.10')
    expect(part('run-chip-waits')).toBeNull()
    expect(part('run-chip-stream')).toBeNull()
  })

  it('says how much of the lead’s time was waiting, after the headline and before what is worth fixing', () => {
    show({ ...PLAIN, text: 'Done in 2.7 days, $0.72', after: '3 worth fixing', waits: 'It waited 2.6 days of its 2.7, longest for Reviewer.' })
    expect(part('run-chip-waits')?.textContent).toBe('It waited 2.6 days of its 2.7, longest for Reviewer.')
    expect(order()).toEqual(['run-chip-headline', 'run-chip-waits', 'run-chip-after'])
    expect(part('run-chip-stream')).toBeNull()
  })

  it('the button plays the whole stream by its command, once that command can run', () => {
    const ran = vi.fn()
    act(() => registerCommands(splitDefs([streamCommand(ran)])))
    show({ ...PLAIN, waits: 'With all the work 403 wait at Reviewers.', button: { label: PLAY_ALL_TITLE, command: 'factory.stream' } })
    expect(part('run-chip-waits')?.textContent).toBe('With all the work 403 wait at Reviewers.')
    const button = part('run-chip-stream')!
    expect(button.tagName).toBe('BUTTON')
    expect(button.textContent).toBe(PLAY_ALL_TITLE)
    expect(button.dataset.command).toBe('factory.stream')
    expect(order()).toEqual(['run-chip-headline', 'run-chip-waits', 'run-chip-stream'])
    click(button)
    expect(ran).toHaveBeenCalledTimes(1)
  })

  it('the sentence stands without its button while there is nowhere to play the stream', () => {
    const words: ChipWords = { ...PLAIN, waits: 'Nothing held this piece of work up.', button: { label: PLAY_ALL_TITLE, command: 'factory.stream' } }
    // No such command at all (a test, or the commands not registered yet).
    show(words)
    expect(part('run-chip-waits')?.textContent).toBe('Nothing held this piece of work up.')
    expect(part('run-chip-stream')).toBeNull()
    // The command is there and cannot run: the fifth view has no tab yet.
    const ran = vi.fn()
    act(() => registerCommands(splitDefs([streamCommand(ran, false)])))
    show(words)
    expect(part('run-chip-stream')).toBeNull()
    expect(ran).not.toHaveBeenCalled()
  })

  it('with no load the button is keeping work arriving, and does it through the shell’s shared action from any view', () => {
    const words: ChipWords = { ...PLAIN, waits: 'Nothing held this piece of work up.', button: { label: KEEP_ARRIVING_TITLE, command: 'simulate.load.stream' } }
    show(words)
    const button = part('run-chip-stream')!
    expect(button.textContent).toBe(KEEP_ARRIVING_TITLE)
    // Before Simulate has handed its actions in, the press says why and changes nothing.
    click(button)
    expect(said()).toEqual([WHAT_IFS_NOT_READY])
    const sendStream = vi.fn()
    const takeBack = registerWhatIfActions({ ...whatIfActions(), sendStream })
    try {
      click(part('run-chip-stream')!)
      expect(sendStream).toHaveBeenCalledTimes(1)
    } finally {
      takeBack()
    }
  })
})
