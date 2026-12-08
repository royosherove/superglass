import { describe, expect, it } from 'vitest'
import { readFactory } from '../../../factory/engine'
import type { PlacingRow } from '../../../factory/traces'
import { drawing } from '../../../factory/traces/testkit'
import type { ArchDocument } from '../../../model/types'
import { loadSample } from '../../../samples'
import { SAID } from './marks'
import { fits, foldWords, guessWords, HOW_WORDS, howWords, listedWords, offered, ordered, rankOf } from './table'
import type { Fitted } from './table'

/** The words and the order of the table of names. Every name here is made up. */

const row = (name: string, shape: string | null, how: PlacingRow['how'], more: Partial<PlacingRow> = {}): PlacingRow => ({
  key: `tool\n${name}`,
  what: 'tool',
  name,
  spans: 1,
  shape,
  how,
  guess: how === 'service' || how === 'aws' || how === 'provider' || how === 'kind',
  ...more,
})

describe('the table of names', () => {
  it('lists the rows with no shape first, then the guesses, and folds the sure ones', () => {
    const rows = [row('sure', 'a', 'name'), row('guess', 'b', 'provider'), row('none', null, 'none'), row('kept', 'c', 'kept'), row('left', null, 'you')]
    const { open, sure } = ordered(rows)
    expect(open.map((one) => one.name)).toEqual(['none', 'left', 'guess'])
    expect(sure.map((one) => one.name)).toEqual(['sure', 'kept'])
    expect(rows.map(rankOf)).toEqual([2, 1, 0, 2, 0])
  })

  it('a row a person has chosen for stays where it stood when the table opened, and a row that lost its shape comes forward', () => {
    const opened = [row('none', null, 'none'), row('guess', 'b', 'provider'), row('sure', 'a', 'name')]
    const stood = new Map(opened.map((one) => [one.key, rankOf(one)] as const))
    // The person placed the first, changed the guess to their own word, and took the shape off the third.
    const now = [row('none', 'z', 'you'), row('guess', 'y', 'you'), row('sure', null, 'you')]
    const { open, sure } = ordered(now, stood)
    expect(open.map((one) => one.name)).toEqual(['none', 'sure', 'guess'])
    expect(sure).toEqual([])
    // Without what stood, the same rows would all be out of sight but the one with no shape.
    expect(ordered(now).open.map((one) => one.name)).toEqual(['sure'])
  })

  it('says how each name came to its shape, and why not where the reader says it', () => {
    expect(HOW_WORDS).toEqual({
      kept: 'kept with the diagram',
      name: 'by its name',
      service: "by its service's name",
      aws: 'by its AWS service',
      provider: 'by who serves it',
      kind: 'by its kind',
      you: 'by you',
      trace: "by the trace's own word",
      none: 'not placed',
    })
    expect(howWords(row('search_orders', null, 'none', { why: '3 shapes are called Search' }))).toBe('not placed: 3 shapes are called Search')
    expect(howWords(row('x', 'a', 'provider'))).toBe('by who serves it')
  })

  it('words the fold and what will be listed', () => {
    expect(foldWords([row('a', 'a', 'name'), row('b', 'b', 'name')])).toBe('and 2 names placed by the text on a shape')
    expect(foldWords([row('a', 'a', 'name')])).toBe('and 1 name placed by the text on a shape')
    expect(foldWords([row('a', 'a', 'name'), row('b', 'b', 'kept')])).toBe('and 2 names placed already')
    expect(listedWords(0)).toBe('')
    expect(listedWords(1)).toBe('1 span will be listed, not drawn.')
    expect(listedWords(1250)).toBe('1,250 spans will be listed, not drawn.')
  })

  it('says a name a rule that guesses placed, as the tab lists it', () => {
    expect(guessWords(row('POST /v1/orders/lookup', 'agent', 'service'), 'Support agent')).toBe("1 span at POST /v1/orders/lookup is placed on Support agent by its service's name")
    expect(guessWords(row('example-model-1', 'bedrock', 'provider', { spans: 1250 }), 'Bedrock')).toBe('1,250 spans at example-model-1 are placed on Bedrock by who serves it')
    // Asked with the marks, the name can be found again and shown as text in its own direction.
    expect(guessWords(row('GetItem', 'db', 'aws'), 'Orders table', SAID)).toBe('1 span at \u0001GetItem\u0001 is placed on Orders table by its AWS service')
  })
})

/** The shapes of a drawing that take part in a run, as the choice of shapes knows them. */
function shapesOf(doc: ArchDocument): Fitted[] {
  const shapes: Fitted[] = []
  for (const station of readFactory(doc).stations.values()) if (station.role !== 'none') shapes.push({ label: station.label, family: station.family, concept: station.concept })
  return shapes
}

describe('the choice of shapes: those of the fitting family first', () => {
  const example = shapesOf(loadSample('ticket-to-pull-request') as ArchDocument)
  const labels = (list: readonly Fitted[]): string[] => list.map((shape) => shape.label)

  it('for a tool, the shapes a tool call lands on come first: on the example "Ticket to pull request" the shape "Tools", which the alphabet puts last', () => {
    const byText = labels(example).sort((a, b) => a.localeCompare(b))
    expect(byText[byText.length - 1]).toBe('Tools')
    const forTool = labels(offered('tool', example))
    expect(forTool[0]).toBe('Tools')
    // Every shape is offered once, and the rest stand by their texts.
    expect([...forTool].sort((a, b) => a.localeCompare(b))).toEqual(byText)
    expect(forTool.slice(1)).toEqual(byText.filter((label) => label !== 'Tools'))
  })

  it('a tool is "Tool or MCP server" or "Tool gateway" in the catalogue (its family "Extensions"), never its family "Tools", and an AWS service counts as what it runs as', () => {
    expect(fits('tool', { family: 'Extensions', concept: 'mcp-server' })).toBe(true)
    expect(fits('tool', { family: 'Extensions', concept: 'tool-gateway' })).toBe(true)
    // The catalogue's family "Tools" holds the work queue, the traces, the sandbox and the stage; "Extensions" holds skills and hooks too.
    expect(fits('tool', { family: 'Tools', concept: 'work-queue' })).toBe(false)
    expect(fits('tool', { family: 'Tools', concept: 'traces' })).toBe(false)
    expect(fits('tool', { family: 'Extensions', concept: 'skill' })).toBe(false)
    expect(fits('tool', { family: 'Extensions' })).toBe(false)
    expect(fits('step', { family: 'Extensions', concept: 'mcp-server' })).toBe(false)
  })

  it('for an agent and a model the family is the catalogue’s own: on the small drawing a tool sees its two tools first, a model Bedrock', () => {
    const small = shapesOf(drawing())
    expect(labels(offered('tool', small))).toEqual(['search_orders', 'send_reply', 'Bedrock', 'Support agent'])
    expect(labels(offered('model', small))[0]).toBe('Bedrock')
    expect(labels(offered('agent', small))[0]).toBe('Support agent')
    expect(labels(offered('step', small))).toEqual(['Bedrock', 'search_orders', 'send_reply', 'Support agent'])
    expect(labels(offered('agent', example)).slice(0, 2).every((label) => /agent/i.test(label))).toBe(true)
  })
})
