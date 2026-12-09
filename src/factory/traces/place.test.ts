import { describe, expect, it } from 'vitest'
import { parseRun, serializeRun } from '../../model/validate'
import { readFactory } from '../engine'
import { factoryDoc } from '../engine/testkit'
import { agentSays, modelSays, otlpOf, toolSays } from './fixtures'
import type { MadeSpan } from './fixtures'
import { namesToKeep, placeTrace, recordOf, sayNoShape, stillPlaced, TRACE_NAMES_FACT } from './index'
import { foldName } from './names'
import { drawing, fileOf, recorded, sample } from './testkit'
import { isRefusal } from './types'
import type { PlaceOptions } from './types'

// Every sample is MADE UP (fixtures/MADE-UP.txt): no system wrote it.

const FIRST = 'agent-3-model-2-tool.otlp.json'
const AGENT: MadeSpan = { name: 'invoke_agent Support agent', from: 0, to: 10_000, says: agentSays('Support agent') }

/** The rows of a trace on a drawing: what, name, shape, how, whether it is a guess. */
function rows(text: string, doc = drawing(), opts?: PlaceOptions) {
  return placeTrace(fileOf(text), readFactory(doc), opts).rows.map((row) => [row.what, row.name, row.shape, row.how, row.guess])
}

describe('placing, rule by rule', () => {
  it('compares names folded, and leaves a first word "amazon" or "aws" off both sides', () => {
    expect(foldName('billing-agent')).toBe(foldName('Billing agent'))
    expect(foldName('search_orders')).toBe('search orders')
    expect(foldName('DynamoDB')).toBe(foldName('Amazon DynamoDB'))
    expect(foldName('AWS Lambda')).toBe('lambda')
    expect(foldName('AWS')).toBe('aws')
    expect(foldName('  POST   /invocations ')).toBe('post invocations')
  })

  it('places the first sample by itself: three names by the text on a shape, the model by who serves it', () => {
    expect(rows(sample(FIRST))).toEqual([
      ['agent', 'Support agent', 'agent', 'name', false],
      ['model', 'example-model-1', 'bedrock', 'provider', true],
      ['tool', 'search_orders', 'search', 'name', false],
      ['tool', 'send_reply', 'send', 'name', false],
    ])
  })

  it('1. the person\'s word wins: a shape, no shape, and the names they left out before', () => {
    const by = (opts: PlaceOptions) => rows(sample(FIRST), drawing(), opts).map((row) => [row[1], row[2], row[3]])
    expect(by({ choices: new Map([['search_orders', 'send'], ['Support agent', null]]) })).toEqual([
      ['Support agent', null, 'you'],
      ['example-model-1', 'bedrock', 'provider'],
      ['search_orders', 'send', 'you'],
      ['send_reply', 'send', 'name'],
    ])
    expect(by({ leftOut: ['send_reply'] })[3]).toEqual(['send_reply', null, 'you'])
    // By the row's own key as well; a choice wins over a name left out; a shape that is gone is no choice.
    const key = placeTrace(fileOf(sample(FIRST)), readFactory(drawing())).rows[3].key
    expect(by({ choices: new Map([[key, 'agent']]), leftOut: ['send_reply'] })[3]).toEqual(['send_reply', 'agent', 'you'])
    expect(by({ choices: new Map([['send_reply', 'no-such-shape']]) })[3]).toEqual(['send_reply', 'send', 'name'])
  })

  it('2. a name kept with the diagram wins over a shape\'s text', () => {
    const doc = drawing({ facts: { send: { [TRACE_NAMES_FACT]: 'lookup, Search-Orders , example-model-1' } } })
    expect(rows(sample(FIRST), doc).map((row) => [row[1], row[2], row[3], row[4]])).toEqual([
      ['Support agent', 'agent', 'name', false],
      ['example-model-1', 'send', 'kept', false],
      ['search_orders', 'send', 'kept', false],
      ['send_reply', 'send', 'name', false],
    ])
    // Kept on two shapes: neither is "the" shape, and the next rules decide.
    const twice = drawing({ facts: { send: { [TRACE_NAMES_FACT]: 'search_orders' }, bedrock: { [TRACE_NAMES_FACT]: 'search_orders' } } })
    expect(rows(sample(FIRST), twice)[2]).toEqual(['tool', 'search_orders', 'search', 'name', false])
  })

  it('3. the trace\'s own word: a shape\'s id, else the one shape with that text; such spans are a row of their own', () => {
    // The service is called after no shape, so that a step with no word of its own is not placed by rule 5.
    const text = otlpOf([
      AGENT,
      { name: 'step one', from: 100, to: 200, parent: 0, says: { 'superglass.shape': 'send' } },
      { name: 'step one', from: 300, to: 400, parent: 0, says: { 'superglass.shape': 'SEARCH-ORDERS' } },
      { name: 'step one', from: 500, to: 600, parent: 0 },
      { name: 'step one', from: 700, to: 800, parent: 0, says: { 'superglass.shape': 'nowhere' } },
    ], { service: 'worker' })
    expect(rows(text).slice(1)).toEqual([
      ['step', 'step one', 'send', 'trace', false],
      ['step', 'step one', 'search', 'trace', false],
      ['step', 'step one', null, 'none', false],
      ['step', 'step one', null, 'none', false],
    ])
  })

  it('4. by its name: the text on exactly one shape; on several it has no shape and says why', () => {
    const doc = drawing({ more: [['s1', 'Search', 'mcp-server'], ['s2', 'search', 'mcp-server'], ['s3', 'SEARCH', 'mcp-server']] })
    const placing = placeTrace(fileOf(otlpOf([AGENT, { name: 'execute_tool Search', from: 1, to: 2, parent: 0, says: toolSays('Search') }])), readFactory(doc))
    expect(placing.rows[1]).toMatchObject({ what: 'tool', name: 'Search', shape: null, how: 'none', guess: false, why: '3 shapes are called Search' })
    expect(sayNoShape(placing.rows[1])).toBe('1 span at Search has no shape: 3 shapes are called Search')
    expect(sayNoShape(placing.rows[1], { quote: (name) => `"${name}"` })).toBe('1 span at "Search" has no shape: 3 shapes are called "Search"')
  })

  it('4. "DynamoDB" lands on the shape "Amazon DynamoDB"', () => {
    const doc = drawing({ more: [['db', 'Amazon DynamoDB', 'database']] })
    expect(rows(otlpOf([AGENT, { name: 'DynamoDB', from: 1, to: 2, parent: 0 }]), doc)[1]).toEqual(['step', 'DynamoDB', 'db', 'name', false])
  })

  it('5. by its service\'s name, for a step whose spans are all of one service: a guess', () => {
    const doc = drawing({ more: [['billing', 'Billing agent', 'ephemeral-agent']] })
    const step = [{ name: 'POST /invocations', from: 1, to: 2 }]
    expect(rows(otlpOf(step, { service: 'billing-agent' }), doc)).toEqual([['step', 'POST /invocations', 'billing', 'service', true]])
    // Of two services: no guess. And never for an agent, a tool or a model.
    const two = `${otlpOf(step, { service: 'billing-agent' })}\n${otlpOf(step, { service: 'other', trace: 'ab' })}`
    expect(rows(two, doc)).toEqual([['step', 'POST /invocations', null, 'none', false]])
    expect(rows(otlpOf([{ name: 'execute_tool x', from: 1, to: 2, says: toolSays('x') }], { service: 'billing-agent' }), doc)).toEqual([['tool', 'x', null, 'none', false]])
  })

  it('7. by who serves it, for a model, when exactly one shape is of that concept: a guess', () => {
    const model = [AGENT, { name: 'chat m', from: 1, to: 2, parent: 0, says: modelSays('m') }]
    expect(rows(otlpOf(model))[1]).toEqual(['model', 'm', 'bedrock', 'provider', true])
    // Two shapes of the concept: who serves it does not say which. Two models on the drawing: its kind neither.
    expect(rows(otlpOf(model), drawing({ more: [['b2', 'Bedrock too', 'bedrock']] }))[1]).toEqual(['model', 'm', null, 'none', false])
  })

  it('8. by its kind, for a model, when the drawing has exactly one shape of the family of models: a guess', () => {
    const doc = drawing({ concepts: { bedrock: 'llm-inference' } })
    const model = [AGENT, { name: 'chat m', from: 1, to: 2, parent: 0, says: { 'gen_ai.operation.name': 'chat', 'gen_ai.request.model': 'm', 'gen_ai.provider.name': 'anthropic' } }]
    expect(rows(otlpOf(model), doc)[1]).toEqual(['model', 'm', 'bedrock', 'kind', true])
  })

  it('never places a tool or an agent by its kind: a wrong shape lit is worse than a row that asks', () => {
    const doc = drawing({ without: ['send'] })
    const text = otlpOf([{ name: 'invoke_agent Other', from: 0, to: 10, says: agentSays('Other agent') }, { name: 'execute_tool other', from: 1, to: 2, parent: 0, says: toolSays('other_tool') }])
    expect(rows(text, doc)).toEqual([['agent', 'Other agent', null, 'none', false], ['tool', 'other_tool', null, 'none', false]])
  })

  it('places on a shape that takes part in a run only, a shape inside a shape too', () => {
    const doc = factoryDoc(
      [{ id: 'outer', label: 'Outer', inside: 'd1' }, { id: 'zone', label: 'Inner tool', kind: 'zone' }],
      [],
      { d1: { shapes: [{ id: 'in', label: 'Inner tool' }], connectors: [] } },
    )
    const graph = readFactory(doc)
    const file = fileOf(otlpOf([{ name: 'Inner tool', from: 0, to: 1000 }]))
    const placing = placeTrace(file, graph)
    // The zone of the same text takes no part: the name is the text of ONE shape that can hold spans.
    expect(placing.rows[0]).toMatchObject({ shape: 'outer/in', how: 'name' })
    const reading = recordOf(file, placing, graph, doc)
    if (isRefusal(reading)) throw new Error(reading.say)
    expect(reading.run.spans.map((span) => span.at)).toEqual(['outer/in'])
    expect(parseRun(serializeRun(reading.run))).toEqual(reading.run)
  })
})

describe('the names to keep with the diagram', () => {
  it('joins what a person placed and what was guessed to the shape\'s fact, and says what cannot be kept', () => {
    const long = 'x'.repeat(61)
    const text = otlpOf([
      AGENT,
      { name: 'chat example-model-1', from: 1, to: 2, parent: 0, says: modelSays('example-model-1') },
      { name: 'execute_tool a', from: 3, to: 4, parent: 0, says: toolSays('find_orders') },
      { name: 'execute_tool b', from: 5, to: 6, parent: 0, says: toolSays('a, b') },
      { name: 'execute_tool c', from: 7, to: 8, parent: 0, says: toolSays(long) },
      { name: 'execute_tool d', from: 9, to: 10, parent: 0, says: toolSays('left alone') },
    ])
    const doc = drawing({ facts: { search: { [TRACE_NAMES_FACT]: 'lookup' } } })
    const graph = readFactory(doc)
    const placing = placeTrace(fileOf(text), graph, { choices: new Map([['find_orders', 'search'], ['a, b', 'search'], [long, 'search'], ['left alone', null]]) })
    expect(namesToKeep(placing, graph)).toEqual({
      facts: [
        // A guess is kept too, so that the next trace asks nothing. A name placed by the text on a shape needs no keeping.
        { shape: 'bedrock', value: 'example-model-1', added: ['example-model-1'] },
        { shape: 'search', value: 'lookup, find_orders', added: ['find_orders'] },
      ],
      // A comma would cut the name in two; more than 60 characters is where the text for an agent cuts a fact.
      notKept: [{ name: 'a, b', why: 'plain' }, { name: long, why: 'plain' }],
    })
    // What is kept is found again by rule 2, with nothing asked.
    const again = drawing({ facts: { search: { [TRACE_NAMES_FACT]: 'lookup, find_orders' }, bedrock: { [TRACE_NAMES_FACT]: 'example-model-1' } } })
    expect(placeTrace(fileOf(text), readFactory(again)).rows.slice(1, 3).map((row) => [row.name, row.shape, row.how])).toEqual([['example-model-1', 'bedrock', 'kept'], ['find_orders', 'search', 'kept']])
  })

  it('does not keep a name that no longer fits the fact\'s 200 characters', () => {
    const full = Array.from({ length: 19 }, (_, i) => `name-${String(i).padStart(4, '0')}`).join(', ')
    expect(full.length).toBeGreaterThan(190)
    const doc = drawing({ facts: { search: { [TRACE_NAMES_FACT]: full } } })
    const graph = readFactory(doc)
    const text = otlpOf([AGENT, { name: 'execute_tool a', from: 3, to: 4, parent: 0, says: toolSays('find_orders') }])
    const placing = placeTrace(fileOf(text), graph, { choices: new Map([['find_orders', 'search']]) })
    expect(namesToKeep(placing, graph)).toEqual({ facts: [], notKept: [{ name: 'find_orders', why: 'room' }] })
  })
})

describe('a recorded run on a drawing that has changed', () => {
  it('says which of its shapes and connectors the drawing still has, by the names the record has for them', () => {
    const { run } = recorded(sample(FIRST), FIRST).reading
    expect(stillPlaced(run, readFactory(drawing()))).toEqual({ here: ['agent', 'bedrock', 'search', 'send'], gone: [], connectors: [] })
    expect(stillPlaced(run, readFactory(drawing({ without: ['send', 'bedrock'] })))).toEqual({
      here: ['agent', 'search'],
      gone: [{ id: 'bedrock', name: 'Bedrock', spans: 3 }, { id: 'send', name: 'send_reply', spans: 1 }],
      // The two connectors had no text: each is said in words, never by its id.
      connectors: [{ id: 'c1', name: 'a connector with no name', spans: 6 }, { id: 'c3', name: 'a connector with no name', spans: 2 }],
    })
  })
})
