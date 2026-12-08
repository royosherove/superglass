import { beforeEach, describe, expect, it, vi } from 'vitest'
import { createDocument } from '../../model/defaults'
import { useUI } from '../../store/uiStore'
import { fromOutsideNow } from './doorway'

/** Which interface the rim was asked for, each time it was asked. */
const asked = vi.hoisted(() => ({ factory: [] as boolean[] }))

vi.mock('../../scene/inside/rimSource', () => ({
  drawnRim: (_doc: unknown, factory: boolean) => {
    asked.factory.push(factory)
    return []
  },
}))

describe('what leads to a shape from outside the open diagram: which rim is asked', () => {
  beforeEach(() => {
    asked.factory.length = 0
  })

  it('the rim as the interface in use draws it: Basic’s in Basic, AI factory’s in AI factory', () => {
    const doc = createDocument('Ways')
    useUI.setState({ appMode: 'basic' })
    fromOutsideNow(doc, 'nobody')
    useUI.setState({ appMode: 'factory' })
    fromOutsideNow(doc, 'nobody')

    expect(asked.factory).toEqual([false, true])
  })
})
