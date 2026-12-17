// @vitest-environment jsdom
import { afterEach, describe, expect, it, vi } from 'vitest'
import { drawio } from '../import/drawio/format'
import { formatRow } from '../import/testing/rows'
import { DocumentError } from '../model/validate'
import { notOpened, readerNotLoaded } from './notify'

describe('the sentence of a file that could not be opened', () => {
  /** A name with a mark in it that closes a quotation and one that opens a quotation anew, and how a sentence says it. */
  const NAME = 'first” second “third'
  const SAID = '“first’ second ‘third”'
  const refused = (kind: DocumentError['kind']): DocumentError => new DocumentError('This cannot be read.', kind)

  it.each<[string, { name: string; type?: string }, DocumentError | Error, string]>([
    ['is no diagram', { name: NAME }, refused('not-a-diagram'), `${SAID} is not a Superglass diagram.`],
    ['is empty', { name: NAME }, refused('empty'), `${SAID} is empty, so there is no diagram in it.`],
    ['is a damaged diagram', { name: NAME }, refused('damaged'), `${SAID} is a Superglass diagram, but the file is damaged or incomplete.`],
    ['is a picture', { name: NAME, type: 'image/png' }, refused('not-json'), `${SAID} is a picture, not a Superglass diagram.`],
    ['is refused for another reason', { name: NAME }, refused('too-large'), `Could not open ${SAID}. This cannot be read.`],
  ])('says a file that %s by its name between quotation marks that the name cannot close', (_, file, error, begins) => {
    expect(notOpened(file, error).slice(0, begins.length)).toBe(begins)
  })

  it('says “This file”, and “the file” after other words, where nothing of the name shows', () => {
    expect(notOpened({ name: '\u202e\u2028' }, refused('not-a-diagram'))).toMatch(/^This file is not a Superglass diagram\./)
    expect(notOpened({ name: '\u202e\u2028' }, refused('too-large'))).toBe('Could not open the file. This cannot be read.')
  })

  it('says of a draw.io file whose reader could not be loaded one sentence: the name as any name is said, what did not load and what to do', () => {
    expect(readerNotLoaded(NAME)).toBe(`${SAID} was not opened, because the part of Superglass that reads draw.io files could not be loaded: try again, or reload the page.`)
    expect(readerNotLoaded('\u202e\u2028')).toBe('This file was not opened, because the part of Superglass that reads draw.io files could not be loaded: try again, or reload the page.')
  })

  it('says 80 characters of a long name, the last of them an ellipsis: more than a sentence of a drop says of one', () => {
    expect(notOpened({ name: `${'x'.repeat(300)}.txt` }, refused('not-a-diagram'))).toMatch(new RegExp(`^“x{79}…” is not a Superglass diagram\\.`))
  })
})

describe('the advice for a file that is no diagram', () => {
  afterEach(() => {
    vi.doUnmock('../name.mjs')
    vi.resetModules()
  })

  it('names every ending under which a diagram’s file is read, today’s first, whether the form waits or has turned', async () => {
    const declared = await vi.importActual<typeof import('../name.mjs')>('../name.mjs')
    for (const notYet of [['drawing'], []]) {
      vi.resetModules()
      vi.doMock('../name.mjs', () => ({ ...declared, TECH: declared.techForms({ word: 'kit', earlier: ['quib', 'zed'], notYet }) }))
      // The sentence and the refusal that it answers are of the same loading: the advice knows a refusal by its class.
      const [{ notOpened: said }, { DocumentError: Refused }] = await Promise.all([import('./notify'), import('../model/validate')])
      for (const kind of ['not-a-diagram', 'empty'] as const) {
        expect(said({ name: 'package.json' }, new Refused('This cannot be read.', kind), '', [drawio])).toContain(` Open a file saved from ${declared.NAME.display} (its name ends in .kit.json or .quib.json or .zed.json), or a draw.io file.`)
      }
    }
  })
})

describe('the formats of other diagram tools in what is said of a file', () => {
  it('names the format whose reader could not be loaded', () => {
    expect(readerNotLoaded('seq.chart', 'Chart')).toBe('“seq.chart” was not opened, because the part of Superglass that reads Chart files could not be loaded: try again, or reload the page.')
  })

  it.each([
    [[], 'a draw.io file'],
    [[formatRow('chart')], 'a draw.io or Chart file'],
    [[formatRow('chart'), formatRow('easel', { name: 'Easel' })], 'a draw.io, Chart or Easel file'],
  ])('offers a file that is no diagram every format of a list beside draw.io: %#', (more, offered) => {
    const sentence = notOpened({ name: 'package.json' }, new DocumentError('This cannot be read.', 'not-json'), '', [drawio, ...more])
    expect(sentence.endsWith(`, or ${offered}.`), sentence).toBe(true)
  })
})
