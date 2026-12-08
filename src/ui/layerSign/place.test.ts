import { describe, expect, it } from 'vitest'
import type { Box } from '../kit/placement'
import { signTop } from './place'
import type { SignRoom } from './place'

/*
 * Where the sign stands, on numbers measured in the built app in a window of 1280 x 720:
 * the sign "People and surfaces: new shapes go here" is 388 x 49 px
 * and stands 12 px under the top of the free part of the stage.
 */

const box = (left: number, top: number, width: number, height: number): Box => ({ left, top, width, height })
const foot = (b: Box): number => b.top + b.height

/** The sign at its home on a stage of 932 x 614 whose free part ends at the playback bar, in pixels of the stage. */
const onStage: SignRoom = { home: box(272, 12, 388, 49), gap: 12, lowest: 552 }

describe('where the sign that says the layer in hand stands', () => {
  it('is at its home where nothing stands there', () => {
    expect(signTop(onStage, [], [])).toBe(12)
    // what stands lower on the stage, or beside its place, is not in its way
    const playbackBar = box(266, 564, 400, 38)
    const cameraBar = box(700, 12, 220, 38)
    expect(signTop(onStage, [playbackBar, cameraBar], [box(100, 300, 80, 60)])).toBe(12)
  })

  it('steps under a message that stands on its place: with the interface hidden the messages are at the top middle too', () => {
    // the window is the stage: the sign at 446,12; "The interface is hidden. Press Ctrl+\ to bring it back." at 455,16 370x32
    const hidden: SignRoom = { home: box(446, 12, 388, 49), gap: 12, lowest: 720 }
    const message = box(455, 16, 370, 32)
    expect(signTop(hidden, [message], [])).toBe(foot(message) + 12)
    // a second message under the first: under both
    const second = box(540, 56, 200, 32)
    expect(signTop(hidden, [message, second], [])).toBe(foot(second) + 12)
  })

  it('steps under the toolbar of the selection and under the selected shape with its name, not onto them', () => {
    // the look's p6: the toolbar at 8,20 911x38 above Inbox; the sign lay over 43 per cent of it
    const toolbar = box(8, 20, 911, 38)
    const inbox = box(420, 74, 60, 66)
    expect(signTop(onStage, [toolbar], [inbox])).toBe(foot(inbox) + 12)
    // with nothing known of the selection it stands under the toolbar
    expect(signTop(onStage, [toolbar], [])).toBe(foot(toolbar) + 12)
  })

  it('steps off the clicked shape where the toolbar took the very top and the free part begins under it', () => {
    // the look's p9: the toolbar at 8,8, so the sign's home is 12 px under its foot, where Inbox stands
    const underToolbar: SignRoom = { home: box(272, 58, 388, 49), gap: 12, lowest: 552 }
    const toolbar = box(8, 8, 911, 38)
    const inbox = box(400, 62, 60, 64)
    expect(signTop(underToolbar, [toolbar], [inbox])).toBe(foot(inbox) + 12)
  })

  it('stands on a selection that is too large to step under, and still off the toolbar', () => {
    const toolbar = box(8, 20, 911, 38)
    const zone = box(100, 74, 700, 460)
    expect(signTop(onStage, [toolbar], [zone])).toBe(foot(toolbar) + 12)
    // a selection that covers its home with no toolbar there: it stays at home
    expect(signTop(onStage, [], [box(0, 0, 932, 614)])).toBe(12)
  })

  it('stays at home where even the messages leave no room in the free part of the stage', () => {
    // a window so low that the free part of the stage ends 150 px under its top
    const low: SignRoom = { ...onStage, lowest: 150 }
    const messages = [0, 1, 2].map((row) => box(300, 16 + 40 * row, 330, 32))
    expect(signTop(low, messages, [])).toBe(12)
  })

  it('steps under the selection and its toolbar wherever they stand in its column, down to the foot of the free part', () => {
    // the tree's app at 1280 x 720: Coding agent with its name from 120 to 221 px, its toolbar above it
    const toolbar = box(97, 54, 826, 38)
    const codingAgent = box(472, 120, 76, 101)
    expect(signTop(onStage, [toolbar], [codingAgent])).toBe(foot(codingAgent) + 12)
    // the same shape 60 px higher: its toolbar stands under it, and the sign under the toolbar
    const below = box(97, 189, 826, 38)
    expect(signTop(onStage, [below], [box(472, 60, 76, 101)])).toBe(foot(below) + 12)
  })

  it('goes back to its home as soon as what stood there has gone', () => {
    const message = box(300, 16, 330, 32)
    expect(signTop(onStage, [message], [])).toBe(60)
    expect(signTop(onStage, [], [])).toBe(12)
  })
})

