import { describe, expect, it } from 'vitest'
import { isAwsEvent, readAws } from './said'
import { MALFORMED } from './words'

const span = { v: 1, source: 'span', at: ['ARN:aws:x', 'support_agent'], calls: [], tool: 'Refunds', type: 'AWS::ApiGateway::RestApi', name: 'GET /orders/{id}', trace: 'T', span: 'S', parent: '', start: 1795725667.12, seconds: 0.412, failed: false, why: '' }

describe('an event from AWS, read', () => {
  it('is this seat\'s where it has the key aws or awsSource, and no other event is', () => {
    expect(isAwsEvent({ aws: {} })).toBe(true)
    expect(isAwsEvent({ awsSource: 3 })).toBe(true)
    expect(isAwsEvent({ from: 'A', to: 'B' })).toBe(false)
    expect(isAwsEvent('aws')).toBe(false)
  })

  it('reads a span as one thing seen, its keys and ids folded', () => {
    expect(readAws({ aws: span })).toEqual({ seen: { ...span, v: undefined, at: ['arn:aws:x', 'support_agent'], tool: 'refunds', trace: 't', span: 's' } })
  })

  it('cuts every string to its bound and keeps it as text', () => {
    const markup = '<img src=x onerror=alert(1)>'.repeat(200)
    const read = readAws({ aws: { ...span, name: markup, why: markup, at: Array.from({ length: 40 }, (_, index) => `${index}${markup}`) } })
    if (!('seen' in read)) throw new Error('not read')
    expect(read.seen.name).toBe(markup.slice(0, 200))
    expect(read.seen.why).toHaveLength(300)
    expect(read.seen.at).toHaveLength(16)
    expect(read.seen.at.every((key) => key.length === 400)).toBe(true)
  })

  it.each([
    ['another version', { aws: { ...span, v: 2 } }],
    ['no source', { aws: { ...span, source: 'trace' } }],
    ['names that are no list of text', { aws: { ...span, at: 'arn:aws:x' } }],
    ['a list with a number in it', { aws: { ...span, calls: [1] } }],
    ['a value that is no record', { aws: 'span' }],
    ['a frame with no state', { awsSource: { v: 1 } }],
  ])('answers one sentence for %s', (_what, event) => {
    expect(readAws(event)).toEqual({ problem: MALFORMED })
  })

  it('reads a frame of the connection: the account as its last four digits, whatever was sent', () => {
    const frame = { v: 1, state: 'connected', account: '111122223333', region: 'eu-west-1', reads: ['traces', 'logs: 3 groups'], behind: 12 }
    expect(readAws({ awsSource: frame })).toEqual({ source: { state: 'connected', account: '3333', region: 'eu-west-1', sources: 2, behind: 12 } })
    expect(readAws({ awsSource: { v: 1, state: 'recorded', account: '…1234' } })).toEqual({ source: { state: 'recorded', account: '1234', region: '', sources: 0, behind: 0 } })
    expect(readAws({ awsSource: { v: 1, state: 'closing' } })).toMatchObject({ source: { state: 'ended' } })
  })
})
