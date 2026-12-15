import { afterEach, describe, expect, it } from 'vitest'
import { useUI } from '../../store/uiStore'
import { asideByPerson } from './useStatus'

afterEach(() => useUI.getState().setLayersAside([]))

describe('who hid the layers that are hidden here, for the status bar and its sentence', () => {
  it('is an agent while no layer was hidden by the person, and is not said once one was', () => {
    useUI.getState().setLayersAside(['data', 'archive'])
    expect(asideByPerson(useUI.getState())).toBe(false)
    useUI.getState().setLayersAside(['data', 'archive'], ['data'])
    expect(asideByPerson(useUI.getState())).toBe(true)
    useUI.getState().setLayersAside(['archive'])
    expect(asideByPerson(useUI.getState())).toBe(false)
  })
})
