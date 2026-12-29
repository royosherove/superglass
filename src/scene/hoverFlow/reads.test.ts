import { afterEach, describe, expect, it } from 'vitest'
import { hoverRunsBy } from '../../hoverFlow/clock'
import { useUI } from '../../store/uiStore'
import { pageFlow } from '../../ui/neighbours/flowPlace'
import { PAGE_READS } from './reads'

describe('whether the dots are drawn on the page', () => {
  afterEach(() => useUI.setState({ appMode: 'factory', exporting: false, filmShowsHover: false, filmShowsTools: false }))

  it.each(['factory', 'basic'] as const)('they are drawn in the interface %s, and not while a picture is saved', (appMode) => {
    useUI.setState({ appMode, exporting: false })
    expect(PAGE_READS.drawn()).toBe(true)

    useUI.setState({ exporting: true })
    expect(PAGE_READS.drawn()).toBe(false)
  })

  it('they are drawn in the film of a recording that shows the hover, and not in one that shows the tools of the canvas alone', () => {
    useUI.setState({ exporting: true, filmShowsTools: true })
    expect(PAGE_READS.drawn()).toBe(false)
    useUI.setState({ filmShowsTools: false, filmShowsHover: true })
    expect(PAGE_READS.drawn()).toBe(true)
  })
})

describe('the clock of the dots on the page', () => {
  afterEach(() => {
    pageFlow.tellShown(null)
    hoverRunsBy(null)
  })

  it('is one for the mesh and for the moment since which the page shows a shape: a moment that is set is read by both', () => {
    hoverRunsBy(1234)
    pageFlow.tellShown({ shape: 'crate' })
    expect([PAGE_READS.clock(), pageFlow.flowingNow()?.since]).toEqual([1234, 1234])
  })
})
