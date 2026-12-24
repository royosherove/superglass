// @vitest-environment jsdom
import { act } from 'react'
import { describe, expect, it } from 'vitest'
import { CODE_AS_MARKDOWN } from '../noteDocWords'
import { NOT_SAID } from './noteDocSteps'
import { COMMAND_IN_A_SENTENCE, COMMAND_ON_A_FENCE, lettersOf, LOG, TICKS } from './noteFencedTexts'
import { carried, key, letter, markdown, said, select, selection, shows, surface, tags } from './noteLooksDomKit'

/*
 * A text with code between two fences that a paste or a drop brings into the look of a sticky note, in a DOM
 * without layout and without editing. The real clipboard and real keys are held in the running app
 * (e2e/note-fence.spec.ts). The words are a made-up truing log of a bicycle workshop.
 */

const fenced = (text: string): string => `${TICKS}\n${text}\n${TICKS}`
const pres = () => [...surface().querySelectorAll('pre')]
const plain = (text: string) => ({ 'text/plain': text })
const WITH_A_WORD = `\nWheel 14\n${TICKS}truing\n${LOG}\n${TICKS}`

describe.each(['paste', 'drop'] as const)('a text with a block between two fences that a %s brings into the look of a note', (door) => {
  it('comes in with its code as a block: one text node with the lines to the letter, between the fences of the writer in the Markdown, and the next letter is a line under the block', () => {
    shows('Rear wheel')
    select(0, 10)
    expect(carried(door, plain(WITH_A_WORD))).toBe(true)
    expect(markdown()).toBe(`Rear wheel\n\nWheel 14\n\n${fenced(LOG)}`)
    expect(pres()).toHaveLength(1)
    expect(pres()[0].textContent).toBe(LOG)
    expect(pres()[0].childNodes).toHaveLength(1)
    expect(surface().getAttribute('role')).toBe('textbox')
    expect(said()).toEqual([])
    expect(letter('x')).toBe(true)
    expect(markdown()).toBe(`Rear wheel\n\nWheel 14\n\n${fenced(LOG)}\n\nx`)
  })

  it('is taken back by one step: the Markdown is the bytes of before', () => {
    shows('Rear wheel\n\n- hub\n- rim')
    select(1, 3)
    carried(door, plain(WITH_A_WORD))
    expect(pres()).toHaveLength(1)
    key({ key: 'z', ctrlKey: true })
    expect(markdown()).toBe('Rear wheel\n\n- hub\n- rim')
    expect(pres()).toHaveLength(0)
  })

  it('has the next letter typed as a line under a block whose text ends in two lines with no letter', () => {
    shows('Rear wheel')
    select(0, 10)
    carried(door, plain(`\n${TICKS}\ntrue\n\n\n${TICKS}`))
    expect(pres()[0].textContent).toBe('true\n\n')
    expect(letter('x')).toBe(true)
    expect(markdown()).toBe(`Rear wheel\n\n${TICKS}\ntrue\n\n\n${TICKS}\n\nx`)
  })

  it('changes nothing with the caret among the lines of a block, and says the sentence that stands', () => {
    const note = `Rear wheel\n\n${fenced('true\n  dish')}`
    shows(note)
    act(() => selection().collapse(pres()[0].firstChild, 3))
    expect(carried(door, plain(WITH_A_WORD))).toBe(true)
    expect(markdown()).toBe(note)
    expect(pres()).toHaveLength(1)
    expect(said()).toEqual([CODE_AS_MARKDOWN])
  })

  it('comes in as words with every letter of it where a command between the signs opens a sentence: no block is drawn and nothing is said', () => {
    shows('Rear wheel')
    select(0, 10)
    expect(carried(door, plain(COMMAND_IN_A_SENTENCE))).toBe(true)
    expect(markdown()).toBe(`Rear wheel${COMMAND_IN_A_SENTENCE.split('\n').join('\n\n')}`)
    expect(lettersOf(markdown())).toBe(lettersOf('Rear wheel') + lettersOf(COMMAND_IN_A_SENTENCE))
    expect(pres()).toHaveLength(0)
    expect(said()).toEqual([])
  })

  it('lays nothing of a text with a command on the line of its fence, and says the sentence that stands', () => {
    shows('Rear wheel')
    select(0, 10)
    expect(carried(door, plain(COMMAND_ON_A_FENCE))).toBe(true)
    expect(markdown()).toBe('Rear wheel')
    expect(pres()).toHaveLength(0)
    expect(said()).toEqual([NOT_SAID])
  })

  it('draws an element of a page and a script between two fences as the letters of one text node: the look holds no element of them', () => {
    const page = '<img src="https://pictures.example/a.png" onerror="alert(1)">\n<script>alert(2)</script>'
    shows('Rear wheel')
    const drawn = tags()
    select(0, 10)
    carried(door, plain(`\n${fenced(page)}`))
    expect(pres()[0].textContent).toBe(page)
    expect(pres()[0].childNodes).toHaveLength(1)
    expect(pres()[0].firstChild?.nodeType).toBe(Node.TEXT_NODE)
    expect(tags().filter((tag) => !drawn.includes(tag))).toEqual(['PRE'])
    expect(document.querySelectorAll('img, script, iframe, link')).toHaveLength(0)
  })
})
