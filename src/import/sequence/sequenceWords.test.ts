import { describe, expect, it } from 'vitest'
import { leftOutSays } from '../words'
import { SEQUENCE_SAYS } from './sequenceWords'
import type { SequenceKind } from './sequenceWords'

const said = (kind: SequenceKind, count: number): string => leftOutSays({ kind, count }, SEQUENCE_SAYS)

describe('the words of what a sequence diagram leaves out', () => {
  it.each<[SequenceKind, string, string]>([
    ['untold', '1 message after the 400th step, not in the story', '1,400 messages after the 400th step, not in the story'],
    ['activations', '1 activation', '1,400 activations'],
    ['blocks', '1 block, read as one run of messages', '1,400 blocks, read as one run of messages'],
    ['numbering', 'the numbers of the messages', 'the numbers of the messages'],
    ['arrowKinds', 'the kind of 1 arrowhead', 'the kinds of 1,400 arrowheads'],
    ['created', '1 participant that is created on the way, drawn from the start', '1,400 participants that are created on the way, drawn from the start'],
    ['destroyed', '1 participant that is destroyed on the way, drawn to the end', '1,400 participants that are destroyed on the way, drawn to the end'],
    ['groups', '1 group of participants', '1,400 groups of participants'],
    ['dividers', '1 divider', '1,400 dividers'],
  ])('says %s of one and of several', (kind, one, several) => {
    expect([said(kind, 1), said(kind, 1400)]).toEqual([one, several])
  })

  it('has a row here for every kind', () => {
    expect(Object.keys(SEQUENCE_SAYS.leftOut)).toEqual(['untold', 'activations', 'blocks', 'numbering', 'arrowKinds', 'created', 'destroyed', 'groups', 'dividers'])
  })
})
