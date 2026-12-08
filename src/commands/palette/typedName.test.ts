import { afterAll, afterEach, beforeAll, describe, expect, it } from 'vitest'
import { useUI } from '../../store/uiStore'
import { forgetCommandMeta, splitDefs } from '../meta'
import { registerCommands, unregisterCommands } from '../registry'
import { nameTypedFor, runWithName } from './typedName'

/* The name the list of commands carries to a dialog, on two made-up commands: one opens a dialog, one opens none. */

const ASKS = 'test.asksForAName'
const ASKS_NOTHING = 'test.asksNothing'

beforeAll(() => {
  registerCommands(
    splitDefs([
      { id: ASKS, title: 'Ask for a name', group: 'Tools', run: () => useUI.getState().openDialog('connectTo') },
      { id: ASKS_NOTHING, title: 'Ask nothing', group: 'Tools', run: () => {} },
    ]),
  )
})

afterAll(() => {
  unregisterCommands([ASKS, ASKS_NOTHING])
  forgetCommandMeta([ASKS, ASKS_NOTHING])
})

afterEach(() => {
  useUI.getState().openDialog(null)
})

describe('a name typed in the list of commands after the words of a command', () => {
  it('is what the dialog that command opens begins with, however often it is asked, and no other dialog’s', () => {
    runWithName(ASKS, 'reviewer')
    expect(useUI.getState().dialog).toBe('connectTo')
    expect([nameTypedFor('connectTo'), nameTypedFor('connectTo'), nameTypedFor('shapeByName')]).toEqual(['reviewer', 'reviewer', ''])
  })

  it('is gone when that dialog closes: opened again, it begins empty', () => {
    runWithName(ASKS, 'reviewer')
    useUI.getState().openDialog(null)
    useUI.getState().openDialog('connectTo')
    expect(nameTypedFor('connectTo')).toBe('')
  })

  it('is gone when another dialog takes its place', () => {
    runWithName(ASKS, 'reviewer')
    useUI.getState().openDialog('shapeByName')
    useUI.getState().openDialog('connectTo')
    expect(nameTypedFor('connectTo')).toBe('')
  })

  it('is kept for nothing where the command opens no dialog', () => {
    runWithName(ASKS_NOTHING, 'reviewer')
    useUI.getState().openDialog('connectTo')
    expect(nameTypedFor('connectTo')).toBe('')
  })
})
