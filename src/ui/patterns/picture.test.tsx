// @vitest-environment jsdom
import { act } from 'react'
import { createRoot } from 'react-dom/client'
import { afterEach, expect, it, vi } from 'vitest'
import { Picture } from './Picture'
import { usualMade } from './testkit'
import { NO_PICTURE } from './words'

vi.mock('../../export/svg', () => {
  throw new Error('no exporter in this test')
})

afterEach(() => vi.restoreAllMocks())

it('says in the picture’s place that the picture could not be drawn, where a sentence was handed in, and not on a card', async () => {
  ;(globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }).IS_REACT_ACT_ENVIRONMENT = true
  vi.spyOn(console, 'error').mockImplementation(() => {})
  const host = document.createElement('div')
  const root = createRoot(host)
  const { doc } = usualMade()
  await act(async () => {
    root.render(
      <>
        <Picture doc={doc} className="asked" whenNone={NO_PICTURE} />
        <Picture doc={doc} className="card" />
      </>,
    )
    await new Promise<void>((done) => setTimeout(done, 20))
  })
  expect([host.querySelector('.asked')?.textContent, host.querySelector('.asked')?.getAttribute('aria-hidden')]).toEqual([NO_PICTURE, null])
  expect([host.querySelector('.card')?.textContent, host.querySelector('.card')?.getAttribute('aria-hidden')]).toEqual(['', 'true'])
  act(() => root.unmount())
})

it('lays no style on the place of a picture where no drawing was handed in', async () => {
  ;(globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }).IS_REACT_ACT_ENVIRONMENT = true
  vi.spyOn(console, 'error').mockImplementation(() => {})
  const host = document.createElement('div')
  const root = createRoot(host)
  await act(async () => {
    root.render(<Picture doc={undefined} className="waits" />)
    await new Promise<void>((done) => setTimeout(done, 20))
  })
  expect([host.querySelectorAll('.waits').length, host.querySelector('.waits')?.getAttribute('style')]).toEqual([1, null])
  act(() => root.unmount())
})
