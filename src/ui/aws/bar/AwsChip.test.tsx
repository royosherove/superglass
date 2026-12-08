// @vitest-environment jsdom
import { act } from 'react'
import { createRoot } from 'react-dom/client'
import type { Root } from 'react-dom/client'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { FRAME_YOUNG_MS } from '../../../aws/live/chip'
import { resetAwsLive, takeAws } from '../../../aws/live/take'
import { drawing } from '../../../aws/testkit'
import { useDoc } from '../../../store/docStore'
import { useUI } from '../../../store/uiStore'
import { AwsChip } from './AwsChip'

;(globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }).IS_REACT_ACT_ENVIRONMENT = true

let host: HTMLDivElement
let root: Root

const found = (): HTMLElement | null => host.querySelector('[data-testid="aws-chip"]')
const chip = (): string | null => found()?.textContent ?? null
const draw = (): void => act(() => root.render(<AwsChip />))
const frame = (state: string) => ({ awsSource: { v: 1, state, account: '111122223333', region: 'eu-west-1', reads: ['traces', 'logs', 'metrics'], behind: 12 } })

beforeEach(() => {
  vi.useFakeTimers({ now: new Date(2026, 10, 26, 20, 41, 7) })
  resetAwsLive()
  useUI.setState({ appMode: 'factory' })
  useDoc.getState().setDocument(drawing({ agent: 'service:agent' }))
  host = document.createElement('div')
  document.body.append(host)
  root = createRoot(host)
})

afterEach(() => {
  act(() => root.unmount())
  host.remove()
  vi.useRealTimers()
})

describe('the chip of the connection to AWS in the status bar', () => {
  it('says "not connected" on a drawing with a bound shape, and nothing on a drawing with none', () => {
    draw()
    expect(chip()).toBe('AWS: not connected')
    act(() => useDoc.getState().setDocument(drawing({ agent: null })))
    expect(chip()).toBeNull()
  })

  it('says the recorded request, then a connection by its last four digits, and turns to "stopped" by the clock fifteen seconds after its latest frame', () => {
    draw()
    act(() => void takeAws(frame('recorded')))
    expect(chip()).toBe('AWS: a recorded request (no account)')
    act(() => void takeAws(frame('connected')))
    expect(chip()).toBe('AWS …3333, eu-west-1, 3 sources · about 12 s behind')
    act(() => void vi.advanceTimersByTime(FRAME_YOUNG_MS + 100))
    expect(chip()).toBe('The connection to AWS stopped at 20:41.')
    expect(found()?.dataset.state).toBe('stopped')
  })

  it('shows nothing in Basic on a drawing that only holds a binding, and shows there once something came from AWS', () => {
    useUI.setState({ appMode: 'basic' })
    draw()
    expect(chip()).toBeNull()
    act(() => void takeAws(frame('recorded')))
    expect(chip()).toBe('AWS: a recorded request (no account)')
  })
})
