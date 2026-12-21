// @vitest-environment jsdom
import { act } from 'react'
import { createRoot } from 'react-dom/client'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'

/*
 * The rule of a pointer that rests where a button came up, by itself, in a page without layout. Each row begins
 * on a page that has heard no pointer: the module that remembers the pointer is read anew for it.
 */

;(globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }).IS_REACT_ACT_ENVIRONMENT = true

interface Place {
  clientX: number
  clientY: number
}

/** Where the button comes up, and a place far from it. */
const ON_IT: Place = { clientX: 700, clientY: 40 }
const FAR: Place = { clientX: 120, clientY: 400 }

/** How far a pointer goes to be somewhere else, as the module says it. */
let elsewherePx: number
/** Brings the button onto a page that hears the pointer already. */
let buttonComes: () => void
/** Whether a press of a pointer at a place is taken: a browser counts one press behind it. */
let taken: (at: Place) => boolean
/** Whether a press with no pointer behind it is taken: a key on the button. */
let keyTaken: () => boolean
let leave: () => void

const pointerAt = (at: Place): void => act(() => void window.dispatchEvent(new MouseEvent('pointermove', at)))

beforeEach(async () => {
  vi.resetModules()
  const { ELSEWHERE_PX, useAimedAt, useHearsPointer } = await import('./restingPointer')
  elsewherePx = ELSEWHERE_PX
  let aimedAt: ReturnType<typeof useAimedAt> = () => false
  function Offer() {
    aimedAt = useAimedAt('a.command')
    return null
  }
  function Page({ offers }: { offers: boolean }) {
    useHearsPointer()
    return offers ? <Offer /> : null
  }
  const root = createRoot(document.createElement('div'))
  act(() => root.render(<Page offers={false} />))
  buttonComes = () => act(() => root.render(<Page offers />))
  taken = (at) => aimedAt({ ...at, detail: 1 })
  keyTaken = () => aimedAt({ ...ON_IT, detail: 0 })
  leave = () => act(() => root.unmount())
})

afterEach(() => leave())

describe('a press on a button that came up by itself', () => {
  it('is taken at once from a pointer that the page never heard before the button came', () => {
    buttonComes()
    expect(taken(ON_IT)).toBe(true)
  })

  it('is taken at once from a pointer that rested somewhere else when the button came, with no move heard on its way', () => {
    pointerAt(FAR)
    buttonComes()
    expect(taken(ON_IT)).toBe(true)
  })

  it('waits under a pointer that rested where the button came, also when a hand at rest moved it by less than the measure; once that pointer has been somewhere else it is taken there and back on the button', () => {
    pointerAt(ON_IT)
    buttonComes()
    const nearly = { clientX: ON_IT.clientX + elsewherePx - 1, clientY: ON_IT.clientY }
    expect([taken(ON_IT), taken(nearly), taken(ON_IT)]).toEqual([false, false, false])
    pointerAt({ clientX: ON_IT.clientX + elsewherePx, clientY: ON_IT.clientY })
    expect([taken(nearly), taken(ON_IT)]).toEqual([true, true])
  })

  it('is taken at once from a key, under a pointer that rests on the button', () => {
    pointerAt(ON_IT)
    buttonComes()
    expect(keyTaken()).toBe(true)
  })
})
