import { readFileSync } from 'node:fs'
import { resolve } from 'node:path'
import { fileURLToPath } from 'node:url'
import { afterEach, describe, expect, it, vi } from 'vitest'
import { TECH, techForms, type TechWords } from '../name.mjs'
import { sourcesOf } from '../testing/imports'
import { traceWordsRead, traceWordWritten, type TraceWordKind } from './traceWords'

const ROOT = fileURLToPath(new URL('../..', import.meta.url))

/** What each kind adds behind the word: a name behind a dot, and the word of no shape behind a colon. */
const TAILS: Record<TraceWordKind, string> = { shape: '.shape', why: '.why', added: '.added', cost: '.cost', madeUp: '.made_up', scope: '.made-up', noShape: ':none' }
const KINDS = Object.keys(TAILS) as TraceWordKind[]

/** The words of a trace as they are with made-up technical words in the declaration's place. */
async function wordsOf(words: TechWords): Promise<typeof import('./traceWords')> {
  vi.resetModules()
  vi.doMock('../name.mjs', () => ({ TECH: techForms(words) }))
  return import('./traceWords')
}

afterEach(() => {
  vi.doUnmock('../name.mjs')
  vi.resetModules()
})

describe('the app’s own words in a trace', () => {
  it('writes each of the app’s own words in a trace with the earlier word while the form waits and with today’s once it has turned, and reads each under every word, today’s first: a name behind a dot, the word of no shape behind a colon', async () => {
    const spelled = (word: string) => KINDS.map((kind) => `${word}${TAILS[kind]}`)
    const read = KINDS.map((kind) => ['kit', 'quib', 'zed'].map((word) => `${word}${TAILS[kind]}`))
    const waits = await wordsOf({ word: 'kit', earlier: ['quib', 'zed'], notYet: ['traceWord'] })
    expect(KINDS.map(waits.traceWordWritten)).toEqual(spelled('quib'))
    expect(KINDS.map(waits.traceWordsRead)).toEqual(read)
    const turned = await wordsOf({ word: 'kit', earlier: ['quib', 'zed'], notYet: [] })
    expect(KINDS.map(turned.traceWordWritten)).toEqual(spelled('kit'))
    expect(KINDS.map(turned.traceWordsRead)).toEqual(read)
    // Today's declaration: each word is written as its form is, and read under every word.
    expect(KINDS.map(traceWordWritten)).toEqual(spelled(TECH.traceWord.written))
    expect(KINDS.map(traceWordsRead)).toEqual(KINDS.map((kind) => TECH.traceWord.read.map((word) => `${word}${TAILS[kind]}`)))
  })

  it('no file of src but this one asks the declaration for the word of a trace', () => {
    const asking = sourcesOf('src').filter((file) => /\btraceWord\b/.test(readFileSync(resolve(ROOT, file), 'utf8')))
    expect(asking).toEqual(['src/model/traceWords.ts'])
  })
})
