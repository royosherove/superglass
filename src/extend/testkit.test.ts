import { afterEach, beforeEach, describe, expect, it } from 'vitest'
import { list } from './client'
import { registerKind } from './kinds'
import { forgetTaking, registerTaker } from './taking'
import { holdKind, isOneSentence } from './testkit'
import { note, noteRow, noteWork, recordingTaker, registerNoteKind } from './testKind'

/** The test kit, on a kind made for the test: it passes what holds and says what does not. */

let takeBack = () => {}
beforeEach(() => {
  takeBack = registerNoteKind()
})
afterEach(() => {
  forgetTaking()
  takeBack()
})

const examples = [
  { name: 'Hello', extension: note('x-hello', 'Hello', 'hello there') },
  { name: 'As text', extension: JSON.stringify(note('x-text', 'Text', 'as a text')) },
]
const hostile = [
  { name: 'no id', extension: { ...note('x-a', 'A', 'one'), id: undefined } },
  { name: 'markup', extension: { ...note('x-a', 'A', 'one'), about: '<script>1</script>' } },
  { name: 'an unknown word', extension: { ...note('x-a', 'A', 'one'), content: { words: 'one', suggestions: ['run this'] } } },
  { name: 'two megabytes', extension: JSON.stringify({ ...note('x-a', 'A', 'x'.repeat(2_000_000)) }) },
]

describe('holdKind', () => {
  it('holds a kind whose examples are taken in, changed, put back, switched and taken out with nothing left behind', async () => {
    for (const inPlace of [false, true]) {
      forgetTaking()
      const { take, log, standing } = recordingTaker({ inPlace })
      registerTaker('note', take)
      let builtInHeld = 0
      await holdKind('note', { builtIn: () => void (builtInHeld += 1), examples, hostile, lists: () => [...standing.entries()] })
      expect(builtInHeld).toBe(1)
      expect(standing.size).toBe(0)
      expect(list()).toEqual([])
      expect(log.filter((line) => line.startsWith('change')).length).toBe(inPlace ? 4 : 0)
      expect(log.filter((line) => line.startsWith('take')).length).toBe(inPlace ? 4 : 8)
    }
  })

  it('fails for a kind that names built-in members and gives nothing to hold them with', async () => {
    registerTaker('note', recordingTaker().take)
    await expect(holdKind('note', { examples, hostile })).rejects.toThrow(
      'holdKind("note"): the kind names 1 built-in members and no "builtIn" function was given to hold them to their contract.',
    )
    await expect(holdKind('note', { builtIn: () => { throw new Error('First note has no card.') }, examples, hostile })).rejects.toThrow('First note has no card.')
  })

  it('fails with a sentence for each thing that does not hold', async () => {
    const builtIn = () => {}
    await expect(holdKind('widget', { builtIn, examples, hostile })).rejects.toThrow('the kind is not registered.')
    await expect(holdKind('note', { builtIn, examples, hostile })).rejects.toThrow('no taker is registered for the kind')
    const { take, standing } = recordingTaker()
    registerTaker('note', take)
    await expect(holdKind('note', { builtIn, examples: [], hostile })).rejects.toThrow('no example was given')
    await expect(holdKind('note', { builtIn, examples: [{ name: 'Bad', extension: note('x-bad', 'Bad', '') }], hostile })).rejects.toThrow(
      'the example "Bad" did not pass the door: "content.words" must be a text of 1 to 40 characters.',
    )
    await expect(holdKind('note', { builtIn, examples, hostile: [{ name: 'Fine after all', extension: note('x-fine', 'Fine', 'fine') }] })).rejects.toThrow(
      'the hostile file "Fine after all" passed the door.',
    )
    // A taker that leaves something behind when it gives back.
    forgetTaking()
    const left: string[] = []
    registerTaker('note', (extension) => {
      left.push(extension.id)
      return { giveBack: () => {} }
    })
    await expect(holdKind('note', { builtIn, examples, hostile, lists: () => [...left] })).rejects.toThrow('left something in the kind\'s lists after it was switched off.')
    // A taker that throws.
    forgetTaking()
    registerTaker('note', () => {
      throw new Error('no room')
    })
    await expect(holdKind('note', { builtIn, examples, hostile })).rejects.toThrow('was not taken in when it was added (it could not be shown: no room).')
    expect(standing.size).toBe(0)
  })

  it('fails for a kind whose sentence for the card is not one sentence, or whose built-in id is an extension\'s', async () => {
    registerTaker('note', recordingTaker().take)
    takeBack()
    takeBack = registerKind(noteRow, { ...noteWork, says: () => 'Two lines.\nOf words.' })
    await expect(holdKind('note', { builtIn: () => {}, examples, hostile })).rejects.toThrow('has a "says" that is not one sentence')
    takeBack()
    takeBack = registerKind({ ...noteRow, builtIn: () => [{ id: 'x-first', name: 'First' }] }, noteWork)
    await expect(holdKind('note', { builtIn: () => {}, examples, hostile })).rejects.toThrow('has an id that begins with "x-"')
    // A check that makes something else of its own answer: the file the app keeps would be another extension at the next read.
    takeBack()
    takeBack = registerKind(noteRow, { ...noteWork, check: (content, problems) => { const read = noteWork.check(content, problems); return read && { words: `${read.words}!` } } })
    await expect(holdKind('note', { builtIn: () => {}, examples, hostile })).rejects.toThrow('the example "Hello" is not itself when it is read back as it is kept')
    // A row that says what loads its contract's words, and loads none.
    takeBack()
    takeBack = registerKind({ ...noteRow, contractText: async () => ' \n' }, noteWork)
    await expect(holdKind('note', { builtIn: () => {}, examples, hostile })).rejects.toThrow('the row\'s "contractText" answers no text')
    takeBack()
    takeBack = registerKind({ ...noteRow, contractText: async () => 'A note has one field, "words": a text of 1 to 40 characters.' }, noteWork)
    await holdKind('note', { builtIn: () => {}, examples, hostile })
    expect(isOneSentence('It adds a tab beside Bottleneck. It reads your run and changes nothing in your drawing.')).toBe(true)
    expect(isOneSentence('no full stop')).toBe(false)
  })
})
