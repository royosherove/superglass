import { describe, expect, it, vi } from 'vitest'
import { loadedWith } from '../testing/imports'

/**
 * The seam between the chip of a shape and whoever answers a click that goes inside the shape, and what the
 * seam is there for: the embedded viewer draws the chip and loads nothing of the tabs for it.
 */

/** A click as the chip hands it over: these rows read no key of it. */
const click = () => ({ ctrlKey: true }) as MouseEvent

describe('a click that goes inside a shape, asked through the seam', () => {
  it('is the plain click while nobody has been said to answer', async () => {
    vi.resetModules()
    const { goInsideByClick } = await import('./clickGoesInside')
    const plain = vi.fn()
    goInsideByClick(click(), 'pump', plain)
    expect(plain.mock.calls).toEqual([[]])
  })

  it('is handed to the one who was said last, with the shape and what a plain click does', async () => {
    vi.resetModules()
    const { clicksInsideAreAnsweredBy, goInsideByClick } = await import('./clickGoesInside')
    const [first, last, plain] = [vi.fn(), vi.fn(), vi.fn()]
    clicksInsideAreAnsweredBy(first)
    clicksInsideAreAnsweredBy(last)
    const pressed = click()
    goInsideByClick(pressed, 'pump', plain)
    expect([first.mock.calls, last.mock.calls, plain.mock.calls]).toEqual([[], [[pressed, 'pump', plain]], []])
  })
})

describe('what the chip of a shape and the menu of a shape load', () => {
  /** The files that give a diagram inside a shape its tab, with what they stand on: the tabs' road, the places visited, the list of recent diagrams. */
  const ofTheTabs = (file: string): boolean => ['src/ui/docTabs/', 'src/docTabs/', 'src/ui/visited/', 'src/persistence/recentList'].some((place) => file.startsWith(place))

  /** What the stage reads of the tabs wherever it is drawn: the strip's store, and whether a drawing waits behind a tab. */
  const THE_STAGE_READS = ['src/docTabs/tabs.ts', 'src/ui/docTabs/behind.ts', 'src/ui/docTabs/store.ts']

  it('is the seam and not the click of the tabs: neither they nor the embedded viewer load a file of the tabs beyond the three that the stage reads', () => {
    const viewer = loadedWith('src/embed/viewer/viewerFrame.tsx').files
    expect(viewer).toContain('src/scene/nodes/NodeBadge.tsx')
    expect(viewer.filter(ofTheTabs)).toEqual(THE_STAGE_READS)
    for (const asks of ['src/scene/nodes/NodeBadge.tsx', 'src/scene/overlay/contextMenu.ts']) expect(loadedWith(asks).files.filter(ofTheTabs), asks).toEqual(THE_STAGE_READS)
  })
})
