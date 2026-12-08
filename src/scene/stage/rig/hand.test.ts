import { describe, expect, it } from 'vitest'
import { cameraHand, closestByItself, firstOnStage, followFor, framesForCapture, framingByItself, framingUnasked, holdsPose, leftByHandHere, looksAs, sizeOnItsWay } from './hand'
import type { CameraHand, Follow, LeftAsk } from './hand'

const run = (cameraHeld: boolean, followCase: number | null = null, playing = false) => ({ cameraHeld, followCase, playing })

describe('whose the camera is (6.7)', () => {
  it('is free while nobody holds it', () => {
    expect(cameraHand(run(false), true, false)).toBe('free')
    expect(cameraHand(run(false, 3, true), true, false)).toBe('free')
  })

  it('is on the step in hand while the playback holds it with nothing followed and nothing playing: Story, from the moment it opens', () => {
    expect(cameraHand(run(true), true, false)).toBe('step')
  })

  it('is on a piece of work while one is followed, or the run plays', () => {
    expect(cameraHand(run(true, 7), true, false)).toBe('work')
    expect(cameraHand(run(true, null, true), true, false)).toBe('work')
    expect(cameraHand(run(true, 7, true), true, false)).toBe('work')
  })

  it('is nobody’s in Basic, and the exporter’s in a capture, whatever the playback says', () => {
    expect(cameraHand(run(true), false, false)).toBe('free')
    expect(cameraHand(run(true, 7, true), false, false)).toBe('free')
    expect(cameraHand(run(true), true, true)).toBe('free')
  })
})

describe('what the automatic framing does at one look', () => {
  const ask = (changed: boolean, owed: boolean, hand: CameraHand, settling = false): Follow => followFor({ changed, owed, hand, settling })

  it('stays while nothing changed and nothing is owed', () => {
    for (const hand of ['free', 'step', 'work'] as const) expect(ask(false, false, hand)).toBe('stay')
  })

  it('follows a card that came with the fit’s gentle move while the camera is free', () => {
    expect(ask(true, false, 'free')).toBe('glide')
  })

  it('follows at once while the stage is still being laid out', () => {
    expect(ask(true, false, 'free', true)).toBe('cut')
    expect(ask(false, true, 'free', true)).toBe('cut')
  })

  it('frames at once for a card that comes under the hold on the step in hand: Story’s card, and Record on', () => {
    expect(ask(true, false, 'step')).toBe('cut')
    expect(ask(true, true, 'step')).toBe('cut')
    expect(ask(true, false, 'step', true)).toBe('cut')
  })

  it('leaves the camera where the hold put it while the hold is on: a step brought into view stays in view', () => {
    expect(ask(false, true, 'step')).toBe('stay')
    expect(ask(false, true, 'work')).toBe('stay')
  })

  it('moves nothing while the playback follows a piece of work or plays, whatever came', () => {
    expect(ask(true, false, 'work')).toBe('stay')
    expect(ask(true, true, 'work')).toBe('stay')
    expect(ask(true, true, 'work', true)).toBe('stay')
  })

  it('makes the framing the hold left owed once the hold is over: the walk’s Shift+3 after the telling', () => {
    expect(ask(false, true, 'free')).toBe('glide')
    expect(ask(true, true, 'free')).toBe('glide')
  })
})

describe('a stage between two sizes', () => {
  const STAGE = { width: 1280, height: 720 }

  it('is one the page has laid out anew while the camera still knows the old size: Esc from presenting, a dock that opens', () => {
    expect(sizeOnItsWay({ width: 932, height: 614 }, STAGE)).toBe(true)
    expect(sizeOnItsWay({ width: 1280, height: 520 }, STAGE)).toBe(true)
    expect(sizeOnItsWay({ width: 1100, height: 720 }, STAGE)).toBe(true)
  })

  it('is not one whose box is the size the camera knows, to a pixel, nor one with no box to measure', () => {
    expect(sizeOnItsWay({ width: 1280, height: 720 }, STAGE)).toBe(false)
    expect(sizeOnItsWay({ width: 1279.5, height: 720.6 }, STAGE)).toBe(false)
    expect(sizeOnItsWay(null, STAGE)).toBe(false)
    expect(sizeOnItsWay(undefined, STAGE)).toBe(false)
    expect(sizeOnItsWay({ width: 0, height: 0 }, STAGE)).toBe(false)
    expect(sizeOnItsWay({ width: Number.NaN, height: 720 }, STAGE)).toBe(false)
  })

  it('has nothing framed for its cards: they stand where the new stage has them, and the resize frames (nothing moves twice)', () => {
    for (const hand of ['free', 'step', 'work'] as const) {
      for (const settling of [false, true]) {
        expect(followFor({ changed: true, owed: false, hand, settling, resizing: true })).toBe('stay')
        expect(followFor({ changed: true, owed: true, hand, settling, resizing: true })).toBe('stay')
        expect(followFor({ changed: false, owed: true, hand, settling, resizing: true })).toBe('stay')
      }
    }
    // and once the stage has its size the look is the usual one
    expect(followFor({ changed: true, owed: false, hand: 'free', settling: true, resizing: false })).toBe('cut')
    expect(followFor({ changed: true, owed: false, hand: 'free', settling: false, resizing: false })).toBe('glide')
  })
})

describe('a capture of the automatic framing is framed into the whole stage', () => {
  const stage = { width: 932, height: 614 }
  // What Simulate's 340 px card leaves free, and what the usual bars at the top and the foot leave.
  const besideCard = { x: 352, y: 0, width: 580, height: 564 }
  const usual = { x: 0, y: 50, width: 932, height: 514 }
  const ask = (over: Partial<Parameters<typeof framesForCapture>[0]> = {}) => framesForCapture({ factory: true, autoFit: true, owed: false, framedInto: besideCard, stage, reserve: 56, ...over })

  it('when the framing is the automatic one and was made for the part a card leaves free: the card is not in the picture', () => {
    expect(ask()).toBe(true)
    // Story's and Observe's cards, a card along the right, the welcome card over the top
    expect(ask({ framedInto: { x: 332, y: 0, width: 600, height: 564 } })).toBe(true)
    expect(ask({ framedInto: { x: 0, y: 0, width: 600, height: 564 } })).toBe(true)
    expect(ask({ framedInto: { x: 0, y: 170, width: 932, height: 394 } })).toBe(true)
  })

  it('not where the framing is the whole stage’s already: Build with no card, presenting, the interface hidden: the picture is the stage’s own', () => {
    expect(ask({ framedInto: null })).toBe(false)
    expect(ask({ framedInto: usual })).toBe(false)
    expect(ask({ framedInto: { x: 0, y: 0, width: 932, height: 614 } })).toBe(false)
  })

  it('not once the person has placed the camera, nor where the playback’s hold has taken it: the picture shows what the stage shows', () => {
    expect(ask({ autoFit: false })).toBe(false)
    expect(ask({ owed: true })).toBe(false)
  })

  it('never in Basic, whose pictures are what they always were', () => {
    expect(ask({ factory: false })).toBe(false)
  })
})

describe('a pose that is the hold’s own move', () => {
  const look = (azimuth: number, polar: number, perspective = 1, flat = 0) => ({ azimuth, polar, perspective, flat })
  const iso = look(0.6, 0.9)

  it('is one given at once, from the angle the camera has, while the camera is held', () => {
    expect(holdsPose('step', false, iso, look(0.6, 0.9))).toBe(true)
    expect(holdsPose('work', false, iso, look(0.6 + 1e-6, 0.9 - 1e-6))).toBe(true)
    // The flat view: straight down, without a lens.
    expect(holdsPose('step', false, look(0, 0, 0, 1), look(0, 0, 0, 1))).toBe(true)
  })

  it('counts a whole turn as the same angle', () => {
    expect(holdsPose('step', false, iso, look(0.6 + Math.PI * 2, 0.9))).toBe(true)
    expect(holdsPose('step', false, look(Math.PI - 1e-5, 0.9), look(-Math.PI + 1e-5, 0.9))).toBe(true)
  })

  it('is never one while nobody holds the camera', () => {
    expect(holdsPose('free', false, iso, look(0.6, 0.9))).toBe(false)
  })

  it('is not one that comes with a glide: a saved view, a way out of a shape', () => {
    expect(holdsPose('step', true, iso, look(0.6, 0.9))).toBe(false)
    expect(holdsPose('work', true, iso, look(0.6, 0.9))).toBe(false)
  })

  it('is not one from another angle, or through another lens: the hold never turns the camera', () => {
    expect(holdsPose('step', false, iso, look(0.7, 0.9))).toBe(false)
    expect(holdsPose('step', false, iso, look(0.6, 0.5))).toBe(false)
    expect(holdsPose('step', false, iso, look(0.6, 0.9, 0))).toBe(false)
    expect(holdsPose('step', false, iso, look(0, 0, 0, 1))).toBe(false)
  })
})

describe('whether a view looks the way another does (where a hand left the camera is a place of that view alone)', () => {
  const look = (azimuth: number, polar: number, perspective = 1, flat = 0) => ({ azimuth, polar, perspective, flat })

  it('from the same angle through the same lens, a whole turn more or less', () => {
    expect(looksAs(look(0.6, 0.9), look(0.6 + 1e-6, 0.9 - 1e-6))).toBe(true)
    expect(looksAs(look(0.6, 0.9), look(0.6 - Math.PI * 2, 0.9))).toBe(true)
    expect(looksAs(look(0, 0, 0, 1), look(0, 0, 0, 1))).toBe(true)
  })

  it('not from another angle, without the lens, or as flat: the flat view of a line built in 3D is another view', () => {
    expect(looksAs(look(0.6, 0.9), look(0.6 + Math.PI / 2, 0.9))).toBe(false)
    expect(looksAs(look(0.6, 0.9), look(0.6, 0.4))).toBe(false)
    expect(looksAs(look(0.6, 0.9), look(0.6, 0.9, 0))).toBe(false)
    expect(looksAs(look(0.6, 0.9), look(0, 0, 0, 1))).toBe(false)
  })
})

describe('how close a framing of the rig’s own may come in the AI factory interface', () => {
  const ask = (stands: number, asked: number, building = false) => closestByItself({ stands, scale: 0.5, asked, building })

  // The numbers of the independent look at the built app: 1280 x 720, where the empty drawing stands under 100 per cent.
  it('no closer than a line was begun at: five shapes built at 78.4 per cent stand beside Simulate’s card at 63.5 and come back at 78.4, not at 100', () => {
    expect(ask(0.63463, 0.78404)).toEqual({ onGround: 0.78404, scale: Infinity })
  })

  it('the same through the lens, measured on the ground: begun at 54.52, beside the card at 42, back at 54.52 (the height 904.4, not 667.6)', () => {
    expect(ask(0.42, 0.5452).onGround).toBe(0.5452)
  })

  it('100 per cent is no allowance of its own: four shapes begun at 57.7 per cent in a narrow window stay there', () => {
    expect(ask(0.57701, 0.57701).onGround).toBe(0.57701)
  })

  it('on a stage of another size, where the camera stood is no measure (0): after the dock, a resized window or presenting the line is back at the 78.4 it was begun at, not at the fit’s 102', () => {
    expect(ask(0, 0.78404).onGround).toBe(0.78404)
  })

  it('as close as the camera stands, where that is closer than what was asked for', () => {
    expect(ask(1.347, 0.9).onGround).toBe(1.347)
  })

  it('as close as the last fit that was asked for: a small drawing gets its size back when a card goes or the stack is as it was', () => {
    expect(ask(0.95, 1.23).onGround).toBe(1.23)
  })

  it('under a hand at work, for a stack that changed: no closer than the camera stands, on the ground and at the point looked at', () => {
    expect(ask(0.784, 1.23, true)).toEqual({ onGround: 0.784, scale: 0.5 })
    expect(ask(1.347, 0.9, true)).toEqual({ onGround: 1.347, scale: 0.5 })
  })
})

describe('a framing of everything that nobody asked for as a fit: a stage of another size, another angle', () => {
  const ask = (now: Partial<Parameters<typeof framingUnasked>[0]>) => framingUnasked({ factory: true, begun: false, presenting: false, ...now })

  it('is made and remembered as a fit that was asked for where the drawing was opened or fitted: as it always was', () => {
    expect(ask({})).toBe('asked')
    expect(ask({ presenting: true })).toBe('asked')
    expect(ask({ factory: false })).toBe('asked')
    expect(ask({ factory: false, presenting: true })).toBe('asked')
  })

  it('keeps a line begun on an empty stage at the size it was begun at: the dock, a resized window, key 3 and key 2', () => {
    expect(ask({ begun: true })).toBe('keep')
  })

  it('fills the stage with such a line while presenting, and remembers nothing: it is as large as it was built when presenting ends', () => {
    expect(ask({ begun: true, presenting: true })).toBe('fill')
  })

  it('fills Basic’s stage with such a line, as Basic always did, and remembers nothing: back in the AI factory interface it is as large as it was built', () => {
    expect(ask({ factory: false, begun: true })).toBe('fill')
    expect(ask({ factory: false, begun: true, presenting: true })).toBe('fill')
  })
})

describe('a line begun on an empty stage (it comes back to the size the camera stood at, not to a fit of nothing)', () => {
  it('is begun by shapes that are every shape on the stage: the first one dropped, or six an agent draws at once', () => {
    expect(firstOnStage(['a'], ['a'])).toBe(true)
    expect(firstOnStage(['a', 'b', 'c'], ['c', 'a', 'b'])).toBe(true)
  })

  it('is not begun by shapes that join a drawing: the size its last fit was asked for stands', () => {
    expect(firstOnStage(['c'], ['a', 'b', 'c'])).toBe(false)
    expect(firstOnStage(['c', 'd'], ['a', 'c', 'd'])).toBe(false)
  })

  it('counts what is on the stage, not what the document holds: the first shapes in view beside a hidden layer begin one', () => {
    expect(firstOnStage(['c', 'onHiddenLayer'], ['c'])).toBe(true)
  })
})

describe('what becomes of a framing of the rig’s own', () => {
  const ask = (now: { typing?: boolean; atWork?: boolean; unseen?: boolean }, held: boolean) => framingByItself({ typing: false, atWork: false, unseen: false, ...now, held })

  it('is made for a card or a layer that came while no hand is at work', () => {
    expect(ask({}, true)).toBe('frame')
    expect(ask({}, false)).toBe('frame')
  })

  it('is never made where a name is typed and everything on the stage is in view: the first shape of an empty drawing moves nothing', () => {
    expect(ask({ typing: true }, true)).toBe('leave')
  })

  it('waits for the name to be entered or left where something is out of view', () => {
    expect(ask({ typing: true }, false)).toBe('wait')
    expect(ask({ typing: true, atWork: true, unseen: true }, false)).toBe('wait')
  })

  it('is never made for a card that comes or goes while a hand is at work and everything is in view, however fast the name was entered', () => {
    expect(ask({ atWork: true }, true)).toBe('leave')
  })

  it('is made for a card that covers a shape while a hand is at work', () => {
    expect(ask({ atWork: true }, false)).toBe('frame')
  })

  it('is never made for a layer added in the flat view while everything is in view, and is made where something is not', () => {
    expect(ask({ unseen: true }, true)).toBe('leave')
    expect(ask({ unseen: true }, false)).toBe('frame')
  })
})

describe('where the hand’s work leaves the camera, for a line begun on an empty stage', () => {
  const left = (now: Partial<LeftAsk> = {}) => leftByHandHere({ factory: true, automatic: true, begun: true, ...now })

  it('is where the first shapes of an empty stage arrive: the line begins there', () => {
    expect(left({ begun: false, begins: true })).toBe(true)
  })

  it('is every later arrival’s place and every layer’s more, and where a least move left the view for a shape the hand sent out of the window', () => {
    expect(left()).toBe(true)
    expect(left({ into: false })).toBe(true)
  })

  it('is no place where no line was begun on an empty stage: the drawing comes back to the fit that was asked for', () => {
    expect(left({ begun: false })).toBe(false)
    expect(left({ begun: false, begins: false })).toBe(false)
  })

  it('is not the room made beside a dialog or a card: that is given back when the thing has gone', () => {
    expect(left({ into: true })).toBe(false)
    expect(left({ begun: false, begins: true, into: true })).toBe(false)
  })

  it('is no place of a view a person placed: the least move there keeps the shape that was asked for, and the line comes back where the hand left the automatic framing', () => {
    expect(left({ automatic: false })).toBe(false)
  })

  it('is kept in the AI factory interface alone: Basic fills its stage, as it always did', () => {
    expect(left({ factory: false })).toBe(false)
  })
})
