// @vitest-environment jsdom
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import type { Fix } from '../../factory/advice'
import { useRun } from '../../factory'
import { createDocument } from '../../model/defaults'
import { BUILT_IN_SCENARIOS } from '../../model/factory'
import type { ScenarioChange } from '../../model/types'
import { useDoc } from '../../store/docStore'
import { useUI } from '../../store/uiStore'
import { registerPlayInHand, registerWhatIfActions, takePlayInHand, WHAT_IFS_NOT_READY, whatIfActions } from './whatIfActions'
import type { WhatIfActions, WhatIfActionsHandedIn } from './whatIfActions'

/*
 * One action for two views (ai-factory-toc.md, T9.7 and T9.8, item 9). Until Simulate hands its session's own in,
 * every action says why in a toast and changes nothing; from then on both views call what was handed in.
 */

const said = (): string[] => useUI.getState().toasts.map((toast) => toast.message)
const clearToasts = (): void => {
  for (const toast of useUI.getState().toasts) useUI.getState().dismissToast(toast.id)
}

const SOME_FIX: Fix = { id: 'some', label: 'Some fix', say: 'Does something.', apply: () => ({ nodes: [], edges: [] }) }

/** The three optional actions (an empty what-if, a what-if's name, its copy), held by their own tests below. */
const THREE = ['newWhatIf', 'nameWhatIf', 'copyWhatIf'] as const

/** The fourth optional action: the × beside each change of a what-if. Held by its own tests below. */
const DROP_CHANGE = 'dropWhatIfChange' as const

/** The eleven of T9.7: what a view hands in. The twelfth, `dropOwnChanges`, the three and the × of a change are held by their own tests below. */
type Eleven = Omit<WhatIfActions, 'dropOwnChanges' | (typeof THREE)[number] | typeof DROP_CHANGE>

/** Every one of the eleven, called once: the name of each with what it answered. */
async function callAll(actions: Eleven): Promise<Record<keyof Eleven, unknown>> {
  return {
    tryChanges: actions.tryChanges([{ target: { node: 'reviewer' }, set: { workers: 2 } }], { name: 'One more', play: 'oneMore', alone: true }),
    tryTrials: await actions.tryTrials([{ name: 'Works all hours', changes: [], play: null }]),
    putOnStage: actions.putOnStage(null),
    stepWhatIf: actions.stepWhatIf(1),
    dropWhatIf: actions.dropWhatIf('w1'),
    adoptWhatIf: actions.adoptWhatIf('w1'),
    keepWhatIf: actions.keepWhatIf('w1'),
    dropOwnChange: actions.dropOwnChange(0),
    sendStream: actions.sendStream(),
    selectStation: actions.selectStation('reviewer'),
    applyFix: actions.applyFix(SOME_FIX, 'reviewer'),
  }
}

const NAMES: Array<keyof Eleven> = [
  'tryChanges',
  'tryTrials',
  'putOnStage',
  'stepWhatIf',
  'dropWhatIf',
  'adoptWhatIf',
  'keepWhatIf',
  'dropOwnChange',
  'sendStream',
  'selectStation',
  'applyFix',
]

beforeEach(clearToasts)
afterEach(clearToasts)

describe('before Simulate has handed its actions in', () => {
  it('has the eleven actions of T9.7, the twelfth that takes a keep back, the three more and the × of a change, and each says why in a toast and does nothing else', async () => {
    const actions = whatIfActions()
    expect(Object.keys(actions).sort()).toEqual([...NAMES, 'dropOwnChanges', ...THREE, DROP_CHANGE].sort())
    const doc = useDoc.getState().doc
    const { whatIf, run } = useRun.getState()
    const selection = useUI.getState().selection
    for (const name of NAMES) {
      clearToasts()
      const answers = await callAll({ ...QUIET, [name]: actions[name] } as Eleven)
      expect(said(), name).toEqual([WHAT_IFS_NOT_READY])
      // No shape is selected; nothing else has anything to answer.
      expect(answers[name], name).toBe(name === 'selectStation' ? false : undefined)
    }
    // The twelfth, which is the shell's own once the eleven are handed in, says the same and answers false.
    clearToasts()
    expect(actions.dropOwnChanges(1)).toBe(false)
    expect(said()).toEqual([WHAT_IFS_NOT_READY])
    // The three that a view may bring are there before any view has: each says the same.
    for (const name of THREE) {
      clearToasts()
      expect(name === 'newWhatIf' ? actions.newWhatIf?.() : actions[name]?.('w1', 'A name'), name).toBeUndefined()
      expect(said(), name).toEqual([WHAT_IFS_NOT_READY])
    }
    // The × beside a change of a what-if likewise.
    clearToasts()
    expect(actions.dropWhatIfChange?.('w1', 0)).toBeUndefined()
    expect(said()).toEqual([WHAT_IFS_NOT_READY])
    expect(useDoc.getState().doc).toBe(doc)
    expect(useRun.getState().whatIf).toBe(whatIf)
    expect(useRun.getState().run).toBe(run)
    expect(useUI.getState().selection).toBe(selection)
  })

  it('says it once while the sentence is still on screen, however often it is asked', async () => {
    await callAll(whatIfActions())
    expect(said()).toEqual([WHAT_IFS_NOT_READY])
    expect(WHAT_IFS_NOT_READY).toBe('What-ifs are still loading. Try again in a moment.')
  })
})

/** Actions that do nothing and say nothing: the ones a test is not about. */
const QUIET: Eleven = {
  tryChanges: () => {},
  tryTrials: async () => {},
  putOnStage: () => {},
  stepWhatIf: () => {},
  dropWhatIf: () => {},
  adoptWhatIf: () => {},
  keepWhatIf: () => {},
  dropOwnChange: () => {},
  sendStream: () => {},
  selectStation: () => true,
  applyFix: () => {},
}

describe('once the actions are handed in', () => {
  it('both views call what was handed in, with what they were asked with, and nothing is said', async () => {
    const own = Object.fromEntries(NAMES.map((name) => [name, vi.fn(QUIET[name] as () => unknown)])) as unknown as WhatIfActionsHandedIn
    const takeBack = registerWhatIfActions(own)
    try {
      // Each of the eleven is the very function that was handed in.
      for (const name of NAMES) expect(whatIfActions()[name], name).toBe(own[name])
      const answers = await callAll(whatIfActions())
      expect(said()).toEqual([])
      expect(answers.selectStation).toBe(true)
      expect(own.tryChanges).toHaveBeenCalledWith([{ target: { node: 'reviewer' }, set: { workers: 2 } }], { name: 'One more', play: 'oneMore', alone: true })
      expect(own.tryTrials).toHaveBeenCalledWith([{ name: 'Works all hours', changes: [], play: null }])
      expect(own.putOnStage).toHaveBeenCalledWith(null)
      expect(own.stepWhatIf).toHaveBeenCalledWith(1)
      expect(own.dropWhatIf).toHaveBeenCalledWith('w1')
      expect(own.adoptWhatIf).toHaveBeenCalledWith('w1')
      expect(own.keepWhatIf).toHaveBeenCalledWith('w1')
      expect(own.dropOwnChange).toHaveBeenCalledWith(0)
      expect(own.sendStream).toHaveBeenCalledWith()
      expect(own.selectStation).toHaveBeenCalledWith('reviewer')
      expect(own.applyFix).toHaveBeenCalledWith(SOME_FIX, 'reviewer')
    } finally {
      takeBack()
    }
  })

  it('taken back, they say why again; and an earlier hand’s taking back leaves a later hand’s in place', async () => {
    const first = { ...QUIET, sendStream: vi.fn() }
    const second = { ...QUIET, sendStream: vi.fn() }
    const takeFirst = registerWhatIfActions(first)
    const takeSecond = registerWhatIfActions(second)
    expect(whatIfActions().sendStream).toBe(second.sendStream)
    takeFirst()
    expect(whatIfActions().sendStream).toBe(second.sendStream)
    takeSecond()
    expect(whatIfActions().sendStream).not.toBe(second.sendStream)
    expect(whatIfActions().selectStation('reviewer')).toBe(false)
    expect(said()).toEqual([WHAT_IFS_NOT_READY])
  })
})

/*
 * A thing to try, handed from view to view: Observe's "What to try" hands Bottleneck the
 * entry of the playbook through the shell, as a Try is handed.
 */
describe('a thing to try in hand', () => {
  it('takes nothing, says nothing and answers false while no view has registered', () => {
    expect(takePlayInHand('oneMore')).toBe(false)
    expect(said()).toEqual([])
  })

  it('hands the id to what was registered and answers true', () => {
    const take = vi.fn()
    const takeBack = registerPlayInHand(take)
    try {
      expect(takePlayInHand('startLess')).toBe(true)
      expect(take).toHaveBeenCalledTimes(1)
      expect(take).toHaveBeenCalledWith('startLess')
      expect(said()).toEqual([])
    } finally {
      takeBack()
    }
    expect(takePlayInHand('startLess')).toBe(false)
    expect(take).toHaveBeenCalledTimes(1)
  })

  it('an earlier hand’s taking back leaves a later hand’s in place', () => {
    const first = vi.fn()
    const second = vi.fn()
    const takeFirst = registerPlayInHand(first)
    const takeSecond = registerPlayInHand(second)
    takeFirst()
    expect(takePlayInHand('letGo')).toBe(true)
    expect(second).toHaveBeenCalledWith('letGo')
    expect(first).not.toHaveBeenCalled()
    takeSecond()
    expect(takePlayInHand('letGo')).toBe(false)
  })

  it('is no part of the what-ifs’ actions', () => {
    expect(Object.keys(whatIfActions())).not.toContain('takePlayInHand')
    expect(Object.keys(whatIfActions())).toHaveLength(16)
  })
})

/*
 * An empty what-if, a what-if's name and its copy: three optional actions more, with the
 * parameters Simulate's session gives them. The shell has no body of its own for them: they are there where the
 * view that registered brings them, and absent where it brings none.
 */
describe('the three optional actions: an empty what-if, a name, a copy', () => {
  it('are handed on as they were handed in, with what they were asked with, and nothing is said', () => {
    const own = { ...QUIET, newWhatIf: vi.fn(), nameWhatIf: vi.fn(), copyWhatIf: vi.fn() }
    const takeBack = registerWhatIfActions(own)
    try {
      const actions = whatIfActions()
      for (const name of THREE) expect(actions[name], name).toBe(own[name])
      actions.newWhatIf?.()
      actions.nameWhatIf?.('w1', 'Six reviewers')
      actions.copyWhatIf?.('w1')
      expect(own.newWhatIf).toHaveBeenCalledWith()
      expect(own.nameWhatIf).toHaveBeenCalledWith('w1', 'Six reviewers')
      expect(own.copyWhatIf).toHaveBeenCalledWith('w1')
      expect(said()).toEqual([])
      // The twelfth is still the shell's own beside them.
      expect(Object.keys(actions).sort()).toEqual([...NAMES, 'dropOwnChanges', ...THREE].sort())
    } finally {
      takeBack()
    }
  })

  it('are absent where the view that registered brings none: who offers one asks first, and nothing is said', () => {
    const takeBack = registerWhatIfActions(QUIET)
    try {
      const actions = whatIfActions()
      for (const name of THREE) expect(actions[name], name).toBeUndefined()
      expect(actions.newWhatIf?.()).toBeUndefined()
      expect(said()).toEqual([])
    } finally {
      takeBack()
    }
  })

  it('a view may bring one of them alone', () => {
    const copyWhatIf = vi.fn()
    const takeBack = registerWhatIfActions({ ...QUIET, copyWhatIf })
    try {
      expect(whatIfActions().copyWhatIf).toBe(copyWhatIf)
      expect(whatIfActions().newWhatIf).toBeUndefined()
      expect(whatIfActions().nameWhatIf).toBeUndefined()
    } finally {
      takeBack()
    }
  })
})

/*
 * The × beside each change of a what-if (ai-factory-toc.md, T3.4): one optional action
 * more, with the parameters Simulate's session gives its own (`dropChange(id, index)`). The shell has no body of
 * its own for it. That Simulate hands its session's in is held in whatIfActions.handedIn.test.ts.
 */
describe('the optional action that takes one change out of a what-if', () => {
  it('is handed on as it was handed in, with the what-if and the index it was asked with, and nothing is said', () => {
    const own = { ...QUIET, dropWhatIfChange: vi.fn() }
    const takeBack = registerWhatIfActions(own)
    try {
      const actions = whatIfActions()
      expect(actions.dropWhatIfChange).toBe(own.dropWhatIfChange)
      expect(actions.dropWhatIfChange?.('w2', 1)).toBeUndefined()
      expect(own.dropWhatIfChange).toHaveBeenCalledExactlyOnceWith('w2', 1)
      expect(said()).toEqual([])
      // Beside it the twelfth is the shell's own, and the three are absent: the view brought none of them.
      expect(Object.keys(actions).sort()).toEqual([...NAMES, 'dropOwnChanges', DROP_CHANGE].sort())
    } finally {
      takeBack()
    }
  })

  it('is absent where the view that registered brings none: who offers it asks first, and nothing is said or changed', () => {
    const takeBack = registerWhatIfActions(QUIET)
    try {
      const doc = useDoc.getState().doc
      expect(whatIfActions().dropWhatIfChange).toBeUndefined()
      expect(whatIfActions().dropWhatIfChange?.('w2', 1)).toBeUndefined()
      expect(said()).toEqual([])
      expect(useDoc.getState().doc).toBe(doc)
    } finally {
      takeBack()
    }
  })

  it('taken back, it says why again', () => {
    const own = { ...QUIET, dropWhatIfChange: vi.fn() }
    registerWhatIfActions(own)()
    whatIfActions().dropWhatIfChange?.('w2', 1)
    expect(own.dropWhatIfChange).not.toHaveBeenCalled()
    expect(said()).toEqual([WHAT_IFS_NOT_READY])
  })
})

/*
 * "Remove the change that was kept last" is one undo step: the newest of the scenario's own
 * changes go together. Simulate's session brings no body for it in this build, so the shell's own stands behind
 * what Simulate hands in. On the real stores, with a scenario of the document's own.
 */
describe('the newest of the scenario’s own changes, dropped in one step', () => {
  const CHANGES: ScenarioChange[] = [
    { target: { node: 'a' }, set: { workers: 2 } },
    { target: { node: 'b' }, set: { workers: 3 } },
    { target: { node: 'c' }, set: { workers: 4 } },
  ]
  const docBefore = useDoc.getState().doc
  const scenarioBefore = useUI.getState().scenarioId
  let takeBack: () => void = () => {}
  let id = ''
  const own = (): ScenarioChange[] => useDoc.getState().doc.factory?.scenarios?.find((scenario) => scenario.id === id)?.changes ?? []

  beforeEach(() => {
    // Simulate's eleven, with no `dropOwnChanges` among them, as its index hands them in.
    takeBack = registerWhatIfActions(QUIET)
    useDoc.setState({ doc: createDocument() })
    id = useDoc.getState().duplicateScenario(BUILT_IN_SCENARIOS[0].id) ?? ''
    useDoc.getState().updateScenario(id, { changes: structuredClone(CHANGES) })
    useUI.setState({ scenarioId: id })
  })

  afterEach(() => {
    takeBack()
    useDoc.setState({ doc: docBefore })
    useUI.setState({ scenarioId: scenarioBefore })
  })

  it('a view that brings its own body for it is handed on as it is', () => {
    const own = { ...QUIET, dropOwnChanges: vi.fn(() => true) }
    const back = registerWhatIfActions(own)
    try {
      expect(whatIfActions()).toBe(own)
      expect(whatIfActions().dropOwnChanges(2)).toBe(true)
      expect(own.dropOwnChanges).toHaveBeenCalledWith(2)
    } finally {
      back()
    }
  })

  it('is the same object for as long as the registration stands, with the eleven as they were handed in', () => {
    const actions = whatIfActions()
    expect(whatIfActions()).toBe(actions)
    expect(actions.dropOwnChange).toBe(QUIET.dropOwnChange)
    expect(Object.keys(actions)).toHaveLength(12)
  })

  it('drops the newest two, and one undo brings both back', () => {
    expect(own()).toEqual(CHANGES)
    expect(whatIfActions().dropOwnChanges(2)).toBe(true)
    expect(own()).toEqual(CHANGES.slice(0, 1))
    useDoc.getState().undo()
    expect(own()).toEqual(CHANGES)
    expect(said()).toEqual([])
  })

  it('drops all of them when asked for as many as there are', () => {
    expect(whatIfActions().dropOwnChanges(3)).toBe(true)
    expect(own()).toEqual([])
  })

  it('answers false and changes nothing where there are fewer, and for a count that is no whole number from 1 up', () => {
    const doc = useDoc.getState().doc
    for (const count of [4, 0, -1, 1.5, Number.NaN, Number.POSITIVE_INFINITY]) {
      expect(whatIfActions().dropOwnChanges(count), String(count)).toBe(false)
      expect(useDoc.getState().doc, String(count)).toBe(doc)
    }
    // A built-in scenario has no changes of its own.
    useUI.setState({ scenarioId: BUILT_IN_SCENARIOS[0].id })
    expect(whatIfActions().dropOwnChanges(1)).toBe(false)
    expect(useDoc.getState().doc).toBe(doc)
  })
})
