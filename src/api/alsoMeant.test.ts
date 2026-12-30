import { describe, expect, it } from 'vitest'
import { conceptById } from '../model/defaults'
import { alsoMeant } from './alsoMeant'
import { findConcepts } from './catalogue'
import { findConcept } from './conceptNamed'

/** What a refusal offers for a concept that the catalogue does not hold, by what the written words mean. */

class Refused extends Error {}

/** The sentence that refuses a text; undefined where it is a concept. */
function refusalOf(written: string): string | undefined {
  try {
    findConcept((message) => {
      throw new Refused(message)
    }, written)
    return undefined
  } catch (error) {
    if (!(error instanceof Refused)) throw error
    return error.message
  }
}

/** The ids that the refusal of a text suggests, in their order. A text that is a concept suggests nothing and is said. */
function offered(written: string): string[] {
  const refusal = refusalOf(written)
  if (refusal === undefined) return ['placed']
  return [...(refusal.match(/Did you mean ([^?]*)\?/)?.[1] ?? '').matchAll(/"([^"]+)"/g)].map((hit) => hit[1])
}

describe('a guessed concept is offered the shapes that its words mean', () => {
  it.each([
    ['error', ['alarm', 'production-issue']],
    ['failure', ['alarm', 'production-issue']],
    ['retry', ['queue', 'wait']],
    ['timeout', ['wait', 'threshold']],
    ['quota', ['threshold', 'rate']],
    ['aws-service-quotas', ['threshold', 'rate']],
    ['rate-limit', ['rate', 'threshold']],
    ['throttle', ['rate', 'threshold']],
    ['alert', ['alarm']],
    ['bastion', ['gateway', 'computer']],
    ['dlq', ['queue']],
    ['dead-letter-queue', ['queue', 'everyday-letter']],
    ['lock', ['everyday-door-key']],
    ['bicycle', ['everyday-bicycle-courier']],
    ['message-bus', ['event-stream', 'queue']],
    ['event-bus', ['event-stream', 'queue']],
    ['frontend', ['client']],
    ['mobile-app', ['client', 'app']],
    ['backend', ['service']],
    ['microservice', ['service']],
    ['vm', ['sandbox', 'computer']],
    ['pod', ['sandbox', 'c4-container']],
    ['cron', ['schedule']],
    ['postgres', ['database']],
    ['bucket', ['storage']],
    ['proxy', ['gateway', 'llm-gateway']],
    ['document', ['artifact', 'spec']],
    ['program', ['programs-process']],
    ['company', ['external']],
    ['customer', ['user']],
    ['admin', ['user']],
    ['notification', ['email', 'sms']],
    ['delay', ['wait']],
  ])('"%s" is offered %j', (written, ids) => {
    expect(offered(written)).toEqual(ids)
  })

  it.each(['webhook', 'firewall', 'server'])('"%s" is a shape and is placed', (written) => {
    expect(offered(written)).toEqual(['placed'])
  })

  it.each([
    ['customers', ['user']],
    ['Rate Limit', ['rate', 'threshold']],
    ['bakery-bucket', ['storage']],
    ['oven errors', ['alarm', 'production-issue']],
    ['bread-order-db', ['database']],
    ['payment-gateway', ['gateway']],
    ['bicycle-parts-topic', ['topic']],
    ['web-app', ['client', 'app']],
    ['alerts', ['alarm']],
    ['cake-store', ['database']],
    ['laptop', ['local-computer']],
    ['login-page', ['app']],
  ])('"%s" is read whole, in the singular and by its last word: %j', (written, ids) => {
    expect(offered(written)).toEqual(ids)
  })
})

describe('a kind that is sent as a concept is told to be a kind', () => {
  it.each([
    ['note', 'note'],
    ['Sticky note', 'note'],
    ['text', 'text'],
    ['zone', 'zone'],
    ['cylinder', 'cylinder'],
    ['image', 'image'],
    ['cloud', 'cloud'],
    ['rounded-box', 'roundedBox'],
  ])('"%s" is the kind %s', (written, kind) => {
    expect(refusalOf(written)).toBe(`"${kind}" is a kind, not a concept: send "kind": "${kind}" and leave "concept" out.`)
  })
})

describe('where nothing fits, nothing is offered', () => {
  it.each(['state', 'baker', 'note7', 'sourdough-starter', '', 'aws', 'constructor'])('"%s"', (written) => {
    expect(offered(written)).toEqual([])
  })

  it('a word of five letters or fewer is near one letter away and not two', () => {
    expect(offered('quue')).toContain('queue')
    expect(offered('slakc')).toEqual([])
    expect(offered('servce')).toContain('service')
  })
})

describe('what a concept is called stays before what its words mean', () => {
  it.each([
    ['S3', 'aws-simple-storage-service'],
    ['S3 bucket', 'aws-res-simple-storage-service-bucket'],
    ['aws lambda function', 'aws-res-lambda-lambda-function'],
    ['pipeline', 'ci-pipeline'],
    ['webhooks', 'webhook'],
    ['task', 'task-item'],
    ['approval', 'approval-gate'],
    ['preview', 'preview-environment'],
    ['kubernetes', 'aws-elastic-kubernetes-service'],
    ['docker', 'docker-sandboxes'],
    ['container', 'app-container'],
    ['Build check', 'build'],
    ['Failing check', 'abstract-intake-test-finding'],
    ['Durable stores', 'abstract-durable-store'],
    ['Sandbox services', 'sandbox'],
    ['S3 bucket policy', 'aws-simple-storage-service'],
    ['order-service', 'service'],
    ['feedback', 'abstract-intake-customer-voice'],
  ])('"%s" is offered %s first', (written, id) => {
    expect(offered(written)[0]).toBe(id)
  })
})

describe('the search of the catalogue finds a shape by the same words', () => {
  it.each(['error', 'retry', 'timeout', 'quota', 'throttle', 'bastion', 'dlq', 'pod', 'bus', 'admin', 'company', 'notification', 'document', 'delay'])('"%s" finds one that its refusal offers among its first five', (word) => {
    const found = findConcepts(word).slice(0, 5).map((concept) => concept.id)
    expect(offered(word).some((id) => found.includes(id))).toBe(true)
  })

  it('a word that every object answers to stands for nothing', () => {
    expect(alsoMeant('constructor')).toEqual([])
    expect(alsoMeant('timeout').every((id) => conceptById(id) !== undefined)).toBe(true)
  })
})
