import type { RootStore } from '@react-three/fiber'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { useUI } from '../../store/uiStore'
import { bridge } from '../bridge'
import type { CameraApi } from '../bridge'
import { stageBars } from '../factory/stageText'
import { besideOver, MARK_RESTS, restBeside, showBeside, showBesideSoon } from './marked'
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

describe('the shape chosen in the dialog, and the dialog gone', () => {
  /** A rig that says whose the framing is, and hears that the dialog has gone. */
  function rig(automatic: boolean): { besideOver: ReturnType<typeof vi.fn>; forget: () => void } {
    const heard = vi.fn()
    return { besideOver: heard, forget: registerRig({ automatic: () => automatic, besideOver: heard } as unknown as Rig) }
  }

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
