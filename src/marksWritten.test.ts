import { afterEach, describe, expect, it, vi } from 'vitest'
import * as name from './name.mjs'

/**
 * Who writes a mark inside a file writes the word that the declaration writes, and what is read under an
 * earlier word is written again under that one. Held with made-up technical words, so that the rows stand
 * whatever today's word is: the name's guard holds that no running code types a mark by its letters.
 */

/** The writers as they are with made-up technical words in the declaration's place: `notYet` names the forms that wait. */
async function writersWith(notYet: string[]) {
  vi.resetModules()
  // The module of this file is handed at once: seven imports that run together do not wait for one another.
  vi.doMock('./name.mjs', () => ({ ...name, TECH: name.techForms({ word: 'kit', earlier: ['quib', 'zed'], notYet }) }))
  const [defaults, validate, fragment, format, mark, parts, words] = await Promise.all([
    import('./model/defaults'),
    import('./model/validate'),
    import('./commands/fragment'),
    import('./extend/format'),
    import('./api/scaffold/mark'),
    import('./solid/parts'),
    import('./solid/words'),
  ])
  return { ...defaults, ...validate, ...fragment, ...format, ...mark, ...parts, words }
}

/** What each writer lays into a file, by its kind. */
async function written(notYet: string[]) {
  const made = await writersWith(notYet)
  const drawing = made.createDocument('Made now')
  const parts = made.readParts({ zed: 'shape/1', parts: [{ is: 'box', at: [0, 0, 0], size: [10, 10, 10] }] })
  return {
    'a new drawing': drawing.format,
    'a drawing read under an earlier word': made.parseDocument(JSON.stringify({ ...drawing, format: 'zed' })).doc.format,
    'a run': made.RUN_FORMAT,
    'an extension': made.EXTENSION_FORMAT,
    'a copied fragment': Object.keys(JSON.parse(made.serializeFragment({ nodes: [], edges: [], layerOffsets: {} })))[0],
    'a starter': JSON.parse(made.markText(made.markOf('docs/drawing.kit.json', []))).madeBy,
    'parts read under an earlier word': parts.ok ? Object.keys(JSON.parse(parts.text))[0] : parts,
    'what is said of parts': made.words.FORM,
  }
}

describe('who writes a mark inside a file', () => {
  afterEach(() => {
    vi.doUnmock('./name.mjs')
    vi.resetModules()
  })

  it('writes today’s word once the form has turned: a new drawing, a drawing and parts that were read under an earlier word, a run, an extension, a fragment and a starter', async () => {
    expect(await written([])).toEqual({
      'a new drawing': 'kit',
      'a drawing read under an earlier word': 'kit',
      'a run': 'kit-run',
      'an extension': 'kit-extension',
      'a copied fragment': 'kit',
      'a starter': 'kit scaffold',
      'parts read under an earlier word': 'kit',
      'what is said of parts': 'Parts are { "kit": "shape/1", "parts": [ … ] }.',
    })
  })

  it('writes the earlier word while the form waits', async () => {
    expect(await written(['fileMark'])).toEqual({
      'a new drawing': 'quib',
      'a drawing read under an earlier word': 'quib',
      'a run': 'quib-run',
      'an extension': 'quib-extension',
      'a copied fragment': 'quib',
      'a starter': 'quib scaffold',
      'parts read under an earlier word': 'quib',
      'what is said of parts': 'Parts are { "quib": "shape/1", "parts": [ … ] }.',
    })
  })
})
