// @vitest-environment jsdom
import { renderToStaticMarkup } from 'react-dom/server'
import { describe, expect, it } from 'vitest'
import { AS_NOTE } from '../../model/explanationRead'
import type { ReadAs } from '../../model/explanationRead'
import type { ExplanationBlock } from '../../model/types'
import { Explanation } from './Explanation'

/**
 * The plate of a video, drawn by the one renderer of an explanation: a name and one link. The page
 * holds nothing of the video itself. Every name of a video here is made up.
 */

const ID = 'k3_Zq-7Lm0p'
const of = (...codes: number[]): string => String.fromCharCode(...codes)
const WORDS: ExplanationBlock = { block: 'text', runs: [{ text: 'before' }] }
const VIDEO: ExplanationBlock = { block: 'video', id: ID, name: 'How the line drains', start: 90 }
const ADDRESS = `https://www.youtube.com/watch?v=${ID}&amp;t=90s`

const html = (blocks: unknown, live: boolean, as?: ReadAs): string => renderToStaticMarkup(<Explanation blocks={blocks as ExplanationBlock[]} live={live} as={as} />)
const page = (blocks: unknown, live: boolean, as?: ReadAs): HTMLElement => new DOMParser().parseFromString(`<!doctype html><body>${html(blocks, live, as)}</body>`, 'text/html').body

/** What a plate is made of, and the attributes each may carry. */
const OF_A_PLATE: Record<string, readonly string[]> = { p: ['class', 'dir'], strong: [], span: ['class'], a: ['href', 'target', 'rel'] }
/** What shows something of another site, or runs something. */
const NEVER = 'iframe, frame, embed, object, video, audio, img, picture, source, script, link, button, svg, form, input'

describe('the plate of a video', () => {
  it('is the name and one link to a new tab that says where it goes', () => {
    expect(html([WORDS, VIDEO], true)).toBe(
      `<div class="explain"><p dir="auto">before</p><p class="explain__video" dir="auto"><strong>How the line drains</strong><span><a href="${ADDRESS}" target="_blank" rel="noopener noreferrer">Open on YouTube</a><span class="explain__host"> (www.youtube.com)</span></span></p></div>`,
    )
  })

  it('says that it is a video on YouTube where a person gave no name', () => {
    expect(html([{ block: 'video', id: ID, name: '' }], true)).toBe(
      `<div class="explain"><p class="explain__video" dir="auto"><strong>A video on YouTube</strong><span><a href="https://www.youtube.com/watch?v=${ID}" target="_blank" rel="noopener noreferrer">Open on YouTube</a><span class="explain__host"> (www.youtube.com)</span></span></p></div>`,
    )
  })

  it('holds no link where nothing can be pressed: the words alone', () => {
    const body = page([VIDEO], false)
    expect(body.querySelector('a')).toBeNull()
    expect(body.querySelector('.explain__video')?.innerHTML).toBe('<strong>How the line drains</strong><span><span class="explain__link">Open on YouTube</span></span>')
  })

  it('says the site in the words of its link and in the address beside them: no element is the bare word of the site', () => {
    const second = (live: boolean): string | null | undefined => page([VIDEO], live).querySelector('.explain__video > span')?.textContent
    expect([second(true), second(false)]).toEqual(['Open on YouTube (www.youtube.com)', 'Open on YouTube'])
    for (const live of [true, false]) {
      for (const video of [VIDEO, { block: 'video', id: ID, name: '' }]) {
        const drawn = [...page([video], live).querySelectorAll('.explain__video, .explain__video *')]
        expect(drawn.length).toBeGreaterThanOrEqual(4)
        for (const el of drawn) expect(el.textContent?.trim(), `a ${el.tagName.toLowerCase()} of a plate`).not.toBe('YouTube')
      }
    }
  })

  it('leaves on the page no frame, no picture and nothing of another site: its own four elements, and one link a plate at the most', () => {
    const hostile = `${of(60)}iframe src="https://evil.example/"${of(62)}${of(60)}img src=x onerror=alert(1)${of(62)}`
    const blocks = [VIDEO, { block: 'video', id: 'Tn5-_xR2wE8', name: hostile }]
    for (const live of [true, false]) {
      const body = page(blocks, live)
      expect(body.querySelectorAll(NEVER)).toHaveLength(0)
      const plates = [...body.querySelectorAll('.explain__video')]
      expect(plates).toHaveLength(2)
      for (const plate of plates) {
        expect(plate.querySelectorAll('a')).toHaveLength(live ? 1 : 0)
        for (const el of [plate, ...plate.querySelectorAll('*')]) {
          const tag = el.tagName.toLowerCase()
          expect(Object.hasOwn(OF_A_PLATE, tag), `a ${tag} in a plate`).toBe(true)
          for (const { name } of [...el.attributes]) expect(OF_A_PLATE[tag], `${tag} carries ${name}`).toContain(name)
        }
      }
      // A name is a text node, whatever it is written with.
      expect(plates[1].querySelector('strong')?.textContent).toBe(hostile)
      for (const a of body.querySelectorAll('a')) {
        expect(a.getAttribute('href')).toMatch(/^https:\/\/www\.youtube\.com\/watch\?v=[A-Za-z0-9_-]{11}(&t=\d+s)?$/)
        expect([a.getAttribute('target'), a.getAttribute('rel')]).toEqual(['_blank', 'noopener noreferrer'])
      }
    }
  })

  it('is not drawn for a block of a store that names no video, nor in a sticky note', () => {
    const ill = [{ block: 'video', id: `https://evil.example/${ID}`, name: 'A talk' }, { block: 'video', id: `${ID}"onload="x`, name: 'A talk' }, WORDS]
    expect(html(ill, true)).toBe('<div class="explain"><p dir="auto">before</p></div>')
    expect(html([VIDEO, WORDS], true, AS_NOTE)).toBe('<div class="explain"><p dir="auto">before</p></div>')
  })
})
