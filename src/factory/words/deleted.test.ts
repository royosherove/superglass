import { describe, expect, it } from 'vitest'
import { deletedSays, loopDeletedSays } from './deleted'

describe('what Delete says went, in the simple UI', () => {
  it('says the five forms, with Undo’s key and without one: one shape by its name, a shape with its connectors, several shapes, shapes and connectors, connectors alone; “it” for one thing; a shape with no name is “a shape”, and a long name is cut', () => {
    const KEY = '⌘Z'
    expect(deletedSays({ name: 'Dreaming', shapes: 1, connectors: 0 }, KEY)).toBe('Deleted Dreaming. ⌘Z brings it back.')
    expect(deletedSays({ name: 'Dreaming', shapes: 1, connectors: 2 }, KEY)).toBe('Deleted Dreaming and 2 connectors. ⌘Z brings them back.')
    expect(deletedSays({ shapes: 3, connectors: 0 }, KEY)).toBe('Deleted 3 shapes. ⌘Z brings them back.')
    expect(deletedSays({ shapes: 3, connectors: 4 }, KEY)).toBe('Deleted 3 shapes and 4 connectors. ⌘Z brings them back.')
    expect(deletedSays({ shapes: 0, connectors: 2 }, KEY)).toBe('Deleted 2 connectors. ⌘Z brings them back.')
    expect(deletedSays({ shapes: 0, connectors: 1 }, KEY)).toBe('Deleted 1 connector. ⌘Z brings it back.')
    expect(deletedSays({ name: 'Dreaming', shapes: 1, connectors: 1 }, KEY)).toBe('Deleted Dreaming and 1 connector. ⌘Z brings them back.')
    expect(deletedSays({ name: '  ', shapes: 1, connectors: 0 }, KEY)).toBe('Deleted a shape. ⌘Z brings it back.')
    expect(deletedSays({ name: 'Ticket', shapes: 1, connectors: 1, from: 'from every phase' }, KEY)).toBe('Deleted Ticket and 1 connector from every phase. ⌘Z brings them back.')
    expect(deletedSays({ shapes: 0, connectors: 1, from: 'from every phase' }, KEY)).toBe('Deleted 1 connector from every phase. ⌘Z brings it back.')
    expect(deletedSays({ shapes: 1, connectors: 0 }, undefined)).toBe('Deleted a shape. Undo brings it back.')
    expect(deletedSays({ name: 'An always-on agent that never sleeps', shapes: 1, connectors: 0 }, undefined)).toBe('Deleted An always-on agent that…. Undo brings it back.')
    expect(deletedSays({ name: 'Two\nlines', shapes: 1, connectors: 0 }, 'Ctrl+Z')).toBe('Deleted Two lines. Ctrl+Z brings it back.')
  })

  it('says the layers that went with their last thing between what went and the way back, which is then of all of it: “them”, for one shape too', () => {
    const ONE = 'The layer “People and channels” had nothing left on it and was removed.'
    expect(deletedSays({ name: 'Claude Code', shapes: 1, connectors: 2 }, '⌘Z', ONE)).toBe(`Deleted Claude Code and 2 connectors. ${ONE} ⌘Z brings them back.`)
    expect(deletedSays({ name: 'Claude Code', shapes: 1, connectors: 0 }, undefined, ONE)).toBe(`Deleted Claude Code. ${ONE} Undo brings them back.`)
    const SEVERAL = 'The layers “A” and “B” had nothing left on them and were removed.'
    expect(deletedSays({ shapes: 3, connectors: 4 }, 'Ctrl+Z', SEVERAL)).toBe(`Deleted 3 shapes and 4 connectors. ${SEVERAL} Ctrl+Z brings them back.`)
  })
})

describe('what Delete says of a picked loop', () => {
  it('says that the loop went and how it comes back, with where it went from and with Undo’s key or its name', () => {
    expect(loopDeletedSays('⌘Z')).toBe('Deleted the loop. ⌘Z brings it back.')
    expect(loopDeletedSays('Ctrl+Z', 'from every phase')).toBe('Deleted the loop from every phase. Ctrl+Z brings it back.')
    expect(loopDeletedSays(undefined)).toBe('Deleted the loop. Undo brings it back.')
  })
})
