import { describe, expect, it } from 'vitest'
import { neighboursOf } from '../../model/neighbours'
import type { EdgeItem } from '../../model/types'
import { loadSample } from '../../samples'
import { shapeName } from '../wrap/words'
import { lineSays } from './says'
import { drawing, wire } from '../../model/testing/drawing'

/** A drawing of "hub" and "peer" joined by `edges`. */
const joined = (edges: readonly EdgeItem[]) => drawing(['hub', 'peer'], edges)

/** What the line between "hub" and "peer" says, as words. */
const says = (edges: readonly EdgeItem[]): string[] => {
  const doc = joined(edges)
  return lineSays(doc, neighboursOf(doc, 'hub')).map((said) => said.words)
}

describe('what the line to a neighbour says', () => {
  it('says nothing for a plain hand-off: the side it stands on says it', () => {
    expect(says([wire('w', 'hub', 'peer')])).toEqual([])
  })

  it('says what a connector is where it is no hand-off, seen from the shape: it calls or is called, uses or is used, or is a relation either way', () => {
    expect(says([wire('w', 'hub', 'peer', '', { role: 'call' })])).toEqual(['calls'])
    expect(says([wire('w', 'peer', 'hub', '', { role: 'call' })])).toEqual(['called by'])
    expect(says([wire('w', 'hub', 'peer', '', { role: 'uses' })])).toEqual(['uses'])
    expect(says([wire('w', 'peer', 'hub', '', { role: 'uses' })])).toEqual(['used by'])
    expect(says([wire('w', 'hub', 'peer', '', { role: 'link' })])).toEqual(['relation'])
    expect(says([wire('w', 'peer', 'hub', '', { role: 'link' })])).toEqual(['relation'])
  })

  it('says the connector’s own text, after what it is', () => {
    expect(says([wire('w', 'hub', 'peer', 'posts', { role: 'call' })])).toEqual(['calls', 'posts'])
    expect(says([wire('w', 'hub', 'peer', 'ships\n daily ')])).toEqual(['ships daily'])
  })

  it('says the outcome a hand-off waits for where the connector has no text, in the words an outcome is said by', () => {
    expect(says([wire('w', 'hub', 'peer', '', { on: 'timedOut' })])).toEqual(['timed out'])
    expect(says([wire('w', 'hub', 'peer', '', { on: 'changed' })])).toEqual(['sent back with changes'])
  })

  it('says what the connector was set to carry where it says nothing else, and not beside a text or an outcome', () => {
    expect(says([wire('w', 'hub', 'peer', '', { carries: 'pull-request' })])).toEqual(['carries pull requests'])
    expect(says([wire('w', 'hub', 'peer', '', { role: 'call', carries: 'pull-request' })])).toEqual(['calls', 'carries pull requests'])
    expect(says([wire('w', 'hub', 'peer', 'ships', { carries: 'pull-request' })])).toEqual(['ships'])
    expect(says([wire('w', 'hub', 'peer', '', { carries: 'pull-request', on: 'failed' })])).toEqual(['failed'])
  })

  it('wears the tone of the outcome the hand-off waits for, whether the text or the outcome’s words are shown; a call wears none', () => {
    const tones = (edges: readonly EdgeItem[]) => {
      const doc = joined(edges)
      return lineSays(doc, neighboursOf(doc, 'hub')).map((said) => said.tone)
    }

    expect(tones([wire('w', 'hub', 'peer', '', { on: 'failed' })])).toEqual(['bad'])
    expect(tones([wire('w', 'hub', 'peer', 'gave up', { on: 'gaveUp' })])).toEqual(['bad'])
    expect(tones([wire('w', 'hub', 'peer', 'changed', { on: 'changed' })])).toEqual(['warn'])
    expect(tones([wire('w', 'hub', 'peer', '', { on: 'passed' })])).toEqual(['good'])
    expect(tones([wire('w', 'hub', 'peer', 'posts', { role: 'call', on: 'failed' })])).toEqual(['plain', 'plain'])
    expect(tones([wire('w', 'hub', 'peer', 'ships')])).toEqual(['plain'])
  })

  it('says both of two connectors where each says one thing, each in its own tone', () => {
    const doc = joined([wire('a', 'hub', 'peer', '', { on: 'failed' }), wire('b', 'hub', 'peer', '', { role: 'call' })])

    expect(lineSays(doc, neighboursOf(doc, 'hub'))).toEqual([
      { words: 'failed', tone: 'bad' },
      { words: 'calls', tone: 'plain' },
    ])
  })

  it('says how many connectors they are where one of two says two things or nothing, and for three or more', () => {
    expect(says([wire('a', 'hub', 'peer', '', { on: 'failed' }), wire('b', 'hub', 'peer', 'posts', { role: 'call' })])).toEqual(['2 connectors'])
    expect(says([wire('a', 'hub', 'peer', '', { on: 'failed' }), wire('b', 'hub', 'peer')])).toEqual(['2 connectors'])
    expect(says([wire('a', 'hub', 'peer'), wire('b', 'hub', 'peer')])).toEqual(['2 connectors'])
    expect(says([wire('a', 'hub', 'peer', 'one'), wire('b', 'hub', 'peer', 'two'), wire('c', 'hub', 'peer', 'three')])).toEqual(['3 connectors'])
  })
})

describe('what the lines of the examples say', () => {
  /** What each neighbour's line says on the example, by the neighbour's name and the end of the connector at the shape. */
  function said(sample: string, shape: string): Record<string, string> {
    const doc = loadSample(sample)
    const hub = Object.values(doc?.nodes ?? {}).find((node) => shapeName(node) === shape)
    if (!doc || !hub) throw new Error(`${shape} of ${sample} is gone`)
    return Object.fromEntries(neighboursOf(doc, hub.id).map((one) => [`${one.end === 'target' ? 'from' : 'to'} ${shapeName(one.other)}`, lineSays(doc, [one]).map((thing) => thing.words).join(' · ')]))
  }

  it('“Coding agent” of “Ticket to merged pull request”: what comes back says why, a call says that it is one', () => {
    expect(said('ticket-to-pull-request', 'Coding agent')).toMatchObject({
      'from New ticket': '',
      'from Reviewer': 'changed',
      'from CI pipeline': 'failed',
      'from Reviewer agent': 'changed',
      'to Pull request': '',
      'to Reviewer': 'gave up',
      'to Conversation': 'calls · posts',
    })
  })

  it('“Lead agent” of the reference: a call with a text says both', () => {
    expect(said('agent-platform-2027', 'Lead agent')).toMatchObject({ 'to Task board': '', 'to Session': 'calls · records' })
  })
})
