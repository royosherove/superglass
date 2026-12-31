import { readFileSync } from 'node:fs'
import { describe, expect, it } from 'vitest'
import { diagramMade, makesDiagram } from './activity'
import { createParser } from './streams'

const ANSWER = 'Created "review-team" (Review team): 1 shape.\nThe user can watch it at http://127.0.0.1:5199/?doc=review-team'

/** What the chat is told of a turn in which a harness writes these lines, one object each. */
function told(events: unknown[]): Array<{ line: string; diagram: string | undefined }> {
  const lines: Array<{ line: string; diagram: string | undefined }> = []
  const parser = createParser('claude-stream-json', { text: () => {}, session: () => {}, result: () => {}, activity: (line, _kind, diagram) => lines.push({ line, diagram }) })
  for (const event of events) parser.push(`${JSON.stringify(event)}\n`)
  parser.end()
  return lines
}

const call = (id: string, name: string, input: unknown): unknown => ({ type: 'assistant', message: { content: [{ type: 'tool_use', id, name, input }] } })
const answer = (id: string, text: string, failed = false): unknown => ({ type: 'user', message: { content: [{ type: 'tool_result', tool_use_id: id, content: [{ type: 'text', text }], ...(failed ? { is_error: true } : {}) }] } })

describe('the diagram an agent made, by its id', () => {
  it('is read from the first words of what create_diagram answered, and from nothing else', () => {
    expect(diagramMade(ANSWER)).toBe('review-team')
    expect(diagramMade(ANSWER.replace('Created', 'Replaced'))).toBe('review-team')
    expect(diagramMade('"review-team" is this drawing already: nothing was written.')).toBeUndefined()
    expect(diagramMade('created 201')).toBeUndefined()
    expect(diagramMade('Created "Not An Id" (x): 0 shapes.')).toBeUndefined()
    expect(diagramMade(`It said: ${ANSWER}`)).toBeUndefined()
  })

  it('is read where the tool writes it: the answer of create_diagram in mcp/server.ts still begins with those words', () => {
    const tool = readFileSync(new URL('../../mcp/server.ts', import.meta.url), 'utf8')
    for (const word of ['Created', 'Replaced']) expect(tool).toContain(`\`${word} \${showId(created.id)} (\${show(created.name)}): `)
  })

  it('is asked of create_diagram alone, by any name a harness gives the tool', () => {
    expect(makesDiagram('mcp__superglass__create_diagram')).toBe(true)
    expect(makesDiagram('create_diagram')).toBe(true)
    expect(makesDiagram('mcp__superglass__add_shapes')).toBe(false)
  })

  it('goes with the line that says the diagram was made, and with no other line of the turn', () => {
    const lines = told([
      call('t1', 'mcp__superglass__create_diagram', { name: 'Review team' }),
      answer('t1', ANSWER),
      call('t2', 'mcp__superglass__add_shapes', { id: 'review-team', shapes: [{}] }),
      answer('t2', ANSWER),
    ])
    expect(lines).toEqual([
      { line: 'Created the diagram "Review team"', diagram: 'review-team' },
      { line: 'Added 1 shape', diagram: undefined },
    ])
  })

  it('goes with the line of a diagram that was drawn anew, in the place of the one that had the id', () => {
    const lines = told([call('t1', 'mcp__superglass__create_diagram', { name: 'Review team', replace: true }), answer('t1', ANSWER.replace('Created', 'Replaced'))])
    expect(lines).toEqual([{ line: 'Drew the diagram "Review team" anew', diagram: 'review-team' }])
  })

  it('names no diagram where the call failed or its answer names none', () => {
    const lines = told([call('t1', 'mcp__superglass__create_diagram', { name: 'A' }), answer('t1', ANSWER, true), call('t2', 'mcp__superglass__create_diagram', { name: 'B' }), answer('t2', 'created 201')])
    expect(lines.map((line) => line.diagram)).toEqual([undefined, undefined])
  })
})
