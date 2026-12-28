import { afterAll, beforeAll, describe, expect, it } from 'vitest'
import { type ChatSession, chatSession } from './testing/chatSession'

/**
 * The points that bend a side of a loop, through the tools that the chat has: `apply_ops` lays them with the
 * operation that changes a loop, `get_diagram` says them back as the list that the operation takes, and
 * `get_catalogue` says the two fields with their bounds.
 */

let call: ChatSession['call']
let close: ChatSession['close']

beforeAll(async () => {
  ;({ call, close } = await chatSession('arch3d-mcp-loop-bends-'))
  const ops = [{ op: 'addShape', label: 'Kiln' }, { op: 'addShape', label: 'Loom' }, { op: 'addLoop', home: 'Kiln', end: 'Loom', id: 'h_mill' }]
  expect((await call('create_diagram', { name: 'Mill', ops })).refused).toBe(false)
})

afterAll(() => close())

describe('the points of a loop through the tools of the chat', () => {
  it('apply_ops lays a point on a side of a loop, and get_diagram says it as the list that the operation takes', async () => {
    const bent = await call('apply_ops', { id: 'mill', ops: [{ op: 'updateLoop', loop: 'h_mill', backBends: [{ at: 0.6, by: 2 }, { at: 0.25, by: 0.5 }] }] })
    expect(bent.refused, bent.text).toBe(false)
    expect(bent.text).toContain('1. Updated the loop (h_mill): backBends [{"at":0.25,"by":0.5},{"at":0.6,"by":2}]\n')
    const outline = (await call('get_diagram', { id: 'mill' })).text
    expect(outline).toContain('loop to n2 "Loom" and back (h_mill), backBends [{"at":0.25,"by":0.5},{"at":0.6,"by":2}]')
  })

  it('apply_ops hands on the refusal of a point that cannot stand, and the diagram keeps its points', async () => {
    const refused = await call('apply_ops', { id: 'mill', ops: [{ op: 'updateLoop', loop: 'h_mill', backBends: [{ at: 0.6, by: 0 }] }] })
    expect(refused.refused).toBe(true)
    expect(refused.text).toContain('"backBends[0].by" must be above 0, not 0.')
    expect((await call('get_diagram', { id: 'mill' })).text).toContain('backBends [{"at":0.25,"by":0.5},{"at":0.6,"by":2}]')
  })

  it('get_catalogue says the two fields of updateLoop with their bounds', async () => {
    const { text } = await call('get_catalogue', { operation: 'updateLoop' })
    expect(text).toContain('outBends, backBends (the points that bend the way out and the way back')
    expect(text).toContain('by, above 0 and at most 1,000,000, is how far out the line lies there')
    expect(text).toHaveLength(1147)
  })
})
