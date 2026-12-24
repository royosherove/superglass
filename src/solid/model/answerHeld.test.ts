import { describe, expect, it } from 'vitest'
import { readOf } from './answerHeld'
import { answerTo } from './jobs'
import type { Answer } from './jobs'
import { binaryStl, cube } from './testing/figures'

/** What a reader could say that the types do not let it say. */
const said = (answer: object): Answer => ({ n: 1, ask: 'read', ...answer }) as Answer

describe('an answer of the reader, held before it is believed', () => {
  it('a form is handed on with what its own head says of it', async () => {
    const answer = await answerTo({ n: 1, ask: 'read', file: binaryStl(cube()) })
    expect(readOf(answer, 0)).toMatchObject({ ok: true, triangles: 12, had: 12, plain: true })
  })

  it.each([
    ['bytes that are no form', new Uint8Array([83, 71, 49, 1])],
    ['what is no bytes', [83, 71, 49, 1]],
  ])('%s in the place of a form have failed', (_, stored) => {
    expect(readOf(said({ stored }), 0)).toEqual({ ok: false, why: 'failed' })
  })

  it('a refusal in a word of the list is handed on, with its count where that is one', () => {
    expect(readOf(said({ why: 'too-many', had: 3_000_000 }), 0)).toEqual({ ok: false, why: 'too-many', had: 3_000_000 })
    expect(readOf(said({ why: 'too-many', had: -1 }), 0)).toEqual({ ok: false, why: 'too-many' })
  })

  it.each([['a word of no list', 'made-up'], ['a name of every object', 'toString'], ['no word', 7]])('a refusal in %s has failed', (_, why) => {
    expect(readOf(said({ why }), 0)).toEqual({ ok: false, why: 'failed' })
  })

  it('a picture in the place of a read has failed', () => {
    expect(readOf({ n: 1, ask: 'picture', picture: null }, 0)).toEqual({ ok: false, why: 'failed' })
  })

  it('an ask that was given up is said in the word it was given up with', () => {
    expect(readOf('too-slow', 0)).toEqual({ ok: false, why: 'too-slow' })
  })

  it('what is said of the files beside is held to the list that was sent', () => {
    const read = readOf(said({ why: 'elsewhere', took: [0, 1, 1, 5, -1], missed: ['skin.bin', 7, ''], twice: 'both' }), 2)
    expect(read).toEqual({ ok: false, why: 'elsewhere', took: [0, 1], missed: ['skin.bin'] })
  })
})
