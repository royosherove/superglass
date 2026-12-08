import { afterEach, describe, expect, it, vi } from 'vitest'
import { barParts, closingSlide, closingSlideName, onBarPartsChanged, onPhaseFactChanged, phaseFact, phaseFactChanged, registerBarPart, registerClosingSlide, registerPhaseFact } from './barParts'

const taken: Array<() => void> = []
afterEach(() => {
  for (const take of taken.splice(0)) take()
})

describe('the slot of the phases’ bar', () => {
  it('has no part, no fact and no closing slide while nothing is registered', () => {
    expect(barParts()).toEqual([])
    expect(phaseFact('p_pilot')).toBeNull()
    expect(closingSlide()).toBeNull()
  })

  it('holds the parts in their order, tells who listens, and takes a part off again', () => {
    const heard = vi.fn()
    taken.push(onBarPartsChanged(heard))
    taken.push(registerBarPart({ id: 'button', order: 20, render: () => 'Roadmap' }))
    const takeNumber = registerBarPart({ id: 'number', order: 10, render: () => 'Lead time 3 days' })
    expect(barParts().map((part) => part.id)).toEqual(['number', 'button'])
    expect(heard).toHaveBeenCalledTimes(2)
    takeNumber()
    expect(barParts().map((part) => part.id)).toEqual(['button'])
    expect(heard).toHaveBeenCalledTimes(3)
  })

  it('replaces a part registered again under the same id', () => {
    taken.push(registerBarPart({ id: 'number', order: 10, render: () => 'one' }))
    taken.push(registerBarPart({ id: 'number', order: 10, render: () => 'two' }))
    expect(barParts().map((part) => part.render())).toEqual(['two'])
  })

  it('answers a phase’s fact from whoever is registered to tell it', () => {
    taken.push(registerPhaseFact((phaseId) => ({ say: `Lead time of ${phaseId}`, from: 'A day of tickets' })))
    expect(phaseFact('p_pilot')).toEqual({ say: 'Lead time of p_pilot', from: 'A day of tickets' })
  })

  it('tells who drew a fact that it may read otherwise now, until they stop listening', () => {
    const heard = vi.fn()
    const stop = onPhaseFactChanged(heard)
    phaseFactChanged()
    expect(heard).toHaveBeenCalledTimes(1)
    stop()
    phaseFactChanged()
    expect(heard).toHaveBeenCalledTimes(1)
  })

  it('holds the one closing slide until it is taken back', () => {
    const render = () => 'The roadmap'
    const take = registerClosingSlide('The roadmap', render)
    expect(closingSlide()).toBe(render)
    expect(closingSlideName()).toBe('The roadmap')
    take()
    expect(closingSlide()).toBeNull()
  })
})
