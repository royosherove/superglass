// @vitest-environment jsdom
import { beforeEach, describe, expect, it } from 'vitest'
import { MAX_TABS } from '../../docTabs/tabs'
import { showMade } from '../../persistence/documents'
import { diagram } from '../../persistence/testing/app'
import { tabsForSeveral } from './openTabs'
import type { TabsForSeveral } from './openTabs'
import { openPlaceOf } from './placeTabs'
import { useDocTabs } from './store'
import { fillTheStrip, freshPage, openChanged, shapeWithDiagram, tabNames } from './testkit'

/** Where the diagrams of files that are opened together land, asked one after another. */

const pages = (name: string, count: number) => Array.from({ length: count }, (_, n) => diagram(`${name} ${n + 1}`))

/** Opens a file of these diagrams, where its first may land. */
function opens(tabs: TabsForSeveral, docs: ReturnType<typeof pages>): number {
  if (tabs.lands(docs[0].id) === 'tab') showMade(docs, () => ({ message: 'Opened.', tone: 'success' }), () => undefined)
  return tabs.stood()
}

beforeEach(() => void freshPage())

describe('the tabs of files that are opened together', () => {
  it('stand in the order of the files, each further page before the next file, and every page is counted', () => {
    openChanged('Mine')
    const tabs = tabsForSeveral()
    expect(opens(tabs, pages('Plan', 3))).toBe(3)
    expect(tabNames()).toEqual(['Mine', 'Plan 1*', 'Plan 2', 'Plan 3'])
    expect(opens(tabs, pages('Quay', 1))).toBe(4)
    expect(tabNames()).toEqual(['Mine', 'Plan 1', 'Plan 2', 'Plan 3', 'Quay 1*'])
  })

  it('are all new after the first, also where the first had no changes', () => {
    const tabs = tabsForSeveral()
    opens(tabs, pages('Port', 1))
    opens(tabs, pages('Quay', 1))
    expect(tabNames().slice(-2)).toEqual(['Port 1', 'Quay 1*'])
  })

  it('answer for a diagram that has a tab that it is open, and bring that tab to the front when asked', async () => {
    const port = openChanged('Port')
    openChanged('Mine')
    const tabs = tabsForSeveral()
    expect(tabs.lands(port.id)).toBe('open')
    await tabs.comesToFront(port.id)
    expect(tabNames()).toEqual(['Port*', 'Mine'])
    expect(tabs.stood()).toBe(0)
  })

  it('are refused to one more once every tab is taken: the work in front stays there', () => {
    while (tabNames().length < MAX_TABS) openChanged('Mine')
    openChanged('Mine')
    expect(tabsForSeveral().lands(diagram('Late').id)).toBe('full')
  })

  it('are refused where the tab of a diagram inside a shape took the last room', () => {
    openChanged('Mine')
    openPlaceOf(shapeWithDiagram('Inside'))
    fillTheStrip()
    expect(useDocTabs.getState().places).toHaveLength(1)
    expect(tabsForSeveral().lands(diagram('Late').id)).toBe('full')
  })
})
