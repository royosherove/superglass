// @vitest-environment jsdom
import { act } from 'react'
import { createRoot } from 'react-dom/client'
import type { Root } from 'react-dom/client'
import { afterEach, beforeEach, describe, expect, it } from 'vitest'
import { Words } from './Card'

/*
 * A key cap and the full stop or comma right after it, in a sentence of a lesson as the card draws it: a cap is a
 * box of its own, and a line may end on either side of a box, so in the narrow card a sentence that ends on a key
 * left its full stop alone on a line. The two are one element, which the sheet does not break
 * (./capWithMark.css.test.ts).
 */

;(globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }).IS_REACT_ACT_ENVIRONMENT = true

const TOGETHER = 'tutorial-cap-with-mark'
let host: HTMLDivElement
let root: Root
/** The sentence as the card draws it. */
function drawn(text: string): HTMLDivElement {
  act(() => root.render(<Words text={text} />))
  return host
}
/** What stands in one element with each key cap of the sentence, after the cap: '' for a cap that stands by itself. */
const withEachCap = (sentence: HTMLElement): string[] =>
  [...sentence.querySelectorAll(':scope > kbd, :scope > span > kbd')].map((cap) => (cap.parentElement?.className === TOGETHER ? (cap.parentElement.textContent ?? '').slice((cap.textContent ?? '').length) : ''))

beforeEach(() => {
  host = document.createElement('div')
  document.body.append(host)
  root = createRoot(host)
})

afterEach(() => {
  act(() => root.unmount())
  host.remove()
})

describe('a key cap and the mark after it, in a sentence of a lesson', () => {
  it('are one element where a full stop, a comma or a closing bracket follows the cap', () => {
    const sentence = drawn('Type a name and press {key:Enter}. Press {key:Escape}, or go on (with {key:Tab}).')

    expect(withEachCap(sentence)).toEqual(['.', ',', ').'])
  })

  it('are not where a word follows the cap: a line may end after it', () => {
    expect(withEachCap(drawn('Press {key:Enter} to go on.'))).toEqual([''])
  })

  it('read as the sentence does: no mark is said twice, none is lost', () => {
    const plain = drawn('Press {key:Enter} to go on').textContent ?? ''

    expect(drawn('Press {key:Enter}. Then go on').textContent).toBe(plain.replace(' to go on', '. Then go on'))
  })
})
