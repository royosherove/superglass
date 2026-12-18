import type { RootStore } from '@react-three/fiber'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { useUI } from '../../store/uiStore'
import { bridge } from '../bridge'
import type { CameraApi } from '../bridge'
import { stageBars } from '../factory/stageText'
import { besideOver, MARK_RESTS, restBeside, showBeside, showBesideSoon, viewStays } from './marked'
import { registerRig } from './Rig'
import type { Rig } from './Rig'

/** The stage of a window of 1280 x 720 with the side panel hidden: right of the rail, under the two bars. */
const STAGE = { left: 52, top: 80, width: 1228, height: 614 }
/** The dialog as it hangs there: from the top of the window, 24 px off its right-hand edge. */
const DIALOG = { getBoundingClientRect: () => ({ left: 776, top: 86, right: 1256, bottom: 563 }) } as unknown as Element

let fit: ReturnType<typeof vi.fn>

beforeEach(() => {
  useUI.setState({ appMode: 'factory', showUI: true, exporting: false, presenting: false })
  const rect = { ...STAGE, right: STAGE.left + STAGE.width, bottom: STAGE.top + STAGE.height }
  bridge.store = {
    getState: () => ({ gl: { domElement: { getBoundingClientRect: () => rect } }, size: { width: STAGE.width, height: STAGE.height }, invalidate: () => {} }),
  } as unknown as RootStore
  vi.stubGlobal('document', { querySelectorAll: () => [] })
  fit = vi.fn()
  bridge.camera = { fit } as unknown as CameraApi
  vi.useFakeTimers()
})

afterEach(() => {
  vi.useRealTimers()
  vi.unstubAllGlobals()
  bridge.store = null
  bridge.camera = null
  // What was read of the page is forgotten.
  stageBars(true)
})

describe('a shape that a dialog marks is brought into view beside the dialog', () => {
  it('asks the camera for its least move into the part of the stage left of the dialog', () => {
    showBeside('marked', DIALOG)
    expect(fit.mock.calls).toEqual([[['marked'], { least: true, into: { x: 0, y: 0, width: 724, height: 614 } }]])
  })

  it('asks nothing where there is no dialog, or no stage to measure', () => {
    showBeside('marked', null)
    bridge.store = null
    showBeside('marked', DIALOG)
    expect(fit).not.toHaveBeenCalled()
  })

  it('waits until the mark has rested: a walk down the list by a held key moves the camera once, for the row it stops on', () => {
    let off = showBesideSoon('first', () => DIALOG)
    for (const id of ['second', 'third', 'fourth']) {
      // A held arrow key marks the next row thirty times a second.
      vi.advanceTimersByTime(33)
      off()
      off = showBesideSoon(id, () => DIALOG)
    }
    expect(fit).not.toHaveBeenCalled()
    vi.advanceTimersByTime(MARK_RESTS)
    expect(fit.mock.calls.map(([ids]) => ids)).toEqual([['fourth']])
  })

  it('is called off when the dialog closes before the mark has rested', () => {
    showBesideSoon('marked', () => DIALOG)()
    vi.advanceTimersByTime(MARK_RESTS * 2)
    expect(fit).not.toHaveBeenCalled()
  })
})

/** A rig that says whose the framing is, and hears that the dialog has gone. */
function rig(automatic: boolean): { besideOver: ReturnType<typeof vi.fn>; forget: () => void } {
  const heard = vi.fn()
  return { besideOver: heard, forget: registerRig({ automatic: () => automatic, besideOver: heard } as unknown as Rig) }
}

describe('the shape chosen in the dialog, and the dialog gone', () => {
  it('rests beside where the dialog hung for a view a person placed: an Enter at once has not waited for the mark’s move', () => {
    const { forget } = rig(false)
    try {
      restBeside('chosen', DIALOG)
      expect(fit.mock.calls).toEqual([[['chosen'], { least: true, into: { x: 0, y: 0, width: 724, height: 614 } }]])
    } finally {
      forget()
    }
  })

  it('moves nothing for the automatic framing, which has every shape in view', () => {
    const { forget } = rig(true)
    try {
      restBeside('chosen', DIALOG)
      expect(fit).not.toHaveBeenCalled()
    } finally {
      forget()
    }
  })

  it('tells the rig that the dialog has gone: the room the automatic framing made beside it is the rig’s to give back', () => {
    const { besideOver: heard, forget } = rig(true)
    try {
      besideOver()
      expect(heard).toHaveBeenCalledTimes(1)
    } finally {
      forget()
    }
  })
})

describe('a view a person placed comes back when the dialog goes with nothing chosen', () => {
  let keepView: ReturnType<typeof vi.fn<(taken: () => void) => boolean>>
  let giveViewBack: ReturnType<typeof vi.fn>
  let forgetKeptView: ReturnType<typeof vi.fn>
  let forget: () => void
  /** The person takes the camera while the view is out, as the rig tells whoever kept it. */
  let personTakesTheCamera: () => void

  beforeEach(() => {
    keepView = vi.fn((taken: () => void) => {
      personTakesTheCamera = taken
      return true
    })
    giveViewBack = vi.fn(() => Promise.resolve())
    forgetKeptView = vi.fn()
    bridge.camera = { fit, keepView, giveViewBack, forgetKeptView } as unknown as CameraApi
    forget = rig(false).forget
  })

  afterEach(() => {
    // The dialog of the row has gone: nothing of it is remembered for the next.
    besideOver()
    forget()
  })

  /** The mark comes to a row's shape and rests there. */
  function markRests(id: string): void {
    showBesideSoon(id, () => DIALOG)
    vi.advanceTimersByTime(MARK_RESTS)
  }

  /** How often the camera was asked anything at all. */
  const asked = (): number => [fit, keepView, giveViewBack, forgetKeptView].reduce((sum, ask) => sum + ask.mock.calls.length, 0)

  it('keeps the view before the first mark moves it, once however many rows the mark walks', () => {
    markRests('first')
    markRests('second')
    expect(keepView).toHaveBeenCalledTimes(1)
    expect(keepView.mock.invocationCallOrder[0]).toBeLessThan(fit.mock.invocationCallOrder[0])
    expect(fit.mock.calls.map(([ids]) => ids)).toEqual([['first'], ['second']])
  })

  it('gives the view back, by the camera’s own way home, when the dialog has gone', () => {
    markRests('marked')
    besideOver()
    expect(giveViewBack.mock.calls).toEqual([[]])
  })

  it('asks the camera nothing for a dialog that goes before a mark has rested: the view was never moved', () => {
    showBesideSoon('marked', () => DIALOG)()
    besideOver()
    expect(asked()).toBe(0)
  })

  it('leaves the automatic framing as it is: nothing is kept and nothing is given back', () => {
    forget()
    const automatic = rig(true)
    forget = automatic.forget
    markRests('marked')
    besideOver()
    expect(keepView).not.toHaveBeenCalled()
    expect(giveViewBack).not.toHaveBeenCalled()
    expect(automatic.besideOver).toHaveBeenCalledTimes(1)
  })

  it('does not undo a choice: the kept view is dropped before the chosen shape comes to rest', () => {
    markRests('chosen')
    viewStays()
    restBeside('chosen', DIALOG)
    besideOver()
    expect(forgetKeptView).toHaveBeenCalledTimes(1)
    expect(forgetKeptView.mock.invocationCallOrder[0]).toBeLessThan(fit.mock.invocationCallOrder[1])
    expect(giveViewBack).not.toHaveBeenCalled()
  })

  it('drops no view at a choice where it kept none, and keeps none for a mark that rests after the choice', () => {
    viewStays()
    markRests('late')
    besideOver()
    expect(keepView).not.toHaveBeenCalled()
    expect(forgetKeptView).not.toHaveBeenCalled()
    expect(giveViewBack).not.toHaveBeenCalled()
  })

  it('still keeps the view for a dialog that opens after a shape came to rest beside a card', () => {
    restBeside('beside a card', DIALOG)
    markRests('marked')
    expect(keepView).toHaveBeenCalledTimes(1)
  })

  it('leaves the view with a person who took the camera meanwhile, and keeps nothing more for this dialog', () => {
    markRests('first')
    personTakesTheCamera()
    markRests('second')
    besideOver()
    expect(keepView).toHaveBeenCalledTimes(1)
    expect(giveViewBack).not.toHaveBeenCalled()
  })

  it('moves as before where the camera cannot keep the view, and keeps no later one: home would be where the first mark left it', () => {
    keepView.mockReturnValueOnce(false)
    markRests('first')
    markRests('second')
    besideOver()
    expect(keepView).toHaveBeenCalledTimes(1)
    expect(fit).toHaveBeenCalledTimes(2)
    expect(giveViewBack).not.toHaveBeenCalled()
  })

  it('keeps and gives back anew for a dialog that is opened again', () => {
    markRests('marked')
    besideOver()
    markRests('marked')
    besideOver()
    expect(keepView).toHaveBeenCalledTimes(2)
    expect(giveViewBack).toHaveBeenCalledTimes(2)
  })
})
