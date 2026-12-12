// @vitest-environment jsdom
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import type { Extension } from '../../../extend/format'
import written from '../../../extend/rule/examples/gate-before-production.superglass-ext.json'
import * as text from '../../../extend/rule/text'
import { rulesInForce } from '../../../factory/advice/rulebook'
import { gapsDoc } from '../../../factory/advice/testkit'
import { useDoc } from '../../../store/docStore'
import { useUI } from '../../../store/uiStore'
import { take } from './index'

/*
 * The tab's taker of the kind "rule" (index.ts): the rule is in force, and one line tells the person what it
 * found in the open drawing. The stores are the real ones; the app's start is said to be over.
 */

vi.mock('../../../extend/start', () => ({ firstTaken: () => true }))

/** The shipped example as the shelf hands it to a taker; its content is as the kind's check reads it. */
function example(content: Record<string, unknown> = {}): Extension {
  const read = { level: 'warning', shapes: { does: ['agent'] }, reaches: { concept: ['production'] }, say: written.content.say, ...content }
  return { ...written, format: 'superglass-extension', by: 'person', made: '', changed: '', accepted: true, on: true, content: read }
}

const toasts = (): string[] => useUI.getState().toasts.map((toast) => toast.message)
const givenBack: Array<() => void> = []
const taken = (extension: Extension): void => void givenBack.push(take(extension).giveBack)

beforeEach(() => {
  useUI.setState({ toasts: [] })
  useDoc.getState().setDocument(gapsDoc())
})

afterEach(() => {
  for (const giveBack of givenBack.splice(0)) giveBack()
})

describe('a rule that is taken in by the tab', () => {
  it('is in force under the extension\'s id, with the extension\'s name as its short name', () => {
    taken(example())
    expect(rulesInForce().filter((row) => row.code === 'x-gate-before-prod').map((row) => [row.level, row.title])).toEqual([['warning', 'Gate before production']])
  })

  it('goes out of force when it is given back', () => {
    take(example()).giveBack()
    expect(rulesInForce().some((row) => row.code === 'x-gate-before-prod')).toBe(false)
  })

  it('tells the person what it flags in the open drawing, and where the rows are', () => {
    taken(example())
    expect(toasts()).toEqual(['Gate before production flags 1 shape here: Build\'s list "To fix" has it under "Worth fixing".'])
  })

  // What the checker met: the line threw on a drawing, the rule stayed in force, and "Take out" could not reach it.
  it('is not in force where its line cannot be said: nothing is left that "Take out" could not reach', () => {
    vi.spyOn(text, 'foundSaid').mockImplementationOnce(() => {
      throw new Error('The drawing could not be read.')
    })
    try {
      take(example())
    } catch {
      // The fault goes on to the shelf: the arrival line's own test holds that.
    }
    expect(rulesInForce().some((row) => row.code === 'x-gate-before-prod')).toBe(false)
  })

  it('tells the person why it flags nothing in the open drawing', () => {
    taken(example({ reaches: { concept: ['approval-gate'] } }))
    expect(toasts()).toEqual(['Gate before production flags nothing in this drawing: it looks at 1 shape, and this drawing has no Approval gate for it to reach.'])
  })
})
