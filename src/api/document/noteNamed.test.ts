import { describe, expect, it } from 'vitest'
import { createDocument, createNode } from '../../model/defaults'
import { NOTE_WORDS, stickyNote } from '../../model/testing/documentNote'
import type { ArchDocument } from '../../model/types'
import { designDocument, documentHtml, documentMarkdown } from '.'

const MADE = '2026-11-27T04:00:00.000Z'

const SAYS = { factory: { facts: { Owner: 'Ana' } } }

/** A drawing of one shape with a block of its own and one sticky note beside it, which has a block of its own where `owned` is asked. */
function drawing(as: 'document' | 'plain', owned = false): ArchDocument {
  const doc = createDocument('Orders')
  const intake = { ...createNode({ layerId: doc.groundLayerId, label: 'Intake' }), ...SAYS }
  const note = { ...stickyNote(doc.groundLayerId, as), ...(owned && SAYS) }
  doc.nodes = { [intake.id]: intake, [note.id]: note }
  return doc
}

const written = (doc: ArchDocument): { markdown: string; html: string } => {
  const document = designDocument(doc, { made: MADE })
  return { markdown: documentMarkdown(document), html: documentHtml(document) }
}

describe('a sticky note in the design document', () => {
  it('is listed by its words where it is a small document, in Markdown and in HTML', () => {
    const { markdown, html } = written(drawing('document'))
    expect(markdown).toContain(`Also on this layer: "${NOTE_WORDS}".`)
    expect(html).toContain(`<p>Also on this layer: ${NOTE_WORDS}.</p>`)
  })

  it('heads its own block by its words where it is a small document', () => {
    expect(written(drawing('document', true)).markdown).toContain(`### "${NOTE_WORDS}"\n`)
  })

  it('is listed as typed where it is a plain note that holds the same marks', () => {
    const { markdown } = written(drawing('plain'))
    expect(markdown).toContain(String.raw`Also on this layer: "# Plan - \*\*first\*\* step".`)
    expect(markdown).not.toContain(NOTE_WORDS)
  })
})
