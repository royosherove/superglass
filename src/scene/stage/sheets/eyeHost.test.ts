// @vitest-environment jsdom
import { beforeEach, describe, expect, it } from 'vitest'
import { EYE_HOST_ATTRIBUTE, eyeHost } from './eyeHost'

/**
 * Where the eyes of the layers' name tabs stand in the page: in an overlay of their own at the end of the stage,
 * after the bars and cards that float over it, so that Tab comes to those first.
 */

let canvas: HTMLCanvasElement

beforeEach(() => {
  document.body.innerHTML =
    '<main class="app__stage"><div class="app__canvas"><canvas></canvas></div><div class="app__overlay"><button>Top view</button></div></main>'
  canvas = document.querySelector('canvas')!
})

describe('the overlay of the eyes', () => {
  it('is the last thing of the stage: after its canvas and after the overlay of its bars and cards', () => {
    expect(eyeHost(canvas)).toBe(document.querySelector('.app__stage')!.lastElementChild)
  })

  it('is one of the stage’s overlays, by their class: it takes no pointer itself, and F6 counts it among the bars on the stage', () => {
    expect(eyeHost(canvas)?.className).toBe('app__overlay')
  })

  it('is made once for a stage: every eye stands in the same one', () => {
    expect(eyeHost(canvas)).toBe(eyeHost(canvas))
    expect(document.querySelectorAll(`[${EYE_HOST_ATTRIBUTE}]`)).toHaveLength(1)
  })

  it('covers the canvas from its corner, also where a bar over the stage moves the other overlays down', () => {
    const style = document.createElement('style')
    style.textContent = '.app__stage:has(.ph-band) > .app__overlay:not(:has(.scene-overlay)) { top: 110px }'
    document.querySelector('.app__stage')!.append(style, Object.assign(document.createElement('div'), { className: 'ph-band' }))
    const [bars, eyes] = [document.querySelector('.app__overlay')!, eyeHost(canvas)!].map((overlay) => getComputedStyle(overlay).top)
    expect(bars).toBe('110px')
    expect(eyes).toMatch(/^0(px)?$/)
  })

  it('is none for a canvas that is on no stage', () => {
    expect(eyeHost(document.createElement('canvas'))).toBeNull()
  })
})
