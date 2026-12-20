// @vitest-environment jsdom
import { describe, expect, it, vi } from 'vitest'
import { tellWhenGraphicsGo } from './graphicsTold'

/** A box with a canvas inside it, and the word of the browser to that canvas, which goes no way up from it. */
function boxWithACanvas() {
  const box = document.createElement('div')
  const canvas = box.appendChild(document.createElement('div')).appendChild(document.createElement('canvas'))
  return { box, says: (word: string) => canvas.dispatchEvent(new Event(word, { bubbles: false })) }
}

describe('the graphics of a canvas inside an element', () => {
  it('are told gone when the browser says to the canvas that its context is lost, once, and not before', () => {
    const { box, says } = boxWithACanvas()
    const gone = vi.fn()
    tellWhenGraphicsGo(box, gone)
    says('webglcontextrestored')
    expect(gone).not.toHaveBeenCalled()
    says('webglcontextlost')
    says('webglcontextlost')
    expect(gone).toHaveBeenCalledTimes(1)
  })

  it('are told no more once the listening was stopped', () => {
    const { box, says } = boxWithACanvas()
    const gone = vi.fn()
    tellWhenGraphicsGo(box, gone)()
    says('webglcontextlost')
    expect(gone).not.toHaveBeenCalled()
  })
})
