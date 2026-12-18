import { describe, expect, it } from 'vitest'
import { resolveNodeFactory } from '../model/factory'
import { checkThreatModel } from '../threats/check'
import { aiSoftwareFactory } from './softwareFactory'

describe('the AI software factory', () => {
  it('draws the frame "Loaded on demand" as a plain zone that takes no part in a run, so that nothing of the example is read as a trust boundary', () => {
    const drawing = aiSoftwareFactory()
    expect(drawing.nodes.n_extensions).toMatchObject({ kind: 'zone', label: 'Loaded on demand' })
    expect(drawing.nodes.n_extensions.concept).toBeUndefined()
    expect(resolveNodeFactory(drawing, drawing.nodes.n_extensions).role).toBe('none')
    expect(checkThreatModel(drawing).read.boundaries).toEqual([])
  })
})
