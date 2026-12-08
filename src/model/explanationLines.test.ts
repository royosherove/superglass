import { describe, expect, it } from 'vitest'
import { wordsOf } from './explanation'
import { readExplanation } from './explanationRead'
import { blocksOfMarks, marksOfBlocks, readsBack } from './explanationMarks'
import type { ExplanationBlock, ExplanationRun } from './types'

/**
 * A line a person begins with Enter is a line of its paragraph: the marks' reader keeps the break, the one
 * reader keeps it in a paragraph's words, and the marks laid back into the field are read as the same blocks.
 */

const text = (...runs: ExplanationRun[]): ExplanationBlock[] => [{ block: 'text', runs }]
const again = (blocks: ExplanationBlock[]): ExplanationBlock[] => blocksOfMarks(marksOfBlocks(blocks)).blocks
const UNSEEN_READ = 'A line break or a mark that is not seen was read as a space.'

describe('two lines typed with one Enter', () => {
  it('are two lines of one paragraph', () => {
    expect(blocksOfMarks('first line\nsecond line')).toEqual({ blocks: text({ text: 'first line\nsecond line' }), notes: [], unknown: [] })
  })

  it('are two paragraphs with an empty line between them, as they were', () => {
    expect(blocksOfMarks('first line\n\nsecond line').blocks).toEqual([...text({ text: 'first line' }), ...text({ text: 'second line' })])
  })

  it('lose the spaces a line ends and begins with', () => {
    expect(blocksOfMarks('first line   \n   second line').blocks).toEqual(text({ text: 'first line\nsecond line' }))
  })

  it.each([
    'first line\nsecond line',
    'The task goes on *only* when the plan is agreed.\nSee [the rule](https://example.com/rule).',
    'one\ntwo\nthree\n\nfour\nfive',
    '**strong over\ntwo lines** and on',
    '[the\nrule](https://example.com/rule)',
    '-\nnot a list',
  ])('are laid back into the field as they were typed, and read again as the same blocks: %j', (typed) => {
    const { blocks } = blocksOfMarks(typed)
    expect(marksOfBlocks(blocks)).toBe(typed)
    expect(again(blocks)).toEqual(blocks)
    expect(readsBack(blocks)).toBe(true)
  })

  it('carry a mark over the break: strong words and a link’s words may go on in the next line', () => {
    expect(blocksOfMarks('**strong over\ntwo lines** and on').blocks).toEqual(text({ text: 'strong over\ntwo lines', strong: true }, { text: ' and on' }))
    expect(blocksOfMarks('[the\nrule](https://example.com/rule)').blocks).toEqual(text({ text: 'the\nrule', link: 'https://example.com/rule' }))
  })

  it('leave stars that stand against the break as words, as stars against a space are', () => {
    expect(blocksOfMarks('**first\n** second').blocks).toEqual(text({ text: '**first\n** second' }))
    expect(blocksOfMarks('*\nfirst*').blocks).toEqual(text({ text: '*\nfirst*' }))
  })
})

describe('a line break in what a file or a script wrote', () => {
  it('stays in a paragraph’s words, one between two lines and with no space beside it, and nothing is said', () => {
    const { blocks, notes } = readExplanation(text({ text: 'first \n \n second' }, { text: ' third\nfourth', strong: true }))
    expect(blocks).toEqual(text({ text: 'first\nsecond' }, { text: ' third\nfourth', strong: true }))
    expect(notes).toEqual([])
  })

  it('is a space in a heading and in a list, and that is said', () => {
    const { blocks, notes } = readExplanation([
      { block: 'heading', runs: [{ text: 'a\nb' }] },
      { block: 'list', ordered: false, items: [[{ text: 'c\nd' }]] },
    ])
    expect(blocks).toEqual([
      { block: 'heading', runs: [{ text: 'a b' }] },
      { block: 'list', ordered: false, items: [[{ text: 'c d' }]] },
    ])
    expect(notes).toEqual([UNSEEN_READ])
  })

  it('is a space where an explanation is named by its words on one line', () => {
    expect(wordsOf(text({ text: 'first\nsecond' }))).toBe('first second')
  })

  it('is laid back strong words first, the break outside their stars, where a script’s strong words end in it', () => {
    const blocks = text({ text: 'Note:\n', strong: true }, { text: 'use the plan.' })
    expect(marksOfBlocks(blocks)).toBe('**Note:**\nuse the plan.')
    expect(readsBack(blocks)).toBe(true)
  })

  it('cannot be typed where a line of a paragraph begins as a list or a heading does: the dialog is told', () => {
    expect(readsBack(text({ text: 'see:\n- one' }))).toBe(false)
    expect(readsBack(text({ text: '- not a list' }))).toBe(false)
  })
})
