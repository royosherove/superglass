/**
 * The two figures the owner named, each written as parts as an agent would write them (the pinned files of the
 * design run, to the letter: both carry the box they were written in, which is taken and not kept). Plain data
 * with no import, so that a browser test reads the same two figures.
 */

/** Six parts: two legs, a body, two arms leaning out, a head. */
export const LEGO_PERSON = {
  superglass: 'shape/1',
  name: 'Lego person',
  size: { width: 76, depth: 30, height: 104 },
  parts: [
    { is: 'box', at: [-13, 16, 0], size: [24, 32, 28], colour: '#1f5fbf' },
    { is: 'box', at: [13, 16, 0], size: [24, 32, 28], colour: '#1f5fbf' },
    { is: 'box', at: [0, 52, 0], size: [52, 40, 28], colour: '#d01c1f' },
    { is: 'cylinder', at: [-32, 52, 0], size: [11, 38], turn: [0, 0, -12], colour: '#d01c1f' },
    { is: 'cylinder', at: [32, 52, 0], size: [11, 38], turn: [0, 0, 12], colour: '#d01c1f' },
    { is: 'cylinder', at: [0, 88, 0], size: [30, 26], colour: '#f5c518' },
  ],
}

const WHEEL = 'M -32 0 A 32 32 0 1 0 32 0 A 32 32 0 1 0 -32 0 Z M -26 0 A 26 26 0 1 1 26 0 A 26 26 0 1 1 -26 0 Z'

/** Fourteen parts: two wheels that are rings (outlines with a hole, stood up), hubs, a frame of rods, a saddle. */
export const BICYCLE = {
  superglass: 'shape/1',
  name: 'Bicycle',
  size: { width: 164, depth: 30, height: 92 },
  parts: [
    { is: 'outline', path: WHEEL, height: 5, at: [-50, 32, -2.5], turn: [90, 0, 0], colour: '#22262e' },
    { is: 'outline', path: WHEEL, height: 5, at: [50, 32, -2.5], turn: [90, 0, 0], colour: '#22262e' },
    { is: 'cylinder', at: [-50, 32, 0], size: [8, 9], turn: [90, 0, 0], colour: '#9aa3b2' },
    { is: 'cylinder', at: [50, 32, 0], size: [8, 9], turn: [90, 0, 0], colour: '#9aa3b2' },
    { is: 'rod', from: [-6, 30, 0], to: [-18, 74, 0], width: 5, colour: '#e2542b' },
    { is: 'rod', from: [-16, 67, 0], to: [32, 70, 0], width: 5, colour: '#e2542b' },
    { is: 'rod', from: [-6, 30, 0], to: [32, 64, 0], width: 5, colour: '#e2542b' },
    { is: 'rod', from: [-6, 30, 0], to: [-50, 32, 0], width: 4, colour: '#e2542b' },
    { is: 'rod', from: [-50, 32, 0], to: [-16, 67, 0], width: 4, colour: '#e2542b' },
    { is: 'rod', from: [30, 76, 0], to: [50, 32, 0], width: 4, colour: '#e2542b' },
    { is: 'rod', from: [30, 76, 0], to: [27, 88, 0], width: 4, colour: '#9aa3b2' },
    { is: 'rod', from: [27, 88, -14], to: [27, 88, 14], width: 4, colour: '#22262e' },
    { is: 'box', at: [-20, 77, 0], size: [24, 5, 11], colour: '#22262e' },
    { is: 'cone', at: [-6, 30, 6], size: [14, 4], turn: [90, 0, 0], colour: '#9aa3b2' },
  ],
}
