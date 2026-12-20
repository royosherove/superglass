// @vitest-environment jsdom
import { describe, expect, it, vi } from 'vitest'
import { graphicsCanBeMade, tellWhenGraphicsGo } from './graphicsTold'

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

describe('whether a browser makes graphics for the stage', () => {
  /** A made-up page whose canvases hand out this for the kind of graphics that the stage draws with; what was asked for is kept. */
  function pageThatMakes(graphics: object | null) {
    const asked: string[] = []
    const page = { createElement: (tag: string) => ({ getContext: (kind: string) => (asked.push(`${tag} ${kind}`), graphics) }) }
    return { page: page as unknown as Document, asked }
  }

  it('says no where a canvas hands out none', () => {
    const { page, asked } = pageThatMakes(null)
    expect([graphicsCanBeMade(page), asked]).toEqual([false, ['canvas webgl2']])
  })

  it('says yes where a canvas hands them out, and gives back at once what was made to see it', () => {
    const loseContext = vi.fn()
    const { page } = pageThatMakes({ getExtension: (name: string) => (name === 'WEBGL_lose_context' ? { loseContext } : null) })
    expect([graphicsCanBeMade(page), loseContext.mock.calls.length]).toEqual([true, 1])
  })

  it('says yes where what was made cannot be given back', () => {
    expect(graphicsCanBeMade(pageThatMakes({ getExtension: () => null }).page)).toBe(true)
  })
})
