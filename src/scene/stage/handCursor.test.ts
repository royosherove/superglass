import { describe, expect, it } from 'vitest'
import { askHand } from './handCursor'

/** A canvas as far as its cursor goes. */
const canvasOf = (): HTMLElement => ({ style: { cursor: '' } }) as unknown as HTMLElement

describe('the hand cursor on the canvas, asked for by what a click takes', () => {
  it('shows while one asks for it and goes when that one takes its asking back', () => {
    const canvas = canvasOf()
    const back = askHand(canvas)
    expect(canvas.style.cursor).toBe('pointer')
    back()
    expect(canvas.style.cursor).toBe('')
  })

  it('stays for the one the pointer went on to when the one before lets go late', () => {
    const canvas = canvasOf()
    const nameBack = askHand(canvas)
    const modelBack = askHand(canvas)
    // The name lets go after the model has asked: the hand is the model's still.
    nameBack()
    expect(canvas.style.cursor).toBe('pointer')
    modelBack()
    expect(canvas.style.cursor).toBe('')
  })

  it('takes an asking back once, however often the call is made', () => {
    const canvas = canvasOf()
    const firstBack = askHand(canvas)
    const secondBack = askHand(canvas)
    firstBack()
    firstBack()
    expect(canvas.style.cursor).toBe('pointer')
    secondBack()
    expect(canvas.style.cursor).toBe('')
  })

  it('keeps the askings of one canvas apart from those of another', () => {
    const one = canvasOf()
    const other = canvasOf()
    const back = askHand(one)
    expect(other.style.cursor).toBe('')
    askHand(other)
    back()
    expect(one.style.cursor).toBe('')
    expect(other.style.cursor).toBe('pointer')
  })
})
