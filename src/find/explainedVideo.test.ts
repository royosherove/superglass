import { describe, expect, it } from 'vitest'
import type { ExplanationBlock, NodeItem } from '../model/types'
import { explainedOf } from './explained'

const SHAPE = { explainedBy: 'x_1' } as NodeItem
const explained = (blocks: ExplanationBlock[]) => explainedOf(SHAPE, { explanations: { x_1: { id: 'x_1', blocks } } })

describe('the words a shape is found by, where its explanation holds a video', () => {
  it('are the name a person gave the video, said as a video, and never its letters or an address', () => {
    const found = explained([{ block: 'text', runs: [{ text: 'Reads the ticket.' }] }, { block: 'video', id: 'k3_Zq-7Lm0p', name: 'How the line drains', start: 90 }])
    expect(found).toEqual({ said: 'Reads the ticket. (video: How the line drains)', key: 'reads the ticket. (video: how the line drains)' })
  })

  it('leave a picture out, as before', () => {
    expect(explained([{ block: 'picture', alt: 'The gate' }, { block: 'video', id: 'k3_Zq-7Lm0p', name: '' }])).toEqual({ said: '(video)', key: '(video)' })
  })
})
