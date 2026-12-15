import { afterEach, describe, expect, it } from 'vitest'
import { useUI } from '../../store/uiStore'
import { PAGE_READS } from './reads'

describe('whether the dots are drawn on the page', () => {
  afterEach(() => useUI.setState({ appMode: 'factory', exporting: false }))

  it.each(['factory', 'basic'] as const)('they are drawn in the interface %s, and not while a picture is saved', (appMode) => {
    useUI.setState({ appMode, exporting: false })
    expect(PAGE_READS.drawn()).toBe(true)

    useUI.setState({ exporting: true })
    expect(PAGE_READS.drawn()).toBe(false)
  })
})
