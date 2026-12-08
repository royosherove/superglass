import { afterEach, describe, expect, it } from 'vitest'
import { useUI } from '../../store/uiStore'
import { toldNow } from './told'

afterEach(() => useUI.setState({ appMode: 'factory', phaseHolds: null }))

describe('what the page tells the design document', () => {
  it('in AI factory says the moment and nothing of Basic', () => {
    useUI.setState({ appMode: 'factory' })
    const told = toldNow()
    expect(Object.keys(told)).toEqual(['made'])
    expect(Number.isNaN(Date.parse(told.made))).toBe(false)
  })

  it('in Basic says that it is made where nothing runs', () => {
    useUI.setState({ appMode: 'basic' })
    expect(toldNow().inBasic).toBe(true)
  })

  it('says the phase that holds the stage, and none where no phase holds it', () => {
    useUI.setState({ phaseHolds: { phase: 'p_scale', shapes: [], gone: [] } })
    expect(toldNow().phase).toBe('p_scale')
    useUI.setState({ phaseHolds: null })
    expect('phase' in toldNow()).toBe(false)
  })

  it('hands the wanted sections on', () => {
    expect(toldNow(['title', 'short']).sections).toEqual(['title', 'short'])
  })
})
