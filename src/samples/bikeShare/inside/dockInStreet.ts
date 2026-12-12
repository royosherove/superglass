import type { ContentBuilder } from '../../builder'
import { addPart, addRunning, addSheet, goes } from './deployment'

/** West to east (x): how far the parts stand from the dock in the middle, and how far from it a line turns. */
const X = { parts: 420, lane: 180 } as const

/** How far north and how far south of the dock the parts stand. */
const ROW = 100

/**
 * Inside a dock in the street: in the middle the controller board that runs the dock's program; west of it,
 * one under the other, the keypad and the tag reader that the program reads; east of it the lock motors that
 * it drives and the mobile modem that it reports by. Each line meets the dock beside the other of its side
 * and turns between the board and its part: its one written bend is on the row of the part.
 */
export function addInsideDock(d: ContentBuilder): void {
  addSheet(d)
  addPart(d, 'keypad', 'Keypad', [-X.parts, -ROW])
  addPart(d, 'tag_reader', 'Tag reader', [-X.parts, ROW])
  addRunning(d, ['board', 'Controller board', 'ARM, Linux'], 'dock', [0, 0])
  addPart(d, 'lock_motors', 'Lock motors', [X.parts, -ROW])
  addPart(d, 'mobile_modem', 'Mobile modem', [X.parts, ROW])

  d.link('keypad', 'dock', { ...goes('serial'), from: 'e', to: 'w', toOffset: -0.5, via: [[-X.lane, -ROW]] })
  d.link('tag_reader', 'dock', { ...goes('serial'), from: 'e', to: 'w', toOffset: 0.5, via: [[-X.lane, ROW]] })
  d.link('dock', 'lock_motors', { ...goes('GPIO'), from: 'e', fromOffset: -0.5, to: 'w', via: [[X.lane, -ROW]] })
  d.link('dock', 'mobile_modem', { ...goes('HTTPS'), from: 'e', fromOffset: 0.5, to: 'w', via: [[X.lane, ROW]] })
}
