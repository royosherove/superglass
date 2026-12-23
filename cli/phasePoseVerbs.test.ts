import { describe, expect, it } from 'vitest'
import { viewActions } from './commands/view'
import { UsageError } from './errors'

/** `view <diagram> phase` and `view <diagram> pose`: the actions that the command line sends for them, and what it refuses before it sends. */

const pose = { position: [300, 400, 500], target: [0, 0, 0], projection: 'perspective', zoom: 1 }

function refused(...asked: Parameters<typeof viewActions>): string {
  try {
    viewActions(...asked)
  } catch (error) {
    if (error instanceof UsageError) return error.message
    throw error
  }
  return ''
}

describe('view: the verb phase', () => {
  it('takes one phase, by its name or its id, and the word none for every phase', () => {
    expect(viewActions('phase', ['Trial yard'])).toEqual([{ type: 'view', phase: 'Trial yard' }])
    expect(viewActions('phase', ['p2'])).toEqual([{ type: 'view', phase: 'p2' }])
    expect(viewActions('phase', ['none'])).toEqual([{ type: 'view', phase: null }])
    expect(viewActions('phase', [' None '])).toEqual([{ type: 'view', phase: null }])
  })

  it('is refused with no phase after it and with more than one', () => {
    expect(refused('phase', [])).toMatch(/^"view phase" takes one phase after it, by its name or its id, or none for every phase: not nothing\. /)
    expect(refused('phase', ['Trial', 'yard'])).toMatch(/^"view phase" takes one phase after it, by its name or its id, or none for every phase: not /)
    expect(refused('phase', [''])).toMatch(/^"view phase" takes one phase after it/)
  })
})

describe('view: the verb pose', () => {
  it('sends the camera as it was written, for the server to judge', () => {
    expect(viewActions('pose', [JSON.stringify(pose)])).toEqual([{ type: 'view', pose }])
    expect(viewActions('pose', ['{ "zoom": "far" }'])).toEqual([{ type: 'view', pose: { zoom: 'far' } }])
  })

  it('is refused where what follows is not one JSON text', () => {
    const said = /^"view pose" takes the whole camera after it as one JSON text, as "camera" of the view says it: /
    expect(refused('pose', [])).toMatch(said)
    expect(refused('pose', ['position=1,2,3'])).toMatch(said)
    expect(refused('pose', [JSON.stringify(pose), 'iso'])).toMatch(said)
  })
})
