import { describe, expect, it } from 'vitest'
import type { DesignDocument, DocBlock } from '../../api/document'
import { previewLines } from './preview'

const HOLDS = { shapes: 0, layers: 1, shapesInside: 0, diagramsInside: 0, decisions: 0, toFix: null, quiet: 0 }
const document = (...blocks: DocBlock[]): DesignDocument => ({ name: 'A drawing', made: '2026-11-27T04:00:00.000Z', scenariosRun: 0, holds: HOLDS, sections: [{ id: 'short', blocks }] })

describe('how the document begins, in the dialog', () => {
  it('shows a heading and a paragraph as their words, with no mark of a format', () => {
    expect(previewLines(document({ block: 'heading', level: 2, words: 'In short' }, { block: 'words', words: 'A | B *x*' }), 40)).toEqual(['In short', 'A | B *x*'])
  })

  it('shows a table a row a line, and a list an item a line', () => {
    const blocks: DocBlock[] = [
      { block: 'table', head: ['Scenario', 'Done'], rows: [['A release', '11 of 13']] },
      { block: 'list', items: ['one'] },
      { block: 'list', items: ['first'], ordered: true },
    ]
    expect(previewLines(document(...blocks), 40)).toEqual(['Scenario  ·  Done', 'A release  ·  11 of 13', '• one', '1. first'])
  })

  it('shows the blocks of a shape, its explanation as plain lines, and no line for a picture', () => {
    const shape: DocBlock = {
      block: 'together',
      blocks: [
        { block: 'heading', level: 3, words: 'LLM gateway' },
        { block: 'picture', key: 'main', diagram: null, shows: 'From above.' },
        { block: 'explanation', level: 4, blocks: [{ block: 'text', runs: [{ text: 'One door', strong: true }, { text: ' for calls.' }] }] },
        { block: 'others', lead: 'Also on this layer', names: ['Skills', 'RAG DB'] },
      ],
    }
    expect(previewLines(document(shape), 40)).toEqual(['LLM gateway', 'One door for calls.', 'Also on this layer: Skills, RAG DB.'])
  })

  it('stops at the most lines it was asked for', () => {
    expect(previewLines(document({ block: 'list', items: ['a', 'b', 'c'] }), 2)).toEqual(['• a', '• b'])
  })
})
