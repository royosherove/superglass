// @vitest-environment jsdom
import { afterEach, beforeEach, describe, expect, it } from 'vitest'
import { intendedWords } from '../../../../factory/advice'
import { gapsDoc } from '../../../../factory/advice/testkit'
import { FACTORY_LIMITS } from '../../../../model/validate'
import { useDoc } from '../../../../store/docStore'
import { useUI } from '../../../../store/uiStore'
import { AboutSection } from './AboutSection'
import { resetFolds } from './fieldParts'
import { forgetNewFacts } from './newFacts'
import { click, enter, key, leave, mount, prepare, type, undoSteps, unmountAll } from './testkit'

/**
 * "About it" (docs/design/ai-factory-build.md, 3.4): what is said about shapes and not used in a run, on the
 * real document store.
 */

let host: HTMLElement
const show = (...nodeIds: string[]) => {
  host = mount(<AboutSection nodeIds={nodeIds} />)
}
const open = () => click(host.querySelector('[data-build-fold="shape-about"] .bf-fold__toggle')!)
const facts = (id: string) => useDoc.getState().doc.nodes[id].factory?.facts
const labels = () => [...host.querySelectorAll('.k-field__label')].map((el) => el.textContent)
const fieldOf = (label: string) => {
  const found = [...host.querySelectorAll('.k-field')].find((each) => each.querySelector('.k-field__label')?.textContent === label)
  if (!found) throw new Error(`No row "${label}" among ${labels().join(', ')}`)
  return found
}
const text = (label: string) => fieldOf(label).querySelector<HTMLInputElement | HTMLTextAreaElement>('input, textarea')!
const status = (words: string) => [...fieldOf('Status').querySelectorAll<HTMLElement>('[role="radio"]')].find((el) => el.textContent === words)!
const chosen = () => fieldOf('Status').querySelector('[role="radio"][aria-checked="true"]')?.textContent ?? null
const button = (words: string) => [...host.querySelectorAll('button')].find((each) => each.textContent === words)!

beforeEach(() => {
  prepare()
  resetFolds()
  forgetNewFacts()
  useUI.setState({ appMode: 'factory', factoryView: 'build', selection: { nodeIds: [], edgeIds: [] } })
  useDoc.getState().setDocument(gapsDoc())
})
afterEach(unmountAll)

describe('About it', () => {
  it('is folded, and says that none of it is used in a run', () => {
    show('coder')
    const toggle = host.querySelector('.bf-fold__toggle')!
    expect(toggle.textContent).toBe('About it')
    expect(toggle.getAttribute('aria-expanded')).toBe('false')
    expect(host.textContent).toContain('Not used in a run.')
    expect(labels()).toEqual([])
  })

  it('has the status, the facts of that kind of shape, and notes', () => {
    show('coder')
    open()
    expect(labels()).toEqual(['Stands for', 'Status', 'Model', 'Harness', 'Tools', 'Memory', 'Instructions', 'Limits', 'Owner', 'Notes'])
    expect([...fieldOf('Status').querySelectorAll('[role="radio"]')].map((el) => el.textContent)).toEqual(['Built', 'Planned', 'Someone else’s'])
    unmountAll()
    show('unit')
    expect(labels()).toEqual(['Stands for', 'Status', 'Runs', 'Editable', 'Notes'])
  })

  it('has a row for where a human step is tracked and one for who holds it, and a holder that was typed as a fact of the person’s own stands in its row', () => {
    const step = useDoc.getState().addNode({ concept: 'human-step', label: 'Ring the night desk', layerId: useDoc.getState().doc.layers[0].id })
    useDoc.getState().updateNode(step, { factory: { facts: { owner: 'Night desk' } } })
    show(step)
    open()
    expect(labels()).toEqual(['Stands for', 'Status', 'Tracker', 'Owner', 'Notes'])
    expect(text('Owner').value).toBe('Night desk')
    expect(text('Tracker').value).toBe('')
    expect(host.querySelector('[aria-label="Remove the fact owner"]')).toBeNull()
  })

  it('has no status until the person says, stores the one chosen, and a second press takes it off', () => {
    show('coder')
    open()
    expect(chosen()).toBeNull()
    const before = undoSteps()
    click(status('Planned'))
    expect(facts('coder')).toEqual({ status: 'planned' })
    expect(chosen()).toBe('Planned')
    expect(undoSteps()).toBe(before + 1)
    click(status('Someone else’s'))
    expect(facts('coder')).toEqual({ status: 'borrowed' })
    click(status('Someone else’s'))
    expect(facts('coder')).toBeUndefined()
    expect(useDoc.getState().doc.nodes.coder.factory).toBeUndefined()
    expect(chosen()).toBeNull()
  })

  it('stores a fact when its field is left, one undo step, and takes it back when it is emptied', () => {
    show('coder')
    open()
    const before = undoSteps()
    type(text('Model'), 'Claude Sonnet')
    expect(facts('coder')).toBeUndefined()
    leave(text('Model'))
    expect(facts('coder')).toEqual({ model: 'Claude Sonnet' })
    expect(undoSteps()).toBe(before + 1)
    enter(text('Owner'), '  Platform   team ')
    expect(facts('coder')).toEqual({ model: 'Claude Sonnet', owner: 'Platform team' })
    type(text('Notes'), 'Spins up for one task.\nGone when it is merged.')
    leave(text('Notes'))
    expect(facts('coder')?.notes).toBe('Spins up for one task.\nGone when it is merged.')
    enter(text('Model'), '')
    expect(facts('coder')).toEqual({ owner: 'Platform team', notes: 'Spins up for one task.\nGone when it is merged.' })
    // What a run reads is left alone.
    expect(Object.keys(useDoc.getState().doc.nodes.coder.factory ?? {})).toEqual(['facts'])
  })

  it('holds what is said to what a file keeps', () => {
    show('coder')
    open()
    expect(text('Model').maxLength).toBe(FACTORY_LIMITS.factValue)
    enter(text('Model'), 'x'.repeat(500))
    expect(facts('coder')?.model).toHaveLength(FACTORY_LIMITS.factValue)
  })

  it('adds a fact of the person’s own, shows it as a row, and removes it', () => {
    show('coder')
    open()
    click(button('Add a fact'))
    const [name, value] = [...host.querySelectorAll<HTMLInputElement>('.bf-addfact input')]
    expect(document.activeElement).toBe(name)
    type(name, 'Runbook')
    type(value, 'wiki/agents/coder')
    key(value, 'Enter')
    expect(facts('coder')).toEqual({ Runbook: 'wiki/agents/coder' })
    expect(labels()).toContain('Runbook')
    expect(text('Runbook').value).toBe('wiki/agents/coder')
    expect(host.querySelector('.bf-addfact')).toBeNull()
    // The keyboard was in the row that is gone: it is on "Add a fact" now, not on the stage.
    expect(document.activeElement).toBe(button('Add a fact'))
    click(host.querySelector('[aria-label="Remove the fact Runbook"]')!)
    expect(facts('coder')).toBeUndefined()
    expect(labels()).not.toContain('Runbook')
  })

  it('offers no more facts than a file keeps about one shape', () => {
    const many = Object.fromEntries(Array.from({ length: FACTORY_LIMITS.facts }, (_, index) => [`fact ${index + 1}`, 'said']))
    useDoc.getState().updateNode('coder', { factory: { facts: many } })
    show('coder')
    open()
    expect(button('Add a fact').disabled).toBe(true)
    // A fact it has can still be changed, and a row of its kind is not one more than it can hold.
    enter(text('fact 3'), 'said again')
    expect(facts('coder')?.['fact 3']).toBe('said again')
    enter(text('Model'), 'Claude')
    expect(facts('coder')?.model).toBeUndefined()
    expect(Object.keys(facts('coder') ?? {})).toHaveLength(FACTORY_LIMITS.facts)
  })

  it('offers no status to a shape that holds as many facts as a file keeps, and says why', () => {
    const many = Object.fromEntries(Array.from({ length: FACTORY_LIMITS.facts }, (_, index) => [`fact ${index + 1}`, 'said']))
    useDoc.getState().updateNode('coder', { factory: { facts: many } })
    show('coder')
    open()
    const radios = () => [...fieldOf('Status').querySelectorAll<HTMLButtonElement>('[role="radio"]')]
    expect(radios().every((each) => each.disabled)).toBe(true)
    expect(fieldOf('Status').querySelector('.k-field__hint')?.textContent).toBe('It holds 24 facts, the most a shape can have. Remove one to give it a status.')
    const before = undoSteps()
    click(status('Built'))
    expect(facts('coder')?.status).toBeUndefined()
    expect(Object.keys(facts('coder') ?? {})).toHaveLength(FACTORY_LIMITS.facts)
    expect(undoSteps()).toBe(before)
    // With one of them removed there is room, and nothing more is said.
    click(host.querySelector('[aria-label="Remove the fact fact 1"]')!)
    expect(radios().some((each) => each.disabled)).toBe(false)
    expect(fieldOf('Status').querySelector('.k-field__hint')).toBeNull()
    click(status('Built'))
    expect(facts('coder')?.status).toBe('built')
    // Its status is one of the 24 now: it can be changed, and taken off again.
    expect(Object.keys(facts('coder') ?? {})).toHaveLength(FACTORY_LIMITS.facts)
    expect(radios().some((each) => each.disabled)).toBe(false)
    click(status('Planned'))
    expect(facts('coder')?.status).toBe('planned')
    click(status('Planned'))
    expect(facts('coder')?.status).toBeUndefined()
  })

  it('offers none either when one of several selected shapes has no room for it', () => {
    const many = Object.fromEntries(Array.from({ length: FACTORY_LIMITS.facts }, (_, index) => [`fact ${index + 1}`, 'said']))
    useDoc.getState().updateNode('coder', { factory: { facts: many } })
    show('coder', 'unit')
    open()
    expect([...fieldOf('Status').querySelectorAll<HTMLButtonElement>('[role="radio"]')].every((each) => each.disabled)).toBe(true)
    expect(fieldOf('Status').querySelector('.k-field__hint')?.textContent).toBe('One of these holds 24 facts, the most a shape can have. Remove one to give it a status.')
    click(status('Built'))
    expect(facts('unit')).toBeUndefined()
  })

  it('shows no fact of one kind of shape as a fact of the person’s own when shapes of different kinds are selected', () => {
    useDoc.getState().updateNode('coder', { factory: { facts: { model: 'Claude', harness: 'Claude Code', owner: 'Platform', Runbook: 'wiki/agents' } } })
    show('coder', 'unit')
    open()
    // An agent's "Model" is no row beside a check; what the person added is, and reads "Mixed".
    expect(labels()).toEqual(['Stands for', 'Status', 'Notes', 'Runbook'])
    expect(host.querySelector('[aria-label="Remove the fact model"]')).toBeNull()
    expect(text('Runbook').placeholder).toBe('Mixed')
    // With the agent alone they are its rows, under their names.
    unmountAll()
    show('coder')
    expect(labels()).toEqual(['Stands for', 'Status', 'Model', 'Harness', 'Tools', 'Memory', 'Instructions', 'Limits', 'Owner', 'Notes', 'Runbook'])
    expect(text('Model').value).toBe('Claude')
  })

  it('refuses the name of a row of that kind of shape whatever its capitals, and says why a name is kept', () => {
    show('coder')
    open()
    click(button('Add a fact'))
    const [name, value] = [...host.querySelectorAll<HTMLInputElement>('.bf-addfact input')]
    type(value, 'someone')
    for (const taken of ['Model', 'OWNER', 'Status', 'notes']) {
      type(name, taken)
      expect(host.textContent).toContain('It already has a fact of that name.')
      expect(button('Add').disabled).toBe(true)
    }
    type(name, 'intended.badEndsHere')
    expect(host.textContent).toContain('A name that starts with “intended.” is kept for what was marked as intended.')
    expect(button('Add').disabled).toBe(true)
    key(value, 'Enter')
    expect(facts('coder')).toBeUndefined()
  })

  it('still shows a fact that was stored under a name like a row\'s before such names were refused, so that it can be removed', () => {
    useDoc.getState().updateNode('coder', { factory: { facts: { model: 'Claude', Model: 'an older note' } } })
    show('coder')
    open()
    expect(labels().filter((label) => label === 'Model')).toHaveLength(2)
    click(host.querySelector('[aria-label="Remove the fact Model"]')!)
    expect(facts('coder')).toEqual({ model: 'Claude' })
  })

  it('gives up the row of a new fact on Esc when nothing is typed in it, and keeps it when something is', () => {
    show('coder')
    open()
    click(button('Add a fact'))
    const [name] = [...host.querySelectorAll<HTMLInputElement>('.bf-addfact input')]
    type(name, 'Runbook')
    key(name, 'Escape')
    expect(host.querySelector('.bf-addfact')).not.toBeNull()
    type(name, '')
    key(name, 'Escape')
    expect(host.querySelector('.bf-addfact')).toBeNull()
    expect(button('Add a fact')).toBeDefined()
    expect(facts('coder')).toBeUndefined()
  })

  it('refuses a name the shape already has a fact for', () => {
    show('coder')
    open()
    click(button('Add a fact'))
    const [name, value] = [...host.querySelectorAll<HTMLInputElement>('.bf-addfact input')]
    type(name, 'owner')
    type(value, 'someone')
    expect(host.textContent).toContain('It already has a fact of that name.')
    expect(button('Add').disabled).toBe(true)
    key(value, 'Enter')
    expect(facts('coder')).toBeUndefined()
  })

  it('shows one chip for each thing marked as intended, and its × takes the mark off in one undo step', () => {
    useDoc.getState().updateNode('rag', { factory: { facts: { owner: 'Data', 'intended.storeNeverRead': 'yes', 'intended.badEndsHere': 'yes' } } })
    show('rag')
    open()
    const chips = () => [...host.querySelectorAll('.bf-chip > span')].map((el) => el.textContent)
    expect(chips()).toEqual([intendedWords('storeNeverRead'), intendedWords('badEndsHere')])
    expect(chips().every((words) => words?.startsWith('Intended: '))).toBe(true)
    // A mark is not a fact of the person's own: it has no row.
    expect(labels()).not.toContain('intended.storeNeverRead')
    const before = undoSteps()
    click(host.querySelector('.bf-chip button')!)
    expect(facts('rag')).toEqual({ owner: 'Data', 'intended.badEndsHere': 'yes' })
    expect(chips()).toEqual([intendedWords('badEndsHere')])
    expect(undoSteps()).toBe(before + 1)
  })

  it('says a fact to every selected shape in one undo step, and reads "Mixed" where they differ', () => {
    useDoc.getState().updateNode('unit', { factory: { facts: { runs: 'on every push', status: 'built' } } })
    useDoc.getState().updateNode('evals', { factory: { facts: { runs: 'every night', 'intended.badEndsHere': 'yes' } } })
    show('unit', 'evals')
    open()
    expect(text('Runs').value).toBe('')
    expect(text('Runs').placeholder).toBe('Mixed')
    expect(chosen()).toBeNull()
    // Leaving a field that reads "Mixed" untouched changes nothing.
    type(text('Runs'), '')
    leave(text('Runs'))
    expect(facts('unit')?.runs).toBe('on every push')
    const before = undoSteps()
    enter(text('Runs'), 'on a pull request')
    expect(facts('unit')?.runs).toBe('on a pull request')
    expect(facts('evals')?.runs).toBe('on a pull request')
    expect(undoSteps()).toBe(before + 1)
    click(status('Planned'))
    expect([facts('unit')?.status, facts('evals')?.status]).toEqual(['planned', 'planned'])
    click(host.querySelector('.bf-chip button')!)
    expect(facts('evals')).toEqual({ runs: 'on a pull request', status: 'planned' })
  })

  it('on a slot leaves what it needs and how many to the part "What it needs": those facts have no row here; what the slot is and every other fact have theirs', () => {
    useDoc.getState().updateNode('coder', { factory: { facts: { is: 'durable-store', 'needs.egress-cost': 'none', arity: 'set', Runbook: 'wiki' } } })
    show('coder')
    open()
    expect(labels().slice(-2)).toEqual(['is', 'Runbook'])
    expect(labels()).not.toEqual(expect.arrayContaining(['needs.egress-cost']))
    expect(labels()).not.toContain('arity')
    // Nothing of the slot is lost by a fact said here.
    enter(text('Runbook'), 'wiki/stores')
    expect(facts('coder')).toEqual({ is: 'durable-store', 'needs.egress-cost': 'none', arity: 'set', Runbook: 'wiki/stores' })
  })

  it('on a shape that is no slot shows every fact as before, one named like a need too; and for a slot selected with a shape that is none', () => {
    useDoc.getState().updateNode('coder', { factory: { facts: { 'needs.egress-cost': 'none', arity: 'set' } } })
    show('coder')
    open()
    expect(labels().slice(-2)).toEqual(['needs.egress-cost', 'arity'])
    unmountAll()
    useDoc.getState().updateNode('unit', { factory: { facts: { is: 'gate-merge', 'needs.mode': 'automated' } } })
    // The fold stays as it was left: open.
    show('unit', 'coder')
    expect(labels()).toEqual(expect.arrayContaining(['is', 'needs.mode', 'needs.egress-cost', 'arity']))
  })
})
