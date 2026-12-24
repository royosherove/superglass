// @vitest-environment jsdom
import { afterEach, beforeAll, describe, expect, it, vi } from 'vitest'
import { shapeAsOf } from '../../model/phases'
import { FIXTURE_PHASES } from '../../model/phasesFixture'
import { IN_THE_YARD, YARD, yardCarriedBreaks, yardFixture } from '../../model/testing/zoneYard'
import type { ArchDocument, ID, Vec2 } from '../../model/types'
import { movesFromPhaseOn } from '../../scene/handles/laterShape'
import { useDoc } from '../../store/docStore'
import { useUI } from '../../store/uiStore'
import { endBurst } from '../burst'
import { pressPhase } from '../phaseShownTestkit'
import { runCommand } from '../registry'
import { registerAllCommands } from './index'
import { doc, resetApp, select, toasts } from './testkit'

vi.mock('../../export', async () => (await import('./standIns')).exportStandIn())
vi.mock('../../persistence', async () => (await import('./standIns')).persistenceStandIn())
vi.mock('../../scene/interaction', async () => (await import('./standIns')).interactionStandIn())

beforeAll(() => registerAllCommands())

const { today: TODAY, pilot: PILOT, scale: SCALE } = FIXTURE_PHASES
const LATER = [PILOT, SCALE]
const steps = () => useDoc.getState().past.length

/** Opens the yard in the view "Phases" with these shapes selected and that phase in hand; null: none. */
function open(phase: string | null, ids: string[]): ArchDocument {
  resetApp(yardFixture())
  useUI.setState({ appMode: 'factory', factoryView: 'phases' })
  select(ids)
  pressPhase(phase)
  endBurst()
  return doc()
}

/** How far that phase draws the yard from where it drew it in `was`. */
function yardWent(was: ArchDocument, phase: ID): Vec2 {
  const [from, to] = [was, doc()].map((drawing) => shapeAsOf(drawing, drawing.nodes[YARD], phase).position)
  return { x: to.x - from.x, z: to.z - from.z }
}

/** One Undo gives back the document of before, and Redo the one that the act left. */
function oneStepOfUndo(was: ArchDocument, told: string): void {
  expect(steps(), told).toBe(1)
  const left = doc()
  useDoc.getState().undo()
  expect(doc(), told).toBe(was)
  useDoc.getState().redo()
  expect(doc(), told).toBe(left)
}

afterEach(() => pressPhase(null))

describe('a zone moved by a command with a later phase in hand', () => {
  it.each([
    ['an arrow key', 'edit.nudge.right', [YARD]],
    ['Align', 'arrange.alignLeft', [YARD, 'n_ticket']],
    ['Space evenly', 'arrange.distributeX', ['n_ticket', YARD, 'n_review']],
  ])('%s moves the zone from that phase on and carries what the phase draws in it; earlier phases draw all of it as they did, in one step of Undo', (_name, command, ids) => {
    for (const phase of LATER) {
      const was = open(phase, ids)
      expect(movesFromPhaseOn(ids), phase).toBe(true)
      runCommand(command)
      endBurst()
      const by = yardWent(was, phase)
      expect(Math.abs(by.x) + Math.abs(by.z), phase).toBeGreaterThan(0)
      expect(yardCarriedBreaks(was, doc(), phase, by), phase).toEqual([])
      expect(toasts(), phase).toEqual([])
      oneStepOfUndo(was, phase)
    }
  })

  it('with the first phase or no phase in hand each of them writes the file as before: nothing is said of a later phase', () => {
    for (const phase of [TODAY, null]) {
      for (const [command, ids] of [['edit.nudge.right', [YARD]], ['arrange.alignLeft', [YARD, 'n_ticket']], ['arrange.distributeX', ['n_ticket', YARD, 'n_review']]] as const) {
        const was = open(phase, [...ids])
        expect(movesFromPhaseOn(ids), `${phase} ${command}`).toBe(false)
        runCommand(command)
        const went = { x: doc().nodes[YARD].position.x - was.nodes[YARD].position.x, z: doc().nodes[YARD].position.z - was.nodes[YARD].position.z }
        expect(Math.abs(went.x) + Math.abs(went.z), `${phase} ${command}`).toBeGreaterThan(0)
        for (const id of IN_THE_YARD) {
          const at = was.nodes[id].position
          expect(doc().nodes[id], `${phase} ${command} ${id}`).toEqual({ ...was.nodes[id], position: { x: at.x + went.x, z: at.z + went.z } })
        }
      }
    }
  })
})

describe('a zone sized by a command with a later phase in hand', () => {
  it('Make taller and Make the same size change the zone from that phase on, and nothing that stands in it', () => {
    for (const [command, ids, measure] of [['arrange.taller', [YARD], 'height'], ['arrange.matchSize', ['n_ticket', YARD], 'width']] as const) {
      const was = open(PILOT, [...ids])
      runCommand(command)
      endBurst()
      const told = command
      const entry = doc().nodes[YARD].later?.[0]
      expect(entry?.from, told).toBe(PILOT)
      expect(entry?.size?.[measure], told).not.toBe(was.nodes[YARD].size[measure])
      expect(doc().nodes[YARD].size, told).toEqual(was.nodes[YARD].size)
      expect(shapeAsOf(doc(), doc().nodes[YARD], TODAY), told).toBe(doc().nodes[YARD])
      for (const id of IN_THE_YARD.filter((one) => one !== YARD)) expect(doc().nodes[id], `${told} ${id}`).toBe(was.nodes[id])
      oneStepOfUndo(was, told)
    }
  })
})
