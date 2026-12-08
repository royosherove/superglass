// @vitest-environment jsdom
import { act } from 'react'
import { createRoot } from 'react-dom/client'
import type { Root } from 'react-dom/client'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { usePicture } from './usePicture'

/*
 * How the page gets the maker of the small pictures, where that goes wrong: a maker that did not arrive is asked
 * for again by the next reader, and a diagram that cannot be drawn takes nothing down. The maker here is the
 * tests' own; what a picture is, and when it is made again, is held in ./picture.test.ts and
 * ./DiagramPicture.test.tsx.
 */

const PICTURE = '<svg/>'

/** The tests' maker: how often the page asked for it, and what it draws. It fails to arrive the first time it is asked for. */
const maker = vi.hoisted(() => ({ asked: 0, draws: vi.fn<() => string | null>() }))
vi.mock('./picture', () => {
  maker.asked += 1
  if (maker.asked === 1) throw new Error('The exporter did not arrive')
  return { diagramPicture: maker.draws }
})

let root: Root

function Reader() {
  return <output>{usePicture('inside') ?? 'no picture'}</output>
}

/** A reader comes, with something of the page beside it, and the maker it asked for arrives or fails to. */
async function aReaderComes(): Promise<void> {
  act(() =>
    root.render(
      <>
        <Reader />
        <p>Beside the picture</p>
      </>,
    ),
  )
  await act(async () => void (await vi.dynamicImportSettled()))
}

const read = () => document.querySelector('output')?.textContent
const beside = () => document.querySelector('p')?.textContent

beforeEach(() => {
  ;(globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }).IS_REACT_ACT_ENVIRONMENT = true
  maker.draws.mockReset().mockReturnValue(PICTURE)
  root = createRoot(document.body.appendChild(document.createElement('div')))
})

afterEach(() => {
  act(() => root.unmount())
  document.body.innerHTML = ''
  vi.restoreAllMocks()
})

describe('the maker of the small pictures, as the page gets it', () => {
  // The first test of the file: only the page's first asking can fail here. Once the tests' maker has arrived
  // Vitest hands out the same one for the rest of the file.
  it('is asked for again when it did not arrive: the reader of that moment keeps no picture, the next reader gets its own', async () => {
    await aReaderComes()
    expect(maker.asked).toBe(1)
    expect(read()).toBe('no picture')

    act(() => root.render(null))
    await aReaderComes()

    expect(maker.asked).toBe(2)
    expect(read()).toBe(`data:image/svg+xml;charset=utf-8,${encodeURIComponent(PICTURE)}`)
  })

  it('gives no picture for a diagram that cannot be drawn, says so on the console, and takes nothing of the page down', async () => {
    const said = vi.spyOn(console, 'error').mockImplementation(() => {})
    maker.draws.mockImplementation(() => {
      throw new Error('A shape of no size')
    })

    await aReaderComes()

    expect(read()).toBe('no picture')
    expect(beside()).toBe('Beside the picture')
    expect(said).toHaveBeenCalledWith('Could not draw the small picture of the diagram "inside"', expect.any(Error))
  })
})
