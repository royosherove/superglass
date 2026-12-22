// @vitest-environment jsdom
import { act } from 'react'
import { createRoot } from 'react-dom/client'
import type { Root } from 'react-dom/client'
import { afterEach, beforeEach, describe, expect, it } from 'vitest'
import { INSIDE, OUT } from '../../factory/words/leanLines'
import type { ArchDocument } from '../../model/types'
import { LIMITS } from '../../model/validate'
import { whenDiagramSteady } from '../../scene/diagramTransition'
import { holdReadOnly, useDoc } from '../../store/docStore'
import { InsidePlate } from './insidePlate'
import { drawingOfTwoLevels, MILL, SIEVE } from './insideTestkit'
import { INSIDE_WORDS } from './insideWords'

Object.assign(globalThis, { IS_REACT_ACT_ENVIRONMENT: true })

let root: Root

const plate = () => document.querySelector<HTMLElement>('[role="group"]')
const out = () => document.querySelector<HTMLButtonElement>('[role="group"] button')
const goesIn = (shape: string) => act(() => void useDoc.getState().enterDiagram(shape))
/** A press on Out, and the move that it starts through to its end. */
const pressesOut = () =>
  act(async () => {
    out()!.click()
    await whenDiagramSteady()
  })

/** The plate over a drawing that is held read only, as in the frame. */
function drawnOver(doc: ArchDocument): void {
  useDoc.getState().setDocument(doc)
  holdReadOnly(true)
  root = createRoot(document.body.appendChild(document.createElement('div')))
  act(() => root.render(<InsidePlate />))
}

beforeEach(() => {
  // The move out is made without its flight, as for a reader who asks for less motion.
  window.matchMedia = (() => ({ matches: true })) as unknown as typeof window.matchMedia
})
afterEach(() => {
  act(() => root.unmount())
  holdReadOnly(false)
  document.body.replaceChildren()
})

describe('the plate of a reader who is inside a shape', () => {
  it('is not there at the top diagram', () => {
    drawnOver(drawingOfTwoLevels())
    expect(document.body.textContent).toBe('')
    expect(document.querySelector('button')).toBeNull()
  })

  it('says the two words that the simple interface says on its place line', () => {
    expect(INSIDE_WORDS).toEqual({ inside: INSIDE, out: OUT })
  })

  it('says Inside and the name of the shape, and is named so for speech', () => {
    drawnOver(drawingOfTwoLevels())
    goesIn(MILL)
    expect(plate()?.textContent).toBe('Inside MillOut')
    expect(plate()?.getAttribute('aria-label')).toBe('Inside Mill')
  })

  it('has a real button Out that Tab reaches', () => {
    drawnOver(drawingOfTwoLevels())
    goesIn(MILL)
    expect(out()?.type).toBe('button')
    expect(out()?.textContent).toBe('Out')
    expect(out()?.tabIndex).toBe(0)
    expect(out()?.disabled).toBe(false)
  })

  it('comes out one level a press, and goes at the top', async () => {
    drawnOver(drawingOfTwoLevels())
    goesIn(MILL)
    goesIn(SIEVE)
    expect(plate()?.getAttribute('aria-label')).toBe('Inside Sieve')
    await pressesOut()
    expect(plate()?.getAttribute('aria-label')).toBe('Inside Mill')
    await pressesOut()
    expect(plate()).toBeNull()
  })

  it('shows a name as one line of text, cut where it is long', () => {
    const doc = drawingOfTwoLevels()
    // Made from code points: a name that would be a picture, were it read as marks of a page.
    const marks = `${String.fromCodePoint(60)}img src=x${String.fromCodePoint(62)} `
    doc.nodes[MILL].label = marks + 'and a name that runs on far past the width of any plate'.repeat(4)
    drawnOver(doc)
    goesIn(MILL)
    const name = plate()!.firstElementChild as HTMLElement
    expect(plate()!.querySelector('img')).toBeNull()
    expect(name.textContent).toContain(marks.trim())
    expect(name.style).toMatchObject({ whiteSpace: 'nowrap', overflow: 'hidden', textOverflow: 'ellipsis' })
    expect(name.title).toBe(name.textContent)
  })

  it('holds of a very long name as many letters as the name of a diagram may have, three dots among them: as text, as the tip of the pointer and for speech', () => {
    const doc = drawingOfTwoLevels()
    doc.nodes[MILL].label = 'm'.repeat(10_000)
    drawnOver(doc)
    goesIn(MILL)
    const name = plate()!.firstElementChild as HTMLElement
    const held = `Inside ${'m'.repeat(LIMITS.name - 'Inside …'.length)}…`
    expect([name.textContent, name.title, plate()!.getAttribute('aria-label')]).toEqual([held, held, held])
  })
})
