// @vitest-environment jsdom
import { act } from 'react'
import { createRoot } from 'react-dom/client'
import type { Root } from 'react-dom/client'
import { afterEach, beforeEach, expect, it } from 'vitest'
import { artDataUrl, artSvg, holdsRun } from '../../art'
import type { Artwork } from '../../art'
import { PENNANT, pictureOf, PLAIN_PENNANT, seededPictures } from '../../art/testing/picturesThatRun'
import { ArtIcon } from './ArtIcon'

/**
 * A small picture whose fill runs from one colour to the next stands in the page as an image, so that nothing
 * of it is markup of the page: no name of a run, no element that could wear the run of another picture. A
 * picture with no run is laid as its markup.
 */

let host: HTMLDivElement
let root: Root

beforeEach(() => {
  ;(globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }).IS_REACT_ACT_ENVIRONMENT = true
  host = document.createElement('div')
  document.body.append(host)
  root = createRoot(host)
})

afterEach(() => {
  act(() => root.unmount())
  host.remove()
})

const show = (pictures: readonly Artwork[], size = 24) =>
  act(() => root.render(pictures.map((artwork, i) => <ArtIcon key={i} artwork={artwork} size={size} />)))

/** What of the page could name a run or be named by one: every element with an id, every defs and gradient, every attribute that says `url(` but the address of an image. */
function namesInPage(): string[] {
  const found: string[] = []
  for (const element of host.querySelectorAll('*')) {
    const tag = element.tagName.toLowerCase()
    if (tag === 'defs' || tag.endsWith('gradient')) found.push(tag)
    for (const { name, value } of element.attributes) {
      if (name === 'id') found.push(`${tag} id`)
      else if (value.includes('url(') && !(tag === 'img' && name === 'src')) found.push(`${tag} ${name}`)
    }
  }
  return found
}

const running = pictureOf(PENNANT)
const plain = pictureOf(PLAIN_PENNANT)

it('two pictures that run in one page are two images, and the page holds no id, no defs, no gradient and no fill that names anything', () => {
  const second = { ...running }
  show([running, second])
  const images = [...host.querySelectorAll('img')]
  expect(images.map((image) => image.getAttribute('src'))).toEqual([artDataUrl(running, { size: 24 }), artDataUrl(second, { size: 24 })])
  expect(host.querySelectorAll('svg')).toHaveLength(0)
  expect(namesInPage()).toEqual([])
})

it('the image stands alone in the box of the picture, with an empty alt, not draggable', () => {
  show([running], 32)
  const box = host.querySelector<HTMLElement>('.art-icon')
  expect(box?.getAttribute('aria-hidden')).toBe('true')
  expect([box?.style.width, box?.style.height]).toEqual(['32px', '32px'])
  expect(box?.children).toHaveLength(1)
  const image = box?.querySelector('img')
  expect(image?.getAttribute('alt')).toBe('')
  expect(image?.getAttribute('draggable')).toBe('false')
  expect(image?.getAttribute('src')).toBe(artDataUrl(running, { size: 32 }))
})

it('a picture with no run is laid as its markup, as before', () => {
  show([plain], 32)
  const asWritten = document.createElement('span')
  asWritten.innerHTML = artSvg(plain, { size: 32 })
  const box = host.querySelector('.art-icon')
  expect(box?.innerHTML).toBe(asWritten.innerHTML)
  expect(box?.children).toHaveLength(1)
  expect([box?.firstElementChild?.getAttribute('width'), box?.firstElementChild?.getAttribute('height')]).toEqual(['32', '21.333'])
  expect(host.querySelectorAll('img')).toHaveLength(0)
})

it('a picture that runs beside one with no run: an image beside markup', () => {
  show([running, plain])
  const boxes = [...host.querySelectorAll('.art-icon')]
  expect(boxes.map((box) => box.firstElementChild?.tagName.toLowerCase())).toEqual(['img', 'svg'])
  expect(namesInPage()).toEqual([])
})

it('over 1,000 pictures made by hand no markup that is laid into the page holds an id or names a run', () => {
  const pictures = seededPictures(1000, 20261221)
  show(pictures)
  const boxes = [...host.querySelectorAll('.art-icon')]
  expect(boxes).toHaveLength(1000)
  expect(namesInPage()).toEqual([])
  const laid = boxes.filter((box) => box.firstElementChild?.tagName.toLowerCase() === 'svg')
  const images = boxes.filter((box) => box.firstElementChild?.tagName.toLowerCase() === 'img')
  expect(laid.length + images.length).toBe(1000)
  expect(images).toHaveLength(pictures.filter((art) => holdsRun(artSvg(art, { size: 24 }))).length)
  expect(images.length).toBeGreaterThan(300)
  expect(laid.length).toBeGreaterThan(100)
  for (const box of laid) expect(box.innerHTML).not.toMatch(/\bid=|url\(|<defs|gradient/i)
})
