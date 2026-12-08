// @vitest-environment jsdom
import { act } from 'react'
import { createRoot } from 'react-dom/client'
import type { Root } from 'react-dom/client'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { CopyLine } from './CopyLine'
import { COPIED, NOT_COPIED, useCopy } from './useCopy'

/**
 * The kit's line to copy: what it draws, what its button copies, and what it says when the clipboard refuses
 * or is not there; and the hook behind it, for a button whose text is drawn nowhere.
 */

;(globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }).IS_REACT_ACT_ENVIRONMENT = true

let host: HTMLDivElement
let root: Root
let taken: string[]
let refuses: boolean

const button = () => host.querySelector<HTMLButtonElement>('button')!
const press = async (): Promise<void> => {
  await act(async () => {
    button().click()
    for (let i = 0; i < 5; i++) await Promise.resolve()
  })
}

beforeEach(() => {
  vi.useFakeTimers()
  taken = []
  refuses = false
  Object.defineProperty(navigator, 'clipboard', {
    configurable: true,
    value: { writeText: (text: string) => (refuses ? Promise.reject(new Error('refused')) : Promise.resolve(void taken.push(text))) },
  })
  host = document.createElement('div')
  document.body.append(host)
  root = createRoot(host)
})

afterEach(() => {
  act(() => root.unmount())
  host.remove()
  vi.useRealTimers()
})

describe('CopyLine', () => {
  it('draws what it is told to show and copies the text itself', async () => {
    act(() => root.render(<CopyLine text="node /home/ada/superglass/cli/bin.js status" shown="node ~/superglass/cli/bin.js status" label="Copy the command" />))
    expect(host.querySelector('code')?.textContent).toBe('node ~/superglass/cli/bin.js status')
    expect(button().getAttribute('aria-label')).toBe('Copy the command')
    await press()
    expect(taken).toEqual(['node /home/ada/superglass/cli/bin.js status'])
  })

  it('says "Copied" for two seconds, then its name again', async () => {
    act(() => root.render(<CopyLine text="a line" label="Copy the line" />))
    await press()
    expect(button().getAttribute('aria-label')).toBe(COPIED)
    act(() => void vi.advanceTimersByTime(2000))
    expect(button().getAttribute('aria-label')).toBe('Copy the line')
  })

  it('selects the line and says so where the clipboard refuses', async () => {
    refuses = true
    act(() => root.render(<CopyLine text="a line" label="Copy the line" />))
    await press()
    expect(button().getAttribute('aria-label')).toBe(NOT_COPIED.selected)
    expect(window.getSelection()?.toString()).toBe('a line')
    expect(taken).toEqual([])
  })

  it('does the same on a page that has no clipboard at all, as one read over plain http from another computer', async () => {
    Object.defineProperty(navigator, 'clipboard', { configurable: true, value: undefined })
    const thrown: unknown[] = []
    const onError = (event: ErrorEvent): void => void thrown.push(event.error ?? event.message)
    window.addEventListener('error', onError)
    act(() => root.render(<CopyLine text="npx superglass serve --open" label="Copy the command" />))
    await press()
    window.removeEventListener('error', onError)
    expect(thrown).toEqual([])
    expect(button().getAttribute('aria-label')).toBe(NOT_COPIED.selected)
    expect(window.getSelection()?.toString()).toBe('npx superglass serve --open')
  })

  it('says of a text that is drawn nowhere only that the browser did not allow it', async () => {
    refuses = true
    function Words() {
      const { says, copy } = useCopy('words for an agent')
      return <button onClick={() => void copy()}>{says ?? 'Copy the words'}</button>
    }
    act(() => root.render(<Words />))
    await press()
    expect(button().textContent).toBe(NOT_COPIED.refused)
    expect(window.getSelection()?.toString()).toBe('')
  })

  it('takes the keyboard at the opening of what holds it, only when asked to', () => {
    act(() => root.render(<CopyLine text="a line" label="Copy the line" autoFocus />))
    expect(button().hasAttribute('data-autofocus')).toBe(true)
    act(() => root.render(<CopyLine text="a line" label="Copy the line" />))
    expect(button().hasAttribute('data-autofocus')).toBe(false)
  })
})
