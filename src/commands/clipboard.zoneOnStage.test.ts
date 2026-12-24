// @vitest-environment jsdom
import { afterEach, describe, expect, it } from 'vitest'
import { thereIn } from '../model/phases'
import { FIXTURE_PHASES } from '../model/phasesFixture'
import type { ArchDocument, ID, NodeItem } from '../model/types'
import { useDoc } from '../store/docStore'
import { useUI } from '../store/uiStore'
import { copySelection, cutSelection, duplicateSelection } from './clipboard'
import { doc, resetApp, select } from './defs/testkit'
import { buildFragment, parseFragment, serializeFragment } from './fragment'
import { pressPhase } from './phaseShownTestkit'
import { BY_THE_FILE, HONEST_DRAWINGS, KEG, LINE, QUAY, QUAY_TAKES, quayFixture, quayOfNoPhase, quayWithoutLater, SPARE, SPENT, stageAtRest } from './zoneQuayTestkit'
import type { HonestDrawing } from './zoneQuayTestkit'

const { today: TODAY, pilot: PILOT, scale: SCALE } = FIXTURE_PHASES

/** Opens that drawing with its shapes selected and that phase pressed; null: no phase. */
function open(file: ArchDocument, phase: ID | null, { lay, selected, stage }: HonestDrawing = HONEST_DRAWINGS[0]): ArchDocument {
  lay?.(file)
  resetApp(file)
  useUI.setState({ shownNodeIds: null, activeLayerId: LINE })
  select(selected)
  pressPhase(phase)
  stage?.()
  return doc()
}

const sorted = (ids: readonly ID[]): ID[] => [...ids].sort()
const copiedIn = (text: string | null): NodeItem[] => parseFragment(text!)!.nodes
const idsIn = (text: string | null): ID[] => sorted(copiedIn(text).map((shape) => shape.id))
/** The names of the shapes that the drawing has now and `was` had not: each copy bears the name of its original, which is its id. */
const arrivedSince = (was: ArchDocument): string[] => sorted(Object.values(doc().nodes).flatMap((shape) => (was.nodes[shape.id] ? [] : [shape.label])))
/** The shapes of `was` that the drawing now writes otherwise, or not at all. */
const writtenOtherwise = (was: ArchDocument): ID[] => sorted(Object.keys(was.nodes).filter((id) => JSON.stringify(doc().nodes[id]) !== JSON.stringify(was.nodes[id])))
/** The text of a copy of those shapes as the file has them, with the phase in hand. */
const textOf = (file: ArchDocument, ids: readonly ID[]): string => serializeFragment(buildFragment(file, ids, useUI.getState().activeLayerId, useDoc.getState().phaseForNew)!)

afterEach(() => {
  stageAtRest()
  pressPhase(null)
})

describe.each([PILOT, SCALE])('the quay selected alone while the later phase %s is shown', (phase) => {
  const takes = QUAY_TAKES[phase]

  it('Copy takes the quay with the shapes that the phase draws in it, and its text says each as the file has it', () => {
    const file = open(quayFixture(), phase)
    const text = copySelection()
    expect(idsIn(text)).toEqual(sorted(takes.copied))
    expect(text).toBe(textOf(file, takes.copied))
    // A copy bears no lock; all else of each shape is what the file says, with what it says of later phases.
    for (const shape of copiedIn(text)) expect({ ...shape, locked: file.nodes[shape.id].locked }, shape.id).toEqual(file.nodes[shape.id])
    expect(doc()).toBe(file)
  })

  it('Cut takes the same without the locked shape and writes every other shape as it was', () => {
    const file = open(quayFixture(), phase)
    const text = cutSelection()
    expect(idsIn(text)).toEqual(sorted(takes.cut))
    expect(text).toBe(textOf(file, takes.cut))
    expect(writtenOtherwise(file)).toEqual(sorted(takes.cut))
  })

  it('Duplicate copies what Copy takes', () => {
    const file = open(quayFixture(), phase)
    expect(duplicateSelection()).toBe(true)
    expect(arrivedSince(file)).toEqual(sorted(takes.copied))
  })
})

describe('what the phase in hand has gone and what comes in after it', () => {
  it('neither goes with the quay in a copy, a cut or a duplicate, though each stands in the quay as the phase draws it', () => {
    for (const act of [copySelection, cutSelection]) {
      open(quayFixture(), PILOT)
      const taken = idsIn(act())
      expect(taken).not.toContain(SPENT)
      expect(taken).not.toContain(SPARE)
    }
    const file = open(quayFixture(), PILOT)
    duplicateSelection()
    expect(arrivedSince(file)).not.toContain(SPENT)
    expect(arrivedSince(file)).not.toContain(SPARE)
  })
})

describe.each(HONEST_DRAWINGS)('as before, to the letter: $name', (drawing) => {
  it.each([
    ['no phase in hand', quayFixture, null],
    ['the first phase in hand', quayFixture, TODAY],
    ['a drawing without phases', quayOfNoPhase, null],
  ])('with %s Copy, Duplicate and Cut take what the places of the file say', (_told, fixture, phase) => {
    let file = open(fixture(), phase, drawing)
    const copied = BY_THE_FILE.copied(file, drawing.selected)
    expect(copySelection()).toBe(textOf(file, copied))
    expect(duplicateSelection()).toBe(true)
    expect(arrivedSince(file)).toEqual(sorted(copied))
    file = open(fixture(), phase, drawing)
    const cut = BY_THE_FILE.cut(file, drawing.selected)
    expect(cutSelection()).toBe(textOf(file, cut))
    expect(writtenOtherwise(file)).toEqual(sorted(cut))
  })
})

/** Which of Copy and Cut of the quay alone, each on the drawing that `opened` opens, holds another text than the places of the file say; none where both hold it. */
function byTheFile(opened: () => ArchDocument): string[] {
  const acts = { copied: copySelection, cut: cutSelection }
  return (['copied', 'cut'] as const).filter((act) => {
    const file = opened()
    const text = textOf(file, BY_THE_FILE[act](file, [QUAY]))
    return acts[act]() !== text
  })
}

describe('as before, to the letter: a later phase that changes no place', () => {
  it('on a drawing in which no shape says a later place or size Copy and Cut take what the places of the file say', () => {
    for (const phase of [PILOT, SCALE]) {
      expect(byTheFile(() => open(quayWithoutLater(), phase)), phase).toEqual([])
    }
  })

  it('a later phase that holds the stage and is not in hand: Copy and Cut read the places of the file, as a move of a zone does', () => {
    const held = (): ArchDocument => {
      const file = open(quayFixture(), null)
      useUI.getState().holdPhase({ phase: PILOT, ...thereIn(file, PILOT, null) })
      return file
    }
    expect(byTheFile(held)).toEqual([])
  })
})

describe('the cost of a copy of a zone under a later phase', () => {
  /** The quay with 400 more shapes in it in every phase, each of which counts how often its place is read. */
  function crowded(count: { reads: number }): ArchDocument {
    const file = quayFixture()
    for (let at = 0; at < 400; at++) {
      const shape: NodeItem = { ...file.nodes[KEG], id: `n_lot${at}`, label: `n_lot${at}` }
      const place = { x: 100 + (at % 20), z: 1950 + Math.floor(at / 20) }
      Object.defineProperty(shape, 'position', { enumerable: true, get: () => (count.reads++, place) })
      file.nodes[shape.id] = shape
    }
    return file
  }

  it('reads the place of the shapes no more than twice as often as with no phase in hand', () => {
    const count = { reads: 0 }
    const readsOfCopy = (phase: ID | null): number => {
      open(crowded(count), phase)
      count.reads = 0
      expect(idsIn(copySelection()).length).toBeGreaterThan(400)
      return count.reads
    }
    const [none, later] = [readsOfCopy(null), readsOfCopy(PILOT)]
    expect(none).toBeGreaterThanOrEqual(400)
    expect(later, `${later} reads of a place under the later phase, ${none} with no phase`).toBeLessThanOrEqual(2 * none)
  })
})
