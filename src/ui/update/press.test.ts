import { describe, expect, it } from 'vitest'
import { MOST_LINE, MOST_SAID, readPress, STEPS } from './press'
import { readNews } from './news'
import { NPM_PACKAGE } from '../../name.mjs'

const failed = { state: 'failed', version: '0.4.0', says: 'It failed.', line: null, again: true }

describe('how an update by a press stands, as the page reads it', () => {
  it('is one of four states, each with its own words and nothing more', () => {
    expect(readPress({ state: 'ready', more: 1 })).toEqual({ state: 'ready' })
    expect(readPress({ state: 'refused', says: 'It cannot.', line: 'pnpm add it', more: 1 })).toEqual({ state: 'refused', says: 'It cannot.', line: 'pnpm add it' })
    expect(readPress({ state: 'refused', says: null, line: null })).toEqual({ state: 'refused', says: null, line: null })
    expect(readPress({ ...failed, more: 1 })).toEqual(failed)
    for (const step of STEPS) expect(readPress({ state: 'running', version: '0.4.0', step })).toEqual({ state: 'running', version: '0.4.0', step, then: [] })
    expect(readPress({ state: 'running', version: '0.4.0', step: 'restarting', then: ['Type /mcp.'] })).toMatchObject({ then: ['Type /mcp.'] })
  })

  it.each([
    ['nothing', undefined],
    ['a text', 'ready'],
    ['another state', { state: 'done' }],
    ['a refusal with no line named', { state: 'refused', says: null }],
    ['a sentence with a letter that is not seen', { ...failed, says: `It${String.fromCodePoint(0x202e)} failed.` }],
    ['a sentence that is too long', { ...failed, says: 'a'.repeat(MOST_SAID + 1) }],
    ['a line that is too long', { ...failed, line: 'a'.repeat(MOST_LINE + 1) }],
    ['a line of two lines', { ...failed, line: `one${String.fromCodePoint(10)}two` }],
    ['no word whether a press may try again', { ...failed, again: undefined }],
    ['a version that is none', { ...failed, version: 'latest' }],
    ['a step that is none', { state: 'running', version: '0.4.0', step: 'dancing' }],
    ['what is left to do as one text', { state: 'running', version: '0.4.0', step: 'waiting', then: 'Do it.' }],
  ])('is none where it is not whole: %s', (_, said) => {
    expect(readPress(said)).toBeNull()
  })

  it('stands beside the news, which is news without it all the same', () => {
    const answer = { state: 'newer', latest: '0.4.0', version: '0.3.0', line: `npm install -g ${NPM_PACKAGE}@0.4.0` }
    expect(readNews({ ...answer, press: { state: 'ready' } })?.press).toEqual({ state: 'ready' })
    expect(readNews({ ...answer, press: { state: 'done' } })).not.toHaveProperty('press')
  })
})
