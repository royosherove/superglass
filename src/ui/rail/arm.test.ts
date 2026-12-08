import { beforeEach, describe, expect, it, vi } from 'vitest'
import { registerCommands } from '../../commands/registry'
import { keepArmed, staysArmed } from '../../scene/interaction/armed'
import { useUI } from '../../store/uiStore'
import { armConcept, armedConcept, armKind, isKindArmed } from './arm'
import { chordOf, runOr } from './run'

const ui = () => useUI.getState()

beforeEach(() => {
  useUI.setState({ tool: 'select', placing: null })
})

describe('what is armed', () => {
  it('is nothing while another tool is in hand', () => {
    expect(isKindArmed('select', { kind: 'box' }, 'box')).toBe(false)
    expect(armedConcept('select', { concept: 'queue' })).toBeNull()
    expect(isKindArmed('place', null, 'box')).toBe(false)
    expect(armedConcept('place', null)).toBeNull()
  })

  it('tells a plain shape from a concept that uses the same shape, and from a picture', () => {
    expect(isKindArmed('place', { kind: 'cylinder' }, 'cylinder')).toBe(true)
    expect(isKindArmed('place', { kind: 'cylinder' }, 'box')).toBe(false)
    expect(isKindArmed('place', { kind: 'cylinder', concept: 'database' }, 'cylinder')).toBe(false)
    expect(isKindArmed('place', { kind: 'image', imageSrc: 'data:,' }, 'image')).toBe(false)
    expect(armedConcept('place', { kind: 'cylinder', concept: 'database' })).toBe('database')
    expect(armedConcept('place', { kind: 'cylinder' })).toBeNull()
  })
})

// The registry is shared by the whole file: these run before any command is registered below.
describe('without commands', () => {
  it('arms a shape through the store', () => {
    armKind('diamond')
    expect(ui().tool).toBe('place')
    expect(ui().placing).toEqual({ kind: 'diamond' })
  })

  it('arms a concept through the store', () => {
    armConcept('queue')
    expect(ui().tool).toBe('place')
    expect(ui().placing).toEqual({ concept: 'queue' })
  })

  it('keeps a shape armed when Shift was held (4.18)', () => {
    armKind('diamond', true)
    expect(ui().placing).toEqual({ kind: 'diamond', keep: true })
    armConcept('queue', true)
    expect(ui().placing).toEqual({ concept: 'queue', keep: true })
  })

  it('switches from one armed shape to another', () => {
    armKind('diamond')
    armKind('note')
    expect(ui().placing).toEqual({ kind: 'note' })
    armConcept('cache')
    expect(ui().placing).toEqual({ concept: 'cache' })
    armKind('note')
    expect(ui().placing).toEqual({ kind: 'note' })
  })

  it('goes back to one drop when a shape that is armed to stay is armed again without Shift', () => {
    armKind('diamond', true)
    armKind('diamond')
    expect(ui().tool).toBe('place')
    expect(ui().placing).toEqual({ kind: 'diamond' })
    armConcept('queue', true)
    armConcept('queue')
    expect(ui().placing).toEqual({ concept: 'queue' })
  })

  it('runs the fallback of an unknown command and knows no chord for it', () => {
    const fallback = vi.fn()
    runOr('nothing.registered', fallback)
    expect(fallback).toHaveBeenCalledTimes(1)
    expect(chordOf('nothing.registered')).toBeUndefined()
  })
})

describe('with commands', () => {
  const insertBox = vi.fn(() => useUI.getState().startPlacing({ kind: 'box' }))
  const insertQueue = vi.fn(() => useUI.getState().startPlacing({ concept: 'queue' }))

  beforeEach(() => {
    insertBox.mockClear()
    insertQueue.mockClear()
    registerCommands([
      { id: 'insert.box', title: 'Box', group: 'Insert', keys: ['B'], run: insertBox },
      { id: 'insert.concept.queue', title: 'Queue', group: 'Insert', run: insertQueue },
      { id: 'insert.ellipse', title: 'Ellipse', group: 'Insert', keys: ['O'], run: () => {}, enabled: () => false },
    ])
  })

  it('arms through the insert command', () => {
    armKind('box')
    expect(insertBox).toHaveBeenCalledTimes(1)
    expect(ui().placing).toEqual({ kind: 'box' })
    armConcept('queue')
    expect(insertQueue).toHaveBeenCalledTimes(1)
    expect(ui().placing).toEqual({ concept: 'queue' })
  })

  it('does not run the command again for the click that follows a press', () => {
    armKind('box') // pointer down
    armKind('box') // click
    expect(insertBox).toHaveBeenCalledTimes(1)
    armConcept('queue')
    armConcept('queue')
    expect(insertQueue).toHaveBeenCalledTimes(1)
  })

  it('leaves a disabled command alone instead of going around it', () => {
    armKind('ellipse')
    expect(ui().tool).toBe('select')
    expect(ui().placing).toBeNull()
  })

  it('keeps a shape armed when Shift was held: the spec says so, through the command or not', () => {
    armConcept('queue', true)
    expect(insertQueue).toHaveBeenCalledTimes(1)
    expect(ui().tool).toBe('place')
    expect(ui().placing).toEqual({ concept: 'queue', keep: true })
    armKind('box', true)
    expect(insertBox).toHaveBeenCalledTimes(1)
    expect(ui().placing).toEqual({ kind: 'box', keep: true })
  })

  it('keeps a shape that was armed already, without arming it a second time', () => {
    armConcept('queue') // armed by a plain click
    armConcept('queue', true) // then clicked again with Shift
    expect(insertQueue).toHaveBeenCalledTimes(1)
    expect(ui().placing).toEqual({ concept: 'queue', keep: true })
    // The press and the click that follows it are one Shift-click: the spec is not replaced again.
    const kept = ui().placing
    armConcept('queue', true)
    expect(ui().placing).toBe(kept)
  })

  it('arms a kept shape afresh, for one drop, when it is asked for without Shift', () => {
    armConcept('queue', true) // Shift-click: armed to stay
    armConcept('queue') // a plain press on the same tile
    expect(insertQueue).toHaveBeenCalledTimes(2)
    expect(ui().tool).toBe('place')
    expect(ui().placing).toEqual({ concept: 'queue' })
    expect(staysArmed(ui().placing)).toBe(false)
    // The click that follows that press finds it armed plainly: nothing runs a third time.
    const plain = ui().placing
    armConcept('queue')
    expect(insertQueue).toHaveBeenCalledTimes(2)
    expect(ui().placing).toBe(plain)

    armKind('box', true)
    armKind('box')
    expect(insertBox).toHaveBeenCalledTimes(2)
    expect(ui().placing).toEqual({ kind: 'box' })
  })

  it('does the same for a shape the stage keeps without the spec saying so', () => {
    armConcept('queue')
    // What a press with Shift held does on the stage's side, as for a shape dragged off its button.
    const kept = ui().placing
    expect(kept).not.toBeNull()
    if (kept) keepArmed(kept)
    expect(staysArmed(ui().placing)).toBe(true)
    armConcept('queue')
    expect(insertQueue).toHaveBeenCalledTimes(2)
    expect(ui().placing).not.toBe(kept)
    expect(staysArmed(ui().placing)).toBe(false)
  })

  it('leaves a kept shape kept while its command is disabled', () => {
    useUI.setState({ tool: 'place', placing: { kind: 'ellipse', keep: true } })
    armKind('ellipse')
    expect(ui().placing).toEqual({ kind: 'ellipse', keep: true })
  })

  it('arms a shape plainly again once Shift is let go, and never keeps what did not get armed', () => {
    armKind('box', true)
    armConcept('queue')
    expect(ui().placing).toEqual({ concept: 'queue' })
    // A disabled command arms nothing: the shape that was in hand before is not kept in its place.
    armKind('ellipse', true)
    expect(ui().placing).toEqual({ concept: 'queue' })
  })

  it('reads the chord for tooltips from the registry', () => {
    expect(chordOf('insert.box')).toBe('B')
    expect(chordOf('insert.concept.queue')).toBeUndefined()
  })

  it('does not use the fallback once the command exists', () => {
    const fallback = vi.fn()
    runOr('insert.box', fallback)
    expect(fallback).not.toHaveBeenCalled()
    expect(insertBox).toHaveBeenCalledTimes(1)
  })
})
