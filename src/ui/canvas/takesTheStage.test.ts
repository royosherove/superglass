import { afterEach, beforeEach, describe, expect, it } from 'vitest'
import { createDocument } from '../../model/defaults'
import type { ArchDocument } from '../../model/types'
import { useDoc } from '../../store/docStore'
import { useUI } from '../../store/uiStore'
import type { ViewMode } from '../../store/uiStore'
import { rememberLeftIn, whenADrawingArrives } from './takesTheStage'

/**
 * The one listener for a drawing that takes the stage: which drawing arrives and which comes back, and the view
 * mode each is shown in. The stories with an example and a start view are samples/browser/open.test.ts's.
 */

/** How often a drawing was shown the way it arrives. */
let arrivals: number
/** Takes back what a test handed over. */
let takeBack: () => void

const viewMode = () => useUI.getState().viewMode
const onStage = () => useDoc.getState().doc
const personChooses = (mode: ViewMode) => useUI.getState().setViewMode(mode)

/** Another drawing takes the stage: a new one, or one that was kept, as File, Reopen previous brings it. */
function takesTheStage(drawing: ArchDocument = createDocument('Another')): ArchDocument {
  useDoc.getState().setDocument(structuredClone(drawing))
  return onStage()
}

/** Start views are honoured: a drawing that arrives is shown in `mode`, or as the stage is when it names none. */
function arrivalsAreShown(mode?: ViewMode): void {
  takeBack = whenADrawingArrives(() => {
    arrivals += 1
    if (mode) useUI.getState().setViewMode(mode)
  })
}

beforeEach(() => {
  arrivals = 0
  takeBack = () => {}
  useUI.setState({ viewMode: '2d' })
  useDoc.getState().setDocument(createDocument('First'))
})

afterEach(() => takeBack())

describe('a drawing takes the stage from another', () => {
  it('shows a drawing this stage has not had before the way it arrives', () => {
    arrivalsAreShown('3d')
    takesTheStage()
    expect([arrivals, viewMode()]).toEqual([1, '3d'])
  })

  it('does not show a drawing that comes back the way it arrives: it keeps the view mode the person chose last', () => {
    const first = onStage()
    arrivalsAreShown()
    takesTheStage()
    personChooses('3d')
    arrivalsAreShown('2d')
    takesTheStage(first)
    expect([arrivals, viewMode()]).toEqual([1, '3d'])
  })

  it('gives a drawing its view mode back when an arrival changed it, and the arrival its own in its turn', () => {
    const first = onStage()
    arrivalsAreShown('3d')
    const second = takesTheStage()
    takesTheStage(first)
    expect(viewMode(), 'the first comes back').toBe('2d')
    takesTheStage(second)
    expect([arrivals, viewMode()], 'the second comes back').toEqual([1, '3d'])
  })

  it('gives back a view mode it is told of after the swap, as an example that says how it opens tells it', () => {
    const first = onStage()
    takesTheStage()
    personChooses('3d')
    rememberLeftIn(first.id, '2d')
    takesTheStage(first)
    expect(viewMode()).toBe('2d')
  })

  it('gives a view mode back once: what the person chooses afterwards is how the drawing is left', () => {
    const first = onStage()
    arrivalsAreShown('3d')
    const second = takesTheStage()
    takesTheStage(first)
    personChooses('3d')
    takesTheStage(second)
    takesTheStage(first)
    expect(viewMode()).toBe('3d')
  })

  it('does nothing while the drawing on the stage changes in place', () => {
    arrivalsAreShown('3d')
    useDoc.getState().renameDocument('First, renamed')
    expect([arrivals, viewMode()]).toEqual([0, '2d'])
  })

  it('shows no arrival once the way to show one is taken back', () => {
    arrivalsAreShown('3d')
    takeBack()
    takesTheStage()
    expect([arrivals, viewMode()]).toEqual([0, '2d'])
  })

  it('has room for eight drawings that left, and takes the one that left longest ago for an arrival again', () => {
    arrivalsAreShown()
    const left = [onStage()]
    for (let i = 0; i < 9; i++) left.push(takesTheStage())
    takesTheStage(left[1])
    expect(arrivals, 'the second of the nine that left comes back').toBe(9)
    takesTheStage(left[0])
    expect(arrivals, 'the first has been let go').toBe(10)
  })
})
