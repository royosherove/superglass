import { describe, expect, it } from 'vitest'
import { scrubbedSink } from './scrub'

describe('what a line of activity carries, through the sink that keeps keys out of the chat', () => {
  const heard = (): { got: unknown[][]; sink: ReturnType<typeof scrubbedSink>['sink'] } => {
    const got: unknown[][] = []
    return { got, sink: scrubbedSink([], { text: () => {}, session: () => {}, result: () => {}, activity: (...said) => got.push(said) }).sink }
  }

  it('the diagram an agent made goes on with its line, and a line that made none goes on without one', () => {
    const { got, sink } = heard()
    sink.activity('Created the diagram "Review team"', 'add', 'review-team')
    sink.activity('Added 1 shape', 'add')
    expect(got).toEqual([
      ['Created the diagram "Review team"', 'add', 'review-team', undefined],
      ['Added 1 shape', 'add', undefined, undefined],
    ])
  })

  it('the message whose pictures an agent was shown goes on with its line', () => {
    const { got, sink } = heard()
    sink.activity('Looked at the pictures of a message', 'other', undefined, { chat: 'c1', turn: 2 })
    expect(got).toEqual([['Looked at the pictures of a message', 'other', undefined, { chat: 'c1', turn: 2 }]])
  })
})
