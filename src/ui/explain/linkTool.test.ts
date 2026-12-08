import { describe, expect, it } from 'vitest'
import { blocksOfMarks } from '../../model/explanationMarks'
import { addressAhead, linkWaits, wrapped } from './tools'
import { ADDRESS_TO_TYPE, TOOLS } from './words'

/**
 * The button "Link" over the field leaves the keyboard where the next thing is typed: round words of the
 * person's own, on the address; with nothing selected, on the words, and Tab goes on to the address.
 */

const LINK = TOOLS.find((one) => one.id === 'link')!
const chosen = ({ value, start, end }: { value: string; start: number; end: number }): string => value.slice(start, end)
const WAITING = 'See [the handbook](https://) today'

describe('the button "Link" over the field', () => {
  it('round selected words selects the address to type: the next key begins it', () => {
    const out = wrapped('See the handbook today', 4, 16, LINK)
    expect(out.value).toBe(WAITING)
    expect(chosen(out)).toBe(ADDRESS_TO_TYPE)
  })

  it('round a word selected with the space beside it selects the address all the same', () => {
    const out = wrapped('See the handbook today', 3, 17, LINK)
    expect(out.value).toBe(WAITING)
    expect(chosen(out)).toBe(ADDRESS_TO_TYPE)
  })

  it('with nothing selected lays words to type over and selects them: the words come first', () => {
    const out = wrapped('See ', 4, 4, LINK)
    expect(out.value).toBe('See [words of the link](https://)')
    expect(chosen(out)).toBe(LINK.sample)
  })

  it('makes a link once the address is typed over the one it began with', () => {
    const out = wrapped('the handbook', 0, 12, LINK)
    const typed = `${out.value.slice(0, out.start)}https://example.com/handbook${out.value.slice(out.end)}`
    expect(blocksOfMarks(typed).blocks).toEqual([{ block: 'text', runs: [{ text: 'the handbook', link: 'https://example.com/handbook' }] }])
  })
})

describe('Tab in the field', () => {
  it.each([
    ['the caret right after the bracket', 5, 5],
    ['the words selected', 5, 17],
    ['the caret at the end of the words', 17, 17],
    ['a few of the words selected', 9, 12],
  ])('goes from the words of a link that waits for its address to that address, selected: %s', (_, start, end) => {
    const address = addressAhead(WAITING, start, end)
    expect(address && chosen({ value: WAITING, ...address })).toBe(ADDRESS_TO_TYPE)
  })

  it.each([
    ['before the link', WAITING, 0, 0],
    ['the caret before the bracket that opens it', WAITING, 4, 4],
    ['the address itself selected', WAITING, 19, 27],
    ['after the link', WAITING, 30, 30],
    ['a link whose address is typed', 'See [the handbook](https://example.com/h) today', 9, 9],
    ['brackets that are no link, before one that waits', '[a] b [c](https://)', 4, 4],
    ['a field that begins with the bracket, the caret before it', '[c](https://)', 0, 0],
  ])('leaves the field anywhere else: %s', (_, value, start, end) => {
    expect(addressAhead(value, start, end)).toBeNull()
  })

  it('is said under the field for as long as a link waits for its address', () => {
    expect(linkWaits(WAITING)).toBe(true)
    expect(linkWaits('See [the handbook](https://example.com/h) today')).toBe(false)
    expect(linkWaits('')).toBe(false)
  })
})
