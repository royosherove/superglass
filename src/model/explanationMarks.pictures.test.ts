import { describe, expect, it } from 'vitest'
import { blocksOfMarks, marksOfBlocks, noSuchPicture, NOT_A_PICTURE_LINE, PICTURE_BY_ADDRESS, pictureMark, picturesOfBlocks, readsBack, runsOfMarks } from './explanationMarks'
import { JPEG, PNG } from './testing/pictures'
import type { ExplanationBlock } from './types'

/* Pictures in a person's marks: the megabytes stay in the dialog's hand, and the field names them by their number. */


describe('a picture in hand, named in the field', () => {
  it('a line that is only the mark of a picture in hand is that picture, with what it shows', () => {
    const { blocks, notes } = blocksOfMarks('See the gate:\n![The gate](picture 2)\nand then go on.\n\n![](picture 1)', [PNG, JPEG])
    expect(blocks).toEqual([
      { block: 'text', runs: [{ text: 'See the gate:' }] },
      { block: 'picture', src: JPEG, alt: 'The gate' },
      { block: 'text', runs: [{ text: 'and then go on.' }] },
      { block: 'picture', src: PNG, alt: '' },
    ])
    expect(notes).toEqual([])
  })

  it('a line that names a picture the hand does not have is kept as the words it is, and says so', () => {
    const { blocks, notes } = blocksOfMarks('![The gate](picture 3)', [PNG])
    expect(blocks).toEqual([{ block: 'text', runs: [{ text: '![The gate](picture 3)' }] }])
    expect(notes).toEqual([noSuchPicture(3)])
    expect(noSuchPicture(3)).toBe('There is no picture 3: that line is kept as words.')
    expect(blocksOfMarks('![The gate](picture 1)').notes).toEqual([noSuchPicture(1)])
  })

  it('says a sentence once, however many lines it is true of', () => {
    expect(blocksOfMarks('![x](picture 9)\n\n![y](picture 9)\n\n![z](picture 8)', [PNG]).notes).toEqual([noSuchPicture(9), noSuchPicture(8)])
    expect(blocksOfMarks('See ![a](picture 1)\n\nand ![b](picture 1) too', [PNG]).notes).toEqual([NOT_A_PICTURE_LINE])
  })

  it('a line that is nearly a picture’s is kept as words and says how a picture’s line reads', () => {
    const nearly = ['See ![the gate](picture 1)', '![the gate](picture 1) as it is today', '![the gate](Picture 1)', `![${'w'.repeat(201)}](picture 1)`]
    for (const line of nearly) {
      const { blocks, notes } = blocksOfMarks(line, [PNG])
      expect(blocks.map((block) => block.block), line.slice(0, 40)).toEqual(['text'])
      expect(notes, line.slice(0, 40)).toEqual([NOT_A_PICTURE_LINE])
    }
    // A picture's own line, words that only mention a picture, and the mark shown as code say nothing.
    for (const line of ['![the gate](picture 1)', 'The picture (picture 1) is below.', 'Write `![the gate](picture 1)` on a line of its own.']) {
      expect(blocksOfMarks(line, [PNG]).notes, line).toEqual([])
    }
  })

  it('the mark among other words of a line is words: a picture is a line of its own', () => {
    expect(blocksOfMarks('Look: ![The gate](picture 1)', [PNG]).blocks).toEqual([{ block: 'text', runs: [{ text: 'Look: ![The gate](picture 1)' }] }])
  })

  it('a picture that is not there keeps its line and its place', () => {
    expect(blocksOfMarks('![The gate](picture 1)', [undefined]).blocks).toEqual([{ block: 'picture', alt: 'The gate' }])
  })

  it('what is laid back into the field is read back as it was, with the pictures of the blocks in hand', () => {
    const blocks: ExplanationBlock[] = [
      { block: 'heading', runs: [{ text: 'Gate' }] },
      { block: 'picture', src: PNG, alt: 'The gate, from above' },
      { block: 'text', runs: [{ text: 'A ' }, { text: 'person', strong: true }, { text: ' reads it.' }] },
      { block: 'picture', alt: 'gone' },
      { block: 'picture', src: JPEG, alt: '' },
    ]
    const marks = marksOfBlocks(blocks)
    expect(marks).toBe('# Gate\n\n![The gate, from above](picture 1)\n\nA **person** reads it.\n\n![gone](picture 2)\n\n![](picture 3)')
    expect(marks).not.toContain('base64')
    expect(picturesOfBlocks(blocks)).toEqual([PNG, undefined, JPEG])
    expect(blocksOfMarks(marks, picturesOfBlocks(blocks)).blocks).toEqual(blocks)
    expect(readsBack(blocks)).toBe(true)
  })

  it('a bracket in what a picture shows is written as a round one, and the dialog is told it does not read back', () => {
    expect(pictureMark('The gate [new]', 1)).toBe('![The gate [new)](picture 1)')
    expect(readsBack([{ block: 'picture', src: PNG, alt: 'The gate [new]' }])).toBe(false)
  })
})

describe('a picture written by its address', () => {
  it('is never a picture: it is a link to it, and a sentence says why', () => {
    const { blocks, notes } = blocksOfMarks('![a logo](https://example.com/logo.png)', [PNG])
    expect(blocks).toEqual([{ block: 'text', runs: [{ text: 'a logo', link: 'https://example.com/logo.png' }] }])
    expect(notes).toEqual([PICTURE_BY_ADDRESS])
    expect(PICTURE_BY_ADDRESS).toBe('A picture by its address is shown as a link: nothing is loaded from elsewhere when a card shows. To show the picture itself, use "Add a picture".')
  })

  it('is a link among other words and inside strong words too, and the sentence is said once', () => {
    const { blocks, notes } = blocksOfMarks('See ![one](https://example.com/1.png) and **![two](http://169.254.169.254/x)**.')
    expect(blocks).toEqual([
      {
        block: 'text',
        runs: [{ text: 'See ' }, { text: 'one', link: 'https://example.com/1.png' }, { text: ' and ' }, { text: 'two', strong: true, link: 'http://169.254.169.254/x' }, { text: '.' }],
      },
    ])
    expect(notes).toEqual([PICTURE_BY_ADDRESS])
  })

  it('with an address that may not be opened stays as it was typed, and nothing is said', () => {
    for (const typed of ['![x](javascript:alert(1))', '![x](/api/documents)', '![x](//evil.example/x.png)', '![x](data:image/png;base64,iVBORw0KGgo=)']) {
      const { blocks, notes } = blocksOfMarks(typed)
      expect(blocks.flatMap((block) => (block.block === 'text' ? block.runs : [])).map((run) => run.text).join(''), typed).toBe(typed)
      expect(blocks.flatMap((block) => (block.block === 'text' ? block.runs : [])).some((run) => run.link !== undefined)).toBe(false)
      expect(notes).toEqual([])
    }
  })

  it('inside code it is code', () => {
    expect(runsOfMarks('`![a](https://example.com/a.png)`')).toEqual([{ text: '![a](https://example.com/a.png)', code: true }])
    expect(blocksOfMarks('`![a](https://example.com/a.png)`').notes).toEqual([])
  })
})
