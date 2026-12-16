// @vitest-environment jsdom
import { act } from 'react'
import type { Root } from 'react-dom/client'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { ChatRoot } from './AgentPanel'
import { HELD_FOOT, LOWEST_TAB_UNDER } from './tabLow'
import { placeInPage, takeOutOfPage } from './testing/panelDom'

/**
 * The lowest Agent tab scrolls as a whole under what it holds at its lower edge (src/styles/agent.css, held as
 * text in src/styles/agentStart.css.test.ts; what a window paints is measured in e2e/agent-files.spec.ts). Held
 * here: which tab is that box, and what it is told of its foot. A page of a row lays nothing out, so the heights
 * are said to it.
 */
describe('the Agent tab at its lowest', () => {
  let host: HTMLDivElement
  let root: Root
  /** How high the page says the tab and its foot are. */
  let tabHeight = 0
  let footHeight = 0
  /** What each observer of a size was handed: called as a browser calls it when what it watches changes its height. */
  let heard: Array<() => void> = []
  const resized = () => act(() => heard.forEach((tell) => tell()))
  const tab = () => host.querySelector<HTMLElement>('[data-agent-panel]')!
  const told = () => tab().style.getPropertyValue(HELD_FOOT)

  function show(foot = true): void {
    act(() =>
      root.render(
        <ChatRoot state="chat">
          <header className="agent__head" />
          <div className="agent__log" />
          {foot && <div className="agent__foot" />}
        </ChatRoot>,
      ),
    )
  }

  beforeEach(() => {
    tabHeight = 0
    footHeight = 0
    heard = []
    vi.spyOn(Element.prototype, 'clientHeight', 'get').mockImplementation(function (this: Element) {
      return this.matches('[data-agent-panel]') ? tabHeight : 0
    })
    vi.spyOn(Element.prototype, 'getBoundingClientRect').mockImplementation(function (this: Element) {
      return new DOMRect(0, 0, 295, this.matches('.agent__foot') ? footHeight : 0)
    })
    vi.stubGlobal(
      'ResizeObserver',
      class {
        constructor(tell: () => void) {
          heard.push(tell)
        }
        observe(): void {}
        disconnect(): void {}
      },
    )
    ;({ host, root } = placeInPage())
  })

  afterEach(() => {
    takeOutOfPage({ host, root })
    vi.restoreAllMocks()
    vi.unstubAllGlobals()
  })

  it('the lowest tab is the box that scrolls, and is told how high the foot it holds is, in whole pixels', () => {
    tabHeight = 428
    footHeight = 222.7
    show()
    expect(tab().className).toBe('agent agent--lowest')
    expect(told()).toBe('223px')
  })

  it('a tab that is not the lowest, and one whose height is not known, is as it always was and is told nothing', () => {
    for (const height of [0, LOWEST_TAB_UNDER, 548]) {
      tabHeight = height
      footHeight = 160
      show()
      expect(tab().className).toBe('agent')
      expect(tab().getAttribute('style')).toBeNull()
      act(() => root.render(null))
    }
  })

  it('a tab made lower and higher again turns at once with nothing loaded again, and what it was told is taken back', () => {
    tabHeight = 548
    footHeight = 160
    show()
    const drawn = tab()
    tabHeight = 428
    resized()
    expect([tab(), tab().className, told()]).toEqual([drawn, 'agent agent--lowest', '160px'])
    tabHeight = 548
    resized()
    expect([tab(), tab().className, told()]).toEqual([drawn, 'agent', ''])
  })

  it('a foot that grows tells the lowest tab anew, and a tab that shows no foot is told nothing', () => {
    tabHeight = 428
    footHeight = 160
    show()
    footHeight = 244
    resized()
    expect(told()).toBe('244px')
    show(false)
    expect(told()).toBe('')
  })
})
