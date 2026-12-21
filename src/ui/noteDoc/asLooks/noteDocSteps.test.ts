import { describe, expect, it } from 'vitest'
import { marksOfBlocks } from '../../../model/explanationMarks'
import type { ExplanationBlock } from '../../../model/types'
import {
  BLOCKS_FULL,
  EMPTY_ALREADY,
  ITEMS_FULL,
  NO_ROOM,
  NO_SUCH_PLACE,
  NOT_SAID,
  NOTHING_ABOVE,
  NOTHING_SELECTED,
  NOTHING_TO_DELETE,
  RUNS_FULL,
  asKind,
  deleted,
  marked,
  newParagraph,
  typed,
} from './noteDocSteps'
import type { Caret, Place, Range, Stepped } from './noteDocSteps'
import { endOf, heldAfter, typedOneByOne } from './noteDocStepsTestkit'
import { FACE, blocksOfNote } from './noteDocStepsTexts'

const at = (block: number, offset: number, item = 0): Place => ({ block, item, offset })
const over = (from: Place, to: Place): Range => ({ from, to })

/** A step that was done, held to what every step is held to: the Markdown after it, and the caret. */
function after(stepped: Stepped): { markdown: string; caret: Caret; blocks: ExplanationBlock[] } {
  heldAfter(stepped)
  return { markdown: marksOfBlocks(stepped.blocks), caret: stepped.caret, blocks: stepped.blocks }
}

const whyNot = (stepped: Stepped): string | undefined => (stepped.ok ? undefined : stepped.why)

describe('words typed into a note as it looks', () => {
  it('stand at the caret, and the caret after them', () => {
    expect(after(typed(blocksOfNote('Buy mlk'), at(0, 5), 'i'))).toMatchObject({ markdown: 'Buy milk', caret: at(0, 6) })
  })

  it('wear the marks of the words they are typed after', () => {
    expect(after(typed(blocksOfNote('**bold** plain'), at(0, 4), 'er'))).toMatchObject({ markdown: '**bolder** plain', caret: at(0, 6) })
  })

  it('wear the marks of the first words at the start of a line', () => {
    expect(after(typed(blocksOfNote('**bold** plain'), at(0, 0), 'X')).markdown).toBe('**Xbold** plain')
  })

  it('join the marked word they are typed against: a star says nothing against a letter', () => {
    expect(after(typed(blocksOfNote('This is *early* done'), at(0, 8), 'n'))).toMatchObject({ markdown: 'This is *nearly* done', caret: at(0, 9) })
    expect(after(typed(blocksOfNote('*early* done'), at(0, 0), 'n')).markdown).toBe('*nearly* done')
    expect(after(typed(blocksOfNote('so *early*'), at(0, 8), 'x')).markdown).toBe('so *earlyx*')
  })

  it('wear no mark where neither side can be said with them: a letter between two marked words', () => {
    expect(after(typed(blocksOfNote('*one* **two**'), at(0, 3), 's')).markdown).toBe('*ones* **two**')
    expect(after(typed(blocksOfNote('`a`*b*'), at(0, 1), 'x')).markdown).toBe('`ax`*b*')
  })

  it('take the place of a range', () => {
    expect(after(typed(blocksOfNote('Buy milk today'), over(at(0, 4), at(0, 8)), 'bread'))).toMatchObject({ markdown: 'Buy bread today', caret: at(0, 9) })
  })

  it('keep a space at the end of a line in the caret until its word comes', () => {
    const spaced = after(typed(blocksOfNote('hello'), at(0, 5), ' '))
    expect(spaced).toMatchObject({ markdown: 'hello', caret: { ...at(0, 5), space: true } })
    expect(after(typed(spaced.blocks, spaced.caret, 'w'))).toMatchObject({ markdown: 'hello w', caret: at(0, 7) })
  })

  it('read a tab as the space that the reader reads it as', () => {
    expect(after(typed(blocksOfNote('namevalue'), at(0, 4), '\t'))).toMatchObject({ markdown: 'name value', caret: at(0, 5) })
  })

  it('are read for the marks a person types by hand: the caret stays after the word', () => {
    const closed = after(typed(blocksOfNote('a *b'), at(0, 4), '*'))
    expect(closed).toMatchObject({ markdown: 'a *b*', caret: at(0, 3) })
    expect(closed.blocks).toEqual([{ block: 'text', runs: [{ text: 'a ' }, { text: 'b', em: true }] }])
  })

  it('begin a list where a dash and a space are typed before the words', () => {
    const list = after(typed(blocksOfNote('eggs'), at(0, 0), '- '))
    expect(list).toMatchObject({ markdown: '- eggs', caret: at(0, 0) })
    expect(list.blocks[0].block).toBe('list')
  })

  it('lay the open line of the caret: a new paragraph after the line', () => {
    expect(after(typed(blocksOfNote('one'), { ...at(0, 3), opens: 'text' }, 'two'))).toMatchObject({ markdown: 'one\n\ntwo', caret: at(1, 3) })
  })

  it('begin a note that has no words', () => {
    expect(after(typed([], { ...at(-1, 0), opens: 'text' }, 'a'))).toMatchObject({ markdown: 'a', caret: at(0, 1) })
  })

  it('leave a line open where only a space was typed into it', () => {
    expect(after(typed(blocksOfNote('one'), { ...at(0, 3), opens: 'bullet' }, ' '))).toMatchObject({ markdown: 'one', caret: { ...at(0, 3), opens: 'bullet' } })
  })

  it('part a list where they are typed into a paragraph opened inside it', () => {
    expect(after(typed(blocksOfNote('- a\n- b'), { ...at(0, 1), opens: 'text' }, 'x'))).toMatchObject({ markdown: '- a\n\nx\n\n- b', caret: at(1, 1) })
  })

  it('are refused where they are marks that Markdown cannot say as words: two stars inside strong words', () => {
    expect(whyNot(typed(blocksOfNote('This is **important** today'), at(0, 14), '**'))).toBe(NOT_SAID)
  })

  it('part the marks around a line break typed into an item: the words after it are a paragraph', () => {
    expect(after(typed(blocksOfNote('- **two words**'), at(0, 3), '\n')).markdown).toBe('- **two**\n\n**words**')
  })

  it('are refused at a place between the two units of one character, and where there is no line', () => {
    const smile = blocksOfNote(`ok ${FACE}`)
    expect(whyNot(typed(smile, at(0, 4), 'x'))).toBe(NO_SUCH_PLACE)
    expect(whyNot(typed(smile, at(1, 0), 'x'))).toBe(NO_SUCH_PLACE)
    expect(whyNot(typed(smile, at(0, 6), 'x'))).toBe(NO_SUCH_PLACE)
  })

  it('pass a character of two units whole: the caret stands after it', () => {
    expect(after(typed(blocksOfNote('ab'), at(0, 1), FACE))).toMatchObject({ markdown: `a${FACE}b`, caret: at(0, 3) })
  })
})

describe('Backspace and Delete in a note as it looks', () => {
  it('take the character before the caret, or the one after it', () => {
    expect(after(deleted(blocksOfNote('Buy milk'), at(0, 8), 'back'))).toMatchObject({ markdown: 'Buy mil', caret: at(0, 7) })
    expect(after(deleted(blocksOfNote('Buy milk'), at(0, 0), 'forward'))).toMatchObject({ markdown: 'uy milk', caret: at(0, 0) })
  })

  it('take a character of two units whole', () => {
    expect(after(deleted(blocksOfNote(`ok${FACE}!`), at(0, 4), 'back'))).toMatchObject({ markdown: 'ok!', caret: at(0, 2) })
    expect(after(deleted(blocksOfNote(`ok${FACE}!`), at(0, 2), 'forward'))).toMatchObject({ markdown: 'ok!', caret: at(0, 2) })
  })

  it('join a line to the one before it at its start: the joined line is of the first kind', () => {
    expect(after(deleted(blocksOfNote('one\n\ntwo'), at(1, 0), 'back'))).toMatchObject({ markdown: 'onetwo', caret: at(0, 3) })
    expect(after(deleted(blocksOfNote('# Head\n\nwords'), at(1, 0), 'back'))).toMatchObject({ markdown: '# Headwords', caret: at(0, 4) })
  })

  it('are refused where the joined words could not be said: emphasis that would end against strong words', () => {
    expect(whyNot(deleted(blocksOfNote('*one*\n\n**t**wo'), at(1, 0), 'back'))).toBe(NOT_SAID)
  })

  it('join the next line to this one at its end', () => {
    expect(after(deleted(blocksOfNote('- a\n- b'), at(0, 1), 'forward'))).toMatchObject({ markdown: '- ab', caret: at(0, 1) })
  })

  it('take a range over several lines: what is left is one line', () => {
    expect(after(deleted(blocksOfNote('one\n\n- two\n- three\n\nfour'), over(at(2, 2), at(0, 1)), 'back'))).toMatchObject({ markdown: 'our', caret: at(0, 1) })
  })

  it('leave a line open where its last letter went', () => {
    expect(after(deleted(blocksOfNote('one\n\nx'), at(1, 1), 'back'))).toMatchObject({ markdown: 'one', caret: { ...at(0, 3), opens: 'text' } })
    expect(after(deleted(blocksOfNote('x'), at(0, 1), 'back'))).toMatchObject({ markdown: '', caret: { ...at(-1, 0), opens: 'text' } })
  })

  it('close an open line: the caret stands at the end of the line before, or the start of the line after', () => {
    const two = blocksOfNote('one\n\ntwo')
    expect(after(deleted(two, { ...at(0, 3), opens: 'text' }, 'back')).caret).toEqual(at(0, 3))
    expect(after(deleted(two, { ...at(0, 3), opens: 'text' }, 'forward')).caret).toEqual(at(1, 0))
  })

  it('take the space that waits', () => {
    expect(after(deleted(blocksOfNote('one'), { ...at(0, 3), space: true }, 'back'))).toMatchObject({ markdown: 'one', caret: at(0, 3) })
  })

  it('are refused where nothing stands on that side', () => {
    expect(whyNot(deleted(blocksOfNote('one'), at(0, 0), 'back'))).toBe(NOTHING_TO_DELETE)
    expect(whyNot(deleted(blocksOfNote('one'), at(0, 3), 'forward'))).toBe(NOTHING_TO_DELETE)
    expect(whyNot(deleted([], { ...at(-1, 0), opens: 'text' }, 'back'))).toBe(NOTHING_TO_DELETE)
  })

  it('take no picture out from the line beside it, and none where words are typed there', () => {
    const withPicture: ExplanationBlock[] = [{ block: 'text', runs: [{ text: 'a' }] }, { block: 'picture', alt: 'a chart' }, { block: 'text', runs: [{ text: 'b' }] }]
    expect(after(deleted(withPicture, at(2, 0), 'back')).blocks).toEqual(withPicture)
    expect(after(deleted(withPicture, at(0, 1), 'forward')).blocks).toEqual(withPicture)
    expect(whyNot(typed(withPicture, at(1, 2), 'x'))).toBe(NO_SUCH_PLACE)
    expect(after(typed(withPicture, at(2, 1), 'c')).blocks[1]).toEqual({ block: 'picture', alt: 'a chart' })
  })
})

describe('Enter in a note as it looks', () => {
  it('makes a line of the words after the caret', () => {
    expect(after(newParagraph(blocksOfNote('onetwo'), at(0, 3)))).toMatchObject({ markdown: 'one\n\ntwo', caret: at(1, 0) })
    expect(after(newParagraph(blocksOfNote('- onetwo'), at(0, 3)))).toMatchObject({ markdown: '- one\n- two', caret: at(0, 0, 1) })
  })

  it('follows a heading with a paragraph', () => {
    expect(after(newParagraph(blocksOfNote('# Headwords'), at(0, 4)))).toMatchObject({ markdown: '# Head\n\nwords', caret: at(1, 0) })
    expect(after(newParagraph(blocksOfNote('# Head'), at(0, 4))).caret).toEqual({ ...at(0, 4), opens: 'text' })
  })

  it('opens a line of the same kind at the end of a line, and writes nothing yet', () => {
    expect(after(newParagraph(blocksOfNote('one'), at(0, 3)))).toMatchObject({ markdown: 'one', caret: { ...at(0, 3), opens: 'text' } })
    expect(after(newParagraph(blocksOfNote('1. one'), at(0, 3)))).toMatchObject({ markdown: '1. one', caret: { ...at(0, 3), opens: 'number' } })
  })

  it('leaves a list from an open item: the item becomes a paragraph', () => {
    expect(after(newParagraph(blocksOfNote('- one'), { ...at(0, 3), opens: 'bullet' })).caret).toEqual({ ...at(0, 3), opens: 'text' })
  })

  it('is refused where it would leave a line with no words', () => {
    expect(whyNot(newParagraph(blocksOfNote('one'), { ...at(0, 3), opens: 'text' }))).toBe(EMPTY_ALREADY)
    expect(whyNot(newParagraph(blocksOfNote('one'), at(0, 0)))).toBe(NOTHING_ABOVE)
  })
})

describe('a mark over a range of a note as it looks', () => {
  it('is put on and taken off', () => {
    const strong = after(marked(blocksOfNote('Buy milk today'), over(at(0, 4), at(0, 8)), 'strong', true))
    expect(strong).toMatchObject({ markdown: 'Buy **milk** today', caret: at(0, 8) })
    expect(after(marked(strong.blocks, over(at(0, 4), at(0, 8)), 'strong', false)).markdown).toBe('Buy milk today')
  })

  it('is the same from either end of the range', () => {
    expect(after(marked(blocksOfNote('Buy milk today'), over(at(0, 8), at(0, 4)), 'strong', true)).markdown).toBe('Buy **milk** today')
  })

  it('crosses the marks that stand in the range', () => {
    expect(after(marked(blocksOfNote('a **b** c'), over(at(0, 0), at(0, 5)), 'em', true)).markdown).toBe('*a **b** c*')
  })

  it('crosses lines and lists', () => {
    const marks = after(marked(blocksOfNote('one\n\n- two\n- three'), over(at(0, 1), at(1, 2, 1)), 'strong', true))
    expect(marks).toMatchObject({ markdown: 'o**ne**\n\n- **two**\n- **th**ree', caret: at(1, 2, 1) })
  })

  it('is taken off a part of the marked words', () => {
    expect(after(marked(blocksOfNote('**bold words**'), over(at(0, 0), at(0, 5)), 'strong', false)).markdown).toBe('bold **words**')
  })

  it('marks code', () => {
    expect(after(marked(blocksOfNote('Run npm test first'), over(at(0, 4), at(0, 12)), 'code', true)).markdown).toBe('Run `npm test` first')
  })

  it('is refused where Markdown cannot say it: emphasis inside a word', () => {
    expect(whyNot(marked(blocksOfNote('abcdef'), over(at(0, 2), at(0, 4)), 'em', true))).toBe(NOT_SAID)
  })

  it('is refused over no words', () => {
    expect(whyNot(marked(blocksOfNote('abc'), over(at(0, 2), at(0, 2)), 'strong', true))).toBe(NOTHING_SELECTED)
  })
})

describe('code and a link that a person closes by hand in a note as it looks', () => {
  const GUIDE = 'https://notes.example/guide'
  /** Letters typed one by one at the end of a note, or from a place of it. */
  const typedAfter = (markdown: string, letters: string, from?: Place) => {
    const blocks = blocksOfNote(markdown)
    const done = typedOneByOne(blocks, from ?? endOf(blocks), letters)
    return { ...done, markdown: marksOfBlocks(done.blocks) }
  }
  const goesOn = (done: { blocks: ExplanationBlock[]; caret: Caret }, letters: string) => {
    const more = typedOneByOne(done.blocks, done.caret, letters)
    return { markdown: marksOfBlocks(more.blocks), blocks: more.blocks }
  }

  it('makes code at the second backtick, and the next letter and the next blank with its letter are plain: at the end of a line', () => {
    const closed = typedAfter('run `npm', '`')
    expect(closed).toMatchObject({ markdown: 'run `npm`', caret: { ...at(0, 7), bare: true } })
    expect(closed.blocks).toEqual([{ block: 'text', runs: [{ text: 'run ' }, { text: 'npm', code: true }] }])
    expect(goesOn(closed, 's').markdown).toBe('run `npm`s')
    expect(goesOn(closed, ' t').blocks).toEqual([{ block: 'text', runs: [{ text: 'run ' }, { text: 'npm', code: true }, { text: ' t' }] }])
  })

  it('makes code at the second backtick before a word, and what is typed next stands outside it', () => {
    const closed = typedAfter('run `npm today', '`', at(0, 8))
    expect(closed).toMatchObject({ markdown: 'run `npm` today', caret: { ...at(0, 7), bare: true } })
    expect(goesOn(closed, 's').markdown).toBe('run `npm`s today')
    expect(goesOn(closed, ' t').markdown).toBe('run `npm` ttoday')
  })

  it('makes a link at the closing bracket of words and an address typed letter by letter, and the next letter stands outside it', () => {
    const open = typedAfter('see', ` [the guide](${GUIDE}`)
    expect(open.blocks).toEqual([{ block: 'text', runs: [{ text: `see [the guide](${GUIDE}` }] }])
    const closed = goesOn(open, ')')
    expect(closed.blocks).toEqual([{ block: 'text', runs: [{ text: 'see ' }, { text: 'the guide', link: GUIDE }] }])
    const typedOn = typedAfter('see', ` [the guide](${GUIDE})s`)
    expect(typedOn.markdown).toBe(`see [the guide](${GUIDE})s`)
    expect(typedAfter('see', ` [the guide](${GUIDE}) and`).blocks).toEqual([{ block: 'text', runs: [{ text: 'see ' }, { text: 'the guide', link: GUIDE }, { text: ' and' }] }])
  })

  it('lets no link grow at its end: a letter typed right after a link of the Markdown stands outside it, in its other marks', () => {
    expect(typedAfter(`[guide](${GUIDE})`, 's').markdown).toBe(`[guide](${GUIDE})s`)
    expect(typedAfter(`[guide](${GUIDE}) of today`, 's', at(0, 5)).markdown).toBe(`[guide](${GUIDE})s of today`)
    expect(typedAfter(`[guide](${GUIDE})`, ' now').markdown).toBe(`[guide](${GUIDE}) now`)
    expect(typedAfter(`**[guide](${GUIDE})**`, 's').blocks).toEqual([{ block: 'text', runs: [{ text: 'guide', strong: true, link: GUIDE }, { text: 's', strong: true }] }])
  })

  it('joins a letter typed inside a link to the link', () => {
    expect(typedAfter(`[guide](${GUIDE})`, 's', at(0, 2)).markdown).toBe(`[guside](${GUIDE})`)
    expect(typedAfter(`[guide](${GUIDE})`, 'A ', at(0, 0)).markdown).toBe(`[A guide](${GUIDE})`)
  })

  it('types a letter right after a closing star as before: it joins the emphasised and the strong words', () => {
    expect(typedAfter('a *b', '*c d').markdown).toBe('a *bc d*')
    expect(typedAfter('a **b*', '*c').markdown).toBe('a **bc**')
  })

  it('goes on with code that a mark over a range put on: a letter typed at its end is code', () => {
    const coded = after(marked(blocksOfNote('run npm'), over(at(0, 4), at(0, 7)), 'code', true))
    expect(goesOn(coded, 's').markdown).toBe('run `npms`')
  })

  it('types every key right after code and a link closed by hand: none is refused', () => {
    const keys = ['a', ' ', '*', '**', '`', '_', '[', ']', '(', ')', '!', '#', '>', '-', '\\', FACE]
    for (const begun of ['run `npm`', `see [the guide](${GUIDE})`, `*see [the guide](${GUIDE})*`, '**run `npm`**']) {
      const closed = typedAfter(begun.slice(0, -1), begun.slice(-1))
      for (const key of keys) expect(typed(closed.blocks, closed.caret, key).ok, `${JSON.stringify(key)} after ${begun}`).toBe(true)
    }
  })

  it('keeps as letters a mark that the reader does not take: one backtick, and words of a link that hold a square bracket', () => {
    expect(typedAfter('run', ' `npm').blocks).toEqual([{ block: 'text', runs: [{ text: 'run `npm' }] }])
    const odd = typedAfter('see', ` [the [old] guide](${GUIDE})`)
    expect(odd.blocks.flatMap((block) => (block.block === 'text' ? block.runs : [])).every((run) => run.link === undefined || run.text === 'old')).toBe(true)
    expect(odd.caret.bare).toBeUndefined()
  })
})

describe('the kind of a line of a note as it looks', () => {
  it('goes from a paragraph to a heading, to an item with a dot, to one with a number, and back', () => {
    const kinds = (['heading', 'bullet', 'number', 'text'] as const).reduce<string[]>((written, kind) => {
      const last = written[written.length - 1]
      return [...written, after(asKind(blocksOfNote(last), at(0, 2), kind)).markdown]
    }, ['Plan'])
    expect(kinds).toEqual(['Plan', '# Plan', '- Plan', '1. Plan', 'Plan'])
  })

  it('parts a list where an item inside it becomes a paragraph', () => {
    expect(after(asKind(blocksOfNote('- a\n- b\n- c'), at(0, 0, 1), 'text'))).toMatchObject({ markdown: '- a\n\nb\n\n- c', caret: at(1, 0) })
  })

  it('joins the list beside it where a paragraph becomes an item', () => {
    expect(after(asKind(blocksOfNote('- a\n\nb'), at(1, 1), 'bullet'))).toMatchObject({ markdown: '- a\n- b', caret: at(0, 1, 1) })
  })

  it('is refused where strong words would cross two blocks: a heading has one line', () => {
    expect(whyNot(asKind(blocksOfNote('**two\nlines**'), at(0, 2), 'heading'))).toBe(NOT_SAID)
  })

  it('is the kind of the open line of the caret', () => {
    const opened = after(asKind(blocksOfNote('one'), { ...at(0, 3), opens: 'text' }, 'heading'))
    expect(opened.caret).toEqual({ ...at(0, 3), opens: 'heading' })
    expect(after(typed(opened.blocks, opened.caret, 'H')).markdown).toBe('one\n\n# H')
  })

  it('keeps the space that waits', () => {
    expect(after(asKind(blocksOfNote('one'), { ...at(0, 3), space: true }, 'bullet')).caret).toEqual({ ...at(0, 3), space: true })
  })
})

describe('the bounds of a sticky note', () => {
  const paragraphs = (count: number): string => Array.from({ length: count }, () => 'two words').join('\n\n')
  const items = (count: number): string => Array.from({ length: count }, () => '- two words').join('\n')

  it('refuse the step that would make one block more than a note holds, and the last that fits is done', () => {
    expect(after(newParagraph(blocksOfNote(paragraphs(199)), at(0, 3))).blocks).toHaveLength(200)
    expect(whyNot(newParagraph(blocksOfNote(paragraphs(200)), at(0, 3)))).toBe(BLOCKS_FULL)
    expect(whyNot(typed(blocksOfNote(paragraphs(200)), { ...at(199, 9), opens: 'text' }, 'x'))).toBe(BLOCKS_FULL)
  })

  it('refuse the step that would make one item more than a list holds', () => {
    expect(after(newParagraph(blocksOfNote(items(99)), at(0, 3))).blocks).toHaveLength(1)
    expect(whyNot(newParagraph(blocksOfNote(items(100)), at(0, 3)))).toBe(ITEMS_FULL)
  })

  it('refuse the letter and the mark that would pass the characters of a label', () => {
    const full = blocksOfNote('a'.repeat(10_000))
    expect(whyNot(typed(full, at(0, 5), 'b'))).toBe(NO_ROOM)
    expect(whyNot(typed(blocksOfNote('a'), at(0, 1), 'b'.repeat(10_001)))).toBe(NO_ROOM)
    const nearly = blocksOfNote(`aaa ${'a'.repeat(9_994)}`)
    expect(whyNot(marked(nearly, over(at(0, 0), at(0, 3)), 'strong', true))).toBe(NO_ROOM)
    expect(after(marked(nearly, over(at(0, 0), at(0, 3)), 'em', true)).markdown).toHaveLength(10_000)
  })

  it('refuse the mark that would make one run more than a line holds', () => {
    const line = blocksOfNote('**a**bb'.repeat(40))
    expect(line[0]).toMatchObject({ block: 'text' })
    expect(whyNot(marked(line, over(at(0, 1), at(0, 2)), 'code', true))).toBe(RUNS_FULL)
  })
})
