// @vitest-environment jsdom
import { act, useEffect } from 'react'
import { createRoot } from 'react-dom/client'
import type { Root } from 'react-dom/client'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'

/**
 * What `PacketsView` mounts in each interface (docs/design/ai-factory-core.md, 1.5). Its three parts draw with
 * WebGL, so each is stood in for by a marker that also says when it mounts and unmounts: the clock that steps
 * the packet engine (the only caller of `advanceFlow` in the app), the packets, the counters.
 */
const seen = vi.hoisted(() => ({ log: [] as string[] }))

function part(name: string) {
  return function Part() {
    useEffect(() => {
      seen.log.push(`${name} on`)
      return () => {
        seen.log.push(`${name} off`)
      }
    }, [])
    return <i data-part={name} />
  }
}

vi.mock('./FlowDriver', () => ({ FlowDriver: part('driver') }))
vi.mock('./PacketCloud', () => ({ PacketCloud: part('packets') }))
vi.mock('./FlowCounters', () => ({ FlowCounters: part('counters') }))

import { useLoopsAlone } from '../../sim/loopsPlay'
import { useUI } from '../../store/uiStore'
import { PacketsView } from '../PacketsView'

let host: HTMLDivElement
let root: Root

const mounted = () => [...host.querySelectorAll('[data-part]')].map((el) => el.getAttribute('data-part'))

function open(mode: 'factory' | 'basic'): void {
  useUI.getState().setAppMode(mode)
  seen.log.length = 0
  host = document.createElement('div')
  document.body.append(host)
  root = createRoot(host)
  act(() => root.render(<PacketsView />))
}

beforeEach(() => {
  ;(globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }).IS_REACT_ACT_ENVIRONMENT = true
})

afterEach(() => {
  act(() => root.unmount())
  host.remove()
  useLoopsAlone.setState({ playing: false, flows: false })
})

describe('PacketsView', () => {
  it('mounts the clock, the packets and the counters in Basic', () => {
    open('basic')
    expect(mounted()).toEqual(['driver', 'packets', 'counters'])
  })

  it('mounts nothing in AI factory: no packet, no counter, and nothing that steps the engine', () => {
    open('factory')
    expect(host.innerHTML).toBe('')
    expect(seen.log).toEqual([])
  })

  it('takes all three off the stage when the interface changes to AI factory', () => {
    open('basic')
    act(() => useUI.getState().setAppMode('factory'))
    expect(host.innerHTML).toBe('')
    expect(seen.log).toEqual(['driver on', 'packets on', 'counters on', 'driver off', 'packets off', 'counters off'])
  })

  it('puts them back when Basic returns', () => {
    open('factory')
    act(() => useUI.getState().setAppMode('basic'))
    expect(mounted()).toEqual(['driver', 'packets', 'counters'])
    act(() => useUI.getState().setAppMode('factory'))
    act(() => useUI.getState().setAppMode('basic'))
    expect(mounted()).toEqual(['driver', 'packets', 'counters'])
    expect(seen.log.filter((entry) => entry === 'driver on')).toHaveLength(2)
  })

  it('mounts the clock and the packets in AI factory while the flows play alone there, and no counter', () => {
    open('factory')
    act(() => useLoopsAlone.setState({ playing: true, flows: true }))
    expect(mounted()).toEqual(['driver', 'packets'])
    act(() => useLoopsAlone.setState({ playing: false, flows: false }))
    expect(host.innerHTML).toBe('')
    expect(seen.log).toEqual(['driver on', 'packets on', 'driver off', 'packets off'])
  })

  it('mounts nothing in AI factory while the loops alone play', () => {
    open('factory')
    act(() => useLoopsAlone.setState({ playing: true, flows: false }))
    expect(host.innerHTML).toBe('')
  })

  it('does not mind the AI factory view that is open: the data flow stands down in all four', () => {
    open('factory')
    for (const view of ['build', 'story', 'simulate', 'observe'] as const) {
      act(() => useUI.getState().setFactoryView(view))
      expect(host.innerHTML).toBe('')
    }
    expect(seen.log).toEqual([])
  })
})
