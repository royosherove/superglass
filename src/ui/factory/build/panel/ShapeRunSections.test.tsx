// @vitest-environment jsdom
import { act } from 'react'
import { afterEach, beforeEach, describe, expect, it } from 'vitest'
import { gapsDoc } from '../../../../factory/advice/testkit'
import { factoryDoc } from '../../../../factory/engine/testkit'
import { createNode } from '../../../../model/defaults'
import { createWhatIf } from '../../../../model/factory'
import type { ArchDocument, NodeFactory } from '../../../../model/types'
import { FACTORY_LIMITS } from '../../../../model/validate'
import { useDoc } from '../../../../store/docStore'
import { useUI } from '../../../../store/uiStore'
import { resetFolds } from './fieldParts'
import { aKindOf, quickRows, useShapeReading } from './shapeRows'
import { ShapeControl, ShapeRunSections } from './ShapeRunSections'
import { choose, click, enter, entries, key, mount, prepare, type, undoSteps, unmountAll } from './testkit'

/**
 * "In a run" for shapes (docs/design/ai-factory-build.md, 3.4 and 7.5), on the real document store: which rows
 * a kind of shape shows, what an edit writes, and that each edit is one undo step for every selected shape.
 */

/** The factory with gaps, and two more agents like its Coding agent. */
function threeAgents(): ArchDocument {
  const doc = gapsDoc()
  const { layerId } = doc.nodes.coder
  const theme = doc.settings.shapeTheme
  doc.nodes.second = createNode({ id: 'second', concept: 'ephemeral-agent', layerId, theme, x: 600, z: -240, label: 'Second agent' })
  doc.nodes.third = createNode({ id: 'third', concept: 'ephemeral-agent', layerId, theme, x: 900, z: -240, label: 'Third agent' })
  return doc
}

let host: HTMLElement
const show = (...nodeIds: string[]) => {
  host = mount(<ShapeRunSections nodeIds={nodeIds} />)
}
const stored = (id: string): Partial<NodeFactory> | undefined => useDoc.getState().doc.nodes[id].factory
const root = () => host.querySelector<HTMLElement>('[data-build-run]')!
const rowEls = () => [...root().querySelectorAll<HTMLElement>('.bf-row')]
const labels = () => rowEls().map((row) => row.querySelector('.k-field__label')?.textContent)
const row = (label: string) => {
  const found = rowEls().find((each) => each.querySelector('.k-field__label')?.textContent === label)
  if (!found) throw new Error(`No row "${label}" among ${labels().join(', ')}`)
  return found
}
const field = (label: string) => row(label).querySelector<HTMLInputElement>('.bf-row__value input')!
const select = (label: string) => row(label).querySelector<HTMLElement>('.k-select')!
const isOwn = (label: string) => row(label).classList.contains('is-own')
const unit = (label: string) => row(label).querySelector('.bf-unit')?.textContent
const back = (label: string) => row(label).querySelector<HTMLButtonElement>('.bf-row__back button')
const more = () => click(host.querySelector('[data-build-fold="shape-more"] .bf-fold__toggle')!)
const everything = () => host.querySelector<HTMLButtonElement>('.bf-all')!

beforeEach(() => {
  prepare()
  resetFolds()
  useUI.setState({ appMode: 'factory', factoryView: 'build', selection: { nodeIds: [], edgeIds: [] } })
  useDoc.getState().setDocument(threeAgents())
})
afterEach(unmountAll)

describe('the rows of one shape', () => {
  it('lead with what matters for an agent, in the words of the design, all usual', () => {
    show('coder')
    expect(labels()).toEqual(['Done by', 'At once', 'Takes', 'Varies', 'Tokens', 'Costs', 'Ends as', 'Gives up after', 'Makes it flawed'])
    expect(select('Done by').textContent).toContain('An agent')
    expect(field('At once').value).toBe('1')
    expect(unit('At once')).toBe('agent')
    expect(field('Takes').value).toBe('10 min')
    expect(select('Varies').textContent).toContain('A lot')
    expect(field('Tokens').value).toBe('60,000')
    expect(field('Costs').value).toBe('$0.90')
    expect(unit('Costs')).toBe('a visit')
    expect(row('Ends as').textContent).toContain('Always done')
    expect(field('Gives up after').value).toBe('never')
    expect(rowEls().every((each) => each.classList.contains('is-usual'))).toBe(true)
    expect(everything().disabled).toBe(true)
  })

  it('lead with "Every" and "Sends" for a shape that starts work', () => {
    show('chat')
    expect(labels()).toEqual(['Every', 'Sends', 'Varies', 'Works'])
    expect(field('Every').value).toBe('30 min')
    expect(select('Sends').textContent).toContain('request')
    expect(entries(select('Varies'))).toEqual(['Like a clock', 'Roughly', 'At random'])
    expect(entries(select('Works'))).toEqual(['All hours', 'Office hours', 'Closed'])
  })

  it('lead with the time and how many at once for a store that is called', () => {
    show('rag')
    expect(labels()).toEqual(['Takes', 'At once'])
    expect(field('At once').value).toBe('no limit')
    expect(unit('At once')).toBeUndefined()
  })

  it('lead with the outcomes of a check, and say the office hours under "Works" of a person', () => {
    show('unit')
    expect(labels()).toEqual(['Done by', 'At once', 'Takes', 'Ends as', 'Gives up after', 'Catches flawed work'])
    expect([...row('Ends as').querySelectorAll('.bf-outcome__name')].map((el) => el.textContent)).toEqual(['passed', 'failed'])
    unmountAll()
    show('product')
    expect(row('Works').querySelector('.k-field__hint')?.textContent).toBe('Mon to Fri, 9 to 17')
  })

  it('say the hours the factory keeps under "Works", as they are set under "Factory" (check 9)', () => {
    show('product')
    expect(select('Works').textContent).toContain('Office hours')
    expect(row('Works').querySelector('.k-field__hint')?.textContent).toBe('Mon to Fri, 9 to 17')
    act(() => useDoc.getState().updateFactory({ office: { from: 8, to: 18, weekends: false } }))
    expect(row('Works').querySelector('.k-field__hint')?.textContent).toBe('Mon to Fri, 8 to 18')
    // The row itself is as usual as it was: the hours are the factory's, not this shape's.
    expect(isOwn('Works')).toBe(false)
    act(() => useDoc.getState().updateFactory({ office: { from: 8, to: 18, weekends: true } }))
    expect(row('Works').querySelector('.k-field__hint')?.textContent).toBe('Every day, 8 to 18')
    // A shape that works all hours says nothing under the list.
    choose(select('Works'), 'All hours')
    expect(row('Works').querySelector('.k-field__hint')).toBeNull()
    choose(select('Works'), 'Closed')
    expect(stored('product')).toEqual({ hours: 'closed' })
  })

  it('keep the rest behind "More", folded until asked for and open for the next selection', () => {
    show('coder')
    expect(host.querySelector('[data-build-fold="shape-more"] .bf-fold__toggle')?.getAttribute('aria-expanded')).toBe('false')
    more()
    expect(labels().slice(9)).toEqual([
      'Works',
      'Holds at most',
      'Waits at most',
      'Passes on in batches of',
      'Waits for every part',
      'Costs an hour',
      'Catches flawed work',
      'Crashes',
      'After a crash',
      'Sends to',
      'Turns it into',
      'In a run it',
    ])
    unmountAll()
    show('unit')
    expect(labels()).toContain('In a run it')
  })

  it('carry the mark Shift+Q looks for, with "Done by" as its first control', () => {
    show('coder')
    expect(root().hasAttribute('data-build-run')).toBe(true)
    expect(root().querySelector('button, input, [tabindex]')).toBe(select('Done by'))
  })

  it('give the keyboard back to the stage on Esc, keeping what was typed', () => {
    show('coder')
    type(field('At once'), '3')
    expect(document.activeElement).toBe(field('At once'))
    key(field('At once'), 'Escape')
    expect(document.activeElement).toBe(document.body)
    expect(stored('coder')).toEqual({ workers: 3 })
  })
})

describe('a row that is usual, then a person’s own, then usual again', () => {
  it('stores what is typed, shows it in ink with the dot, and one button takes it away again', () => {
    show('coder')
    const before = undoSteps()
    enter(field('At once'), '2')
    expect(stored('coder')).toEqual({ workers: 2 })
    expect(undoSteps()).toBe(before + 1)
    expect(isOwn('At once')).toBe(true)
    expect(unit('At once')).toBe('agents')
    expect(row('At once').querySelector('.bf-dot')).not.toBeNull()
    expect(isOwn('Takes')).toBe(false)
    expect(back('At once')?.getAttribute('aria-label')).toBe('Use the usual: 1')
    expect(everything().disabled).toBe(false)

    click(back('At once')!)
    expect(stored('coder')).toBeUndefined()
    expect(undoSteps()).toBe(before + 2)
    expect(isOwn('At once')).toBe(false)
    expect(field('At once').value).toBe('1')
    expect(back('At once')).toBeNull()
  })

  it('keeps a value a person typed although it is the usual one', () => {
    show('coder')
    enter(field('Takes'), '6m')
    enter(field('Takes'), '10 min')
    expect(stored('coder')).toEqual({ takes: 600 })
    expect(isOwn('Takes')).toBe(true)
  })

  it('makes a usual value the person’s own when it is typed again as it stands, once', () => {
    show('coder')
    const before = undoSteps()
    // Untouched, Enter is no edit.
    key(field('Takes'), 'Enter')
    expect(stored('coder')).toBeUndefined()
    // The same ten minutes, typed.
    enter(field('Takes'), '600')
    expect(stored('coder')).toEqual({ takes: 600 })
    expect(isOwn('Takes')).toBe(true)
    expect(undoSteps()).toBe(before + 1)
    enter(field('Takes'), '600 s')
    expect(undoSteps()).toBe(before + 1)
    // "1" typed over "1".
    enter(field('At once'), '1')
    expect(stored('coder')).toEqual({ takes: 600, workers: 1 })
    expect(isOwn('At once')).toBe(true)
    click(back('At once')!)
    expect(stored('coder')).toEqual({ takes: 600 })
  })

  it('keeps the keyboard and files one undo step when a held ↓ takes "At once" to "no limit"', () => {
    show('coder')
    const box = field('At once')
    const before = undoSteps()
    act(() => box.focus())
    const down = () =>
      act(() => {
        box.dispatchEvent(new KeyboardEvent('keydown', { key: 'ArrowDown', bubbles: true, cancelable: true }))
      })
    down()
    down()
    down()
    expect(field('At once')).toBe(box)
    expect(document.activeElement).toBe(box)
    expect(box.value).toBe('no limit')
    expect(unit('At once')).toBeUndefined()
    act(() => {
      box.dispatchEvent(new KeyboardEvent('keyup', { key: 'ArrowDown', bubbles: true }))
    })
    expect(useDoc.getState().inGesture()).toBe(false)
    expect(undoSteps()).toBe(before + 1)
    expect(stored('coder')).toEqual({ workers: 0 })

    // And up again from "no limit", then "never" to a number with Enter: the same boxes keep the keyboard.
    key(box, 'ArrowUp')
    expect(stored('coder')).toEqual({ workers: 1 })
    expect(document.activeElement).toBe(box)
    expect(useDoc.getState().inGesture()).toBe(false)
    const laps = field('Gives up after')
    enter(laps, '3')
    expect(field('Gives up after')).toBe(laps)
    expect(document.activeElement).toBe(laps)
    expect(unit('Gives up after')).toBe('laps')
    act(() => {
      useDoc.getState().undo()
      useDoc.getState().undo()
      useDoc.getState().undo()
    })
    expect(stored('coder')).toBeUndefined()
  })

  it('says whose usual it is', () => {
    expect(aKindOf('Reviewer')).toBe('a reviewer')
    expect(aKindOf('Ephemeral agent')).toBe('an ephemeral agent')
    expect(aKindOf('LLM gateway')).toBe('an LLM gateway')
    expect(aKindOf('CI pipeline')).toBe('a CI pipeline')
  })

  it('holds a number beyond what a file keeps to it', () => {
    show('coder')
    enter(field('At once'), '1000000')
    enter(field('Takes'), '900 days')
    enter(field('Tokens'), '99999999999')
    enter(field('Gives up after'), '5000')
    expect(stored('coder')).toEqual({ workers: FACTORY_LIMITS.workers, takes: FACTORY_LIMITS.seconds, tokens: FACTORY_LIMITS.tokens, laps: FACTORY_LIMITS.times })
  })

  it('leaves the document alone for what cannot be read', () => {
    show('coder')
    const before = undoSteps()
    for (const text of ['abc', '-4', '']) enter(field('At once'), text)
    enter(field('Takes'), 'soon')
    expect(stored('coder')).toBeUndefined()
    expect(undoSteps()).toBe(before)
  })

  it('writes a choice, a kind of work and a switch', () => {
    show('coder')
    more()
    choose(select('Varies'), 'A little')
    choose(select('Works'), 'Office hours')
    choose(select('Turns it into'), 'pull request')
    choose(select('After a crash'), 'Carries on where it was')
    click(row('Waits for every part').querySelector('input')!)
    expect(stored('coder')).toEqual({ varies: 0.3, hours: 'office', makes: 'pull-request', resumes: true, joins: true })
    expect(row('Works').querySelector('.k-field__hint')?.textContent).toBe('Mon to Fri, 9 to 17')
  })

  it('reads "Custom" for a value between the words of "Varies", with its slider behind "More"', () => {
    useDoc.getState().updateNode('coder', { factory: { varies: 0.45 } })
    show('coder')
    expect(select('Varies').textContent).toContain('Custom')
    expect(isOwn('Varies')).toBe(true)
    more()
    const sliders = rowEls().filter((each) => each.querySelector('.k-field__label')?.textContent === 'Varies')
    expect(sliders).toHaveLength(2)
    expect(sliders[1].querySelector('[role="slider"]')?.getAttribute('aria-valuenow')).toBe('0.45')
    choose(select('Varies'), 'A lot')
    expect(stored('coder')).toEqual({ varies: 0.6 })
    // The slider stays for as long as the selection is mounted, at the word's value: it can be moved on from there.
    const after = rowEls().filter((each) => each.querySelector('.k-field__label')?.textContent === 'Varies')
    expect(after).toHaveLength(2)
    expect(after[1].querySelector('[role="slider"]')?.getAttribute('aria-valuenow')).toBe('0.6')
    // For the next selection the value is a word, and there is no slider.
    unmountAll()
    show('coder')
    expect(rowEls().filter((each) => each.querySelector('.k-field__label')?.textContent === 'Varies')).toHaveLength(1)
  })

  it('puts everything back with one button, in one undo step, and leaves what is said about the shape', () => {
    useDoc.getState().updateNode('coder', { factory: { facts: { owner: 'Ops' } } })
    show('coder')
    enter(field('At once'), '4')
    enter(field('Takes'), '1h')
    const before = undoSteps()
    click(everything())
    expect(stored('coder')).toEqual({ facts: { owner: 'Ops' } })
    expect(undoSteps()).toBe(before + 1)
    expect(everything().disabled).toBe(true)
  })
})

describe('what a gate is worth (the specification, 8.4)', () => {
  const hint = (label: string) => row(label).querySelector('.k-field__hint')?.textContent

  it('shows "Makes it flawed" of an agent at its usual 10%, muted, with its hint, and an edit is one undo step', () => {
    show('coder')
    expect(labels().at(-1)).toBe('Makes it flawed')
    expect(field('Makes it flawed').value).toBe('10%')
    expect(unit('Makes it flawed')).toBe('of visits')
    expect(hint('Makes it flawed')).toBe('Share of visits that leave the work wrong without anyone knowing.')
    expect(row('Makes it flawed').classList.contains('is-usual')).toBe(true)
    expect(row('Makes it flawed').querySelector('.bf-dot')).toBeNull()

    const before = undoSteps()
    enter(field('Makes it flawed'), '25')
    expect(stored('coder')).toEqual({ flaws: 0.25 })
    expect(undoSteps()).toBe(before + 1)
    expect(field('Makes it flawed').value).toBe('25%')
    expect(isOwn('Makes it flawed')).toBe(true)
    expect(row('Makes it flawed').querySelector('.bf-dot')).not.toBeNull()
    expect(back('Makes it flawed')?.getAttribute('aria-label')).toBe('Use the usual: 10%')
    click(back('Makes it flawed')!)
    expect(stored('coder')).toBeUndefined()
    expect(field('Makes it flawed').value).toBe('10%')
    expect(isOwn('Makes it flawed')).toBe(false)
  })

  it('shows "Catches flawed work" of a reviewer at its usual 70%, muted, naming the way it says no', () => {
    const doc = threeAgents()
    doc.nodes.rev = createNode({ id: 'rev', concept: 'reviewer', layerId: doc.nodes.coder.layerId, theme: doc.settings.shapeTheme, x: 0, z: 600 })
    useDoc.getState().setDocument(doc)
    show('rev')
    expect(labels().at(-1)).toBe('Catches flawed work')
    expect(field('Catches flawed work').value).toBe('70%')
    expect(unit('Catches flawed work')).toBeUndefined()
    expect(hint('Catches flawed work')).toContain('The chance that wrong work is caught here and ends as ')
    expect(row('Catches flawed work').classList.contains('is-usual')).toBe(true)

    const before = undoSteps()
    enter(field('Catches flawed work'), '90')
    expect(stored('rev')).toEqual({ catches: 0.9 })
    expect(undoSteps()).toBe(before + 1)
    expect(isOwn('Catches flawed work')).toBe(true)
    act(() => useDoc.getState().undo())
    expect(stored('rev')).toBeUndefined()
    expect(field('Catches flawed work').value).toBe('70%')
    // A person makes nothing flawed by itself: that row waits behind "More", at 0%.
    more()
    expect(field('Makes it flawed').value).toBe('0%')
  })

  it('keeps "Catches flawed work" behind "More" for a shape that cannot say no, and says what it needs first', () => {
    show('coder')
    more()
    expect(labels().indexOf('Catches flawed work')).toBeGreaterThan(labels().indexOf('Makes it flawed'))
    expect(field('Catches flawed work').value).toBe('0%')
    expect(hint('Catches flawed work')).toBe('Give it a way to say no first: add an outcome under Ends as.')
  })
})

describe('after a what-if was written into the drawing (the specification, check 17)', () => {
  it('shows what the what-if changed as drawn now: Reviewer, 2 at once, in ink with the dot, in one undo step', () => {
    const doc = threeAgents()
    doc.nodes.rev = createNode({ id: 'rev', concept: 'reviewer', layerId: doc.nodes.coder.layerId, theme: doc.settings.shapeTheme, x: 0, z: 600 })
    useDoc.getState().setDocument(doc)
    const whatIf = createWhatIf({ name: 'A second reviewer', changes: [{ target: { node: 'rev' }, set: { workers: 2 } }] })
    const scenario = useDoc.getState().addScenario({ name: 'A working day', whatIfs: [whatIf] })
    show('rev')
    expect(field('At once').value).toBe('1')
    expect(isOwn('At once')).toBe(false)
    const before = undoSteps()
    act(() => useDoc.getState().adoptWhatIf(scenario, whatIf.id))
    expect(stored('rev')).toEqual({ workers: 2 })
    expect(undoSteps()).toBe(before + 1)
    expect(field('At once').value).toBe('2')
    expect(unit('At once')).toBe('people')
    expect(isOwn('At once')).toBe(true)
    expect(row('At once').querySelector('.bf-dot')).not.toBeNull()
  })
})

describe('a count that is not of tokens', () => {
  it('does not read "6m" or "20k": the old value stays, with no undo step; tokens still read them', () => {
    show('coder')
    const before = undoSteps()
    enter(field('At once'), '6m')
    enter(field('Gives up after'), '20k')
    expect(stored('coder')).toBeUndefined()
    expect(undoSteps()).toBe(before)
    expect(field('At once').value).toBe('1')
    enter(field('Tokens'), '20k')
    expect(stored('coder')).toEqual({ tokens: 20000 })
  })
})

describe('what Basic set and a run does not read (the specification, 2.10)', () => {
  const line = () => host.querySelector('[data-build-basic]')?.textContent ?? null

  it('says once, at the foot of the rows of one shape whose rate or delay was set in Basic, that it is not used here', () => {
    // As it was dropped: an ephemeral agent's own delay is its kind's, and nothing is said.
    expect(useDoc.getState().doc.nodes.coder.sim).toEqual({ delay: 0.7 })
    show('coder')
    expect(line()).toBeNull()
    act(() => useDoc.getState().updateNode('coder', { sim: { delay: 2 } }))
    expect(line()).toBe('Its data flow settings from Basic are not used here.')
    expect(host.querySelector('[data-build-basic]')?.classList.contains('bf-note')).toBe(true)
    // The last thing of the rows, after "More".
    expect(root().querySelector('[data-build-fold="shape-more"]')?.compareDocumentPosition(host.querySelector('[data-build-basic]')!)).toBe(Node.DOCUMENT_POSITION_FOLLOWING)
    // Set back to what its kind is given, nothing is said again.
    act(() => useDoc.getState().updateNode('coder', { sim: { delay: 0.7 } }))
    expect(line()).toBeNull()
    act(() => useDoc.getState().updateNode('coder', { sim: { rate: 3 } }))
    expect(line()).toBe('Its data flow settings from Basic are not used here.')
  })

  it('says it of a shape with no kind of its own whose rate was set, and not of several shapes', () => {
    const doc = threeAgents()
    doc.nodes.plain = createNode({ id: 'plain', kind: 'box', layerId: doc.nodes.coder.layerId, x: 0, z: 900, label: 'A box', sim: { rate: 1.2 } })
    doc.nodes.second.sim = { ...doc.nodes.second.sim, delay: 5 }
    useDoc.getState().setDocument(doc)
    show('plain')
    expect(line()).toBe('Its data flow settings from Basic are not used here.')
    unmountAll()
    show('second')
    expect(line()).toBe('Its data flow settings from Basic are not used here.')
    unmountAll()
    show('second', 'third')
    expect(line()).toBeNull()
    // The role and the routing of Basic's data flow are no rate and no delay: nothing is said of them.
    unmountAll()
    act(() => useDoc.getState().updateNode('third', { sim: { role: 'source', routing: 'all' } }))
    show('third')
    expect(line()).toBeNull()
  })
})

describe('a control stays the one it is while it is in hand (the second check)', () => {
  const keyDown = (el: Element, name: string) =>
    act(() => {
      el.dispatchEvent(new KeyboardEvent('keydown', { key: name, bubbles: true, cancelable: true }))
    })
  const keyUp = (el: Element, name: string) =>
    act(() => {
      el.dispatchEvent(new KeyboardEvent('keyup', { key: name, bubbles: true, cancelable: true }))
    })
  const withQueue = () => {
    const doc = threeAgents()
    doc.nodes.queue = createNode({ id: 'queue', concept: 'work-queue', layerId: doc.nodes.coder.layerId, theme: doc.settings.shapeTheme, x: 0, z: 600 })
    useDoc.getState().setDocument(doc)
  }

  it('keeps the slider of "Varies" when a held → brings it to one of the words: one undo step, and it moves on past the word', () => {
    useDoc.getState().updateNode('coder', { factory: { varies: 0.45 } })
    show('coder')
    more()
    const slider = () => root().querySelector<HTMLElement>('[data-build-row="varies:share"] [role="slider"]')
    const thumb = slider()!
    const before = undoSteps()
    act(() => thumb.focus())
    keyDown(thumb, 'ArrowRight')
    keyDown(thumb, 'ArrowRight')
    keyDown(thumb, 'ArrowRight')
    // 60% is "A lot": the row is still there, the same control, with the keyboard, and the key is still down.
    expect(stored('coder')).toEqual({ varies: 0.6 })
    expect(select('Varies').textContent).toContain('A lot')
    expect(slider()).toBe(thumb)
    expect(document.activeElement).toBe(thumb)
    expect(useDoc.getState().inGesture()).toBe(true)
    keyDown(thumb, 'ArrowRight')
    expect(stored('coder')).toEqual({ varies: 0.65 })
    keyUp(thumb, 'ArrowRight')
    expect(useDoc.getState().inGesture()).toBe(false)
    expect(undoSteps()).toBe(before + 1)
    // What follows is a step of its own, and each can be taken back.
    enter(field('At once'), '3')
    expect(undoSteps()).toBe(before + 2)
    act(() => useDoc.getState().undo())
    act(() => useDoc.getState().undo())
    expect(stored('coder')).toEqual({ varies: 0.45 })
  })

  it('keeps a row behind "More" where it is when the value typed into it makes it a row that leads', () => {
    withQueue()
    show('queue')
    expect(labels()).toEqual(['Holds at most', 'Waits at most'])
    more()
    const at = { ...useDoc.getState().doc.nodes.queue.position }
    const box = field('Holds each for')
    const fold = () => root().querySelector('[data-build-fold="shape-more"]')!
    expect(fold().contains(box)).toBe(true)
    enter(box, '5 min')
    expect(stored('queue')).toEqual({ takes: 300 })
    // A waiting place that holds each piece for a time leads with that row; this one is in hand and stays.
    expect(field('Holds each for')).toBe(box)
    expect(fold().contains(box)).toBe(true)
    expect(document.activeElement).toBe(box)
    expect(box.value).toBe('5 min')
    // For the next selection it leads.
    unmountAll()
    show('queue')
    expect(labels().slice(0, 3)).toEqual(['Holds each for', 'Holds at most', 'Waits at most'])
    expect(fold().contains(field('Holds each for'))).toBe(false)
    expect(useDoc.getState().doc.nodes.queue.position).toEqual(at)
  })

  it('keeps the keyboard in such a row through a held ↑: one undo step, and no key reaches the stage', () => {
    withQueue()
    show('queue')
    more()
    const box = field('Holds each for')
    const before = undoSteps()
    let escaped = 0
    const count = (event: KeyboardEvent) => {
      if (event.key === 'ArrowUp') escaped += 1
    }
    document.addEventListener('keydown', count)
    act(() => box.focus())
    for (let press = 0; press < 5; press++) keyDown(box, 'ArrowUp')
    document.removeEventListener('keydown', count)
    expect(field('Holds each for')).toBe(box)
    expect(document.activeElement).toBe(box)
    expect(useDoc.getState().inGesture()).toBe(true)
    expect(stored('queue')?.takes).toBeGreaterThan(1)
    expect(escaped).toBe(0)
    keyUp(box, 'ArrowUp')
    expect(useDoc.getState().inGesture()).toBe(false)
    expect(undoSteps()).toBe(before + 1)
    // The same for a row that leads and would go behind "More" at 0.
    unmountAll()
    show('queue')
    const leading = field('Holds each for')
    enter(leading, '0')
    expect(stored('queue')).toEqual({ takes: 0 })
    expect(field('Holds each for')).toBe(leading)
    expect(document.activeElement).toBe(leading)
  })

  it('keeps "Done by" behind "More" under the list that made the shape an agent’s, and leads with it for the next selection', () => {
    const doc = threeAgents()
    doc.nodes.model = createNode({ id: 'model', concept: 'llm-inference', layerId: doc.nodes.coder.layerId, theme: doc.settings.shapeTheme, x: 0, z: 900 })
    useDoc.getState().setDocument(doc)
    show('model')
    expect(labels()).not.toContain('Done by')
    more()
    const list = select('Done by')
    const fold = () => root().querySelector('[data-build-fold="shape-more"]')!
    expect(fold().contains(list)).toBe(true)
    act(() => list.focus())
    choose(list, 'An agent')
    expect(stored('model')).toMatchObject({ by: 'agent' })
    expect(select('Done by')).toBe(list)
    expect(fold().contains(list)).toBe(true)
    unmountAll()
    show('model')
    expect(labels()[0]).toBe('Done by')
  })

  it('keeps a switch behind "More" under the key that turned it on', () => {
    withQueue()
    show('queue')
    more()
    const joins = row('Waits for every part').querySelector<HTMLInputElement>('input')!
    act(() => joins.focus())
    click(joins)
    expect(stored('queue')).toEqual({ joins: true })
    expect(row('Waits for every part').querySelector('input')).toBe(joins)
    expect(document.activeElement).toBe(joins)
  })
})

describe('the keyboard stays in the section when the control it pressed goes away (the second check)', () => {
  /** Enter on a control that has the keyboard, as a person presses it: the key, and the click a browser makes of it. */
  const pressEnter = (el: HTMLElement) => {
    act(() => el.focus())
    act(() => {
      el.dispatchEvent(new KeyboardEvent('keydown', { key: 'Enter', bubbles: true, cancelable: true }))
    })
    click(el)
  }
  const ends = () => row('Ends as')
  const remove = (name: string) => ends().querySelector<HTMLElement>(`[aria-label="Remove ${name}"]`)!
  const nameBox = () => {
    click(ends().querySelector('.bf-another')!)
    click([...document.querySelectorAll('[role="menuitem"]')].find((el) => el.textContent?.trim() === 'A name of your own…')!)
    return ends().querySelector<HTMLInputElement>('.bf-outcome--new input')!
  }

  it('after an outcome is named: on the share of the way that was named', () => {
    show('unit')
    const box = nameBox()
    expect(document.activeElement).toBe(box)
    enter(box, 'needs a human')
    expect(Object.keys(stored('unit')?.outcomes ?? {})).toEqual(['passed', 'failed', 'needs a human'])
    expect(ends().querySelector('.bf-outcome--new')).toBeNull()
    expect(document.activeElement).toBe(ends().querySelectorAll('.bf-outcome input')[2])
  })

  it('after Esc in the box of a name: on the stage, as Esc always does', () => {
    show('unit')
    const box = nameBox()
    type(box, 'needs')
    key(box, 'Escape')
    expect(ends().querySelector('.bf-outcome--new')).toBeNull()
    expect(stored('unit')).toBeUndefined()
    expect(document.activeElement).toBe(document.body)
  })

  it('after an outcome is removed: on the × of the next line, and on "Another way" after the last', () => {
    useDoc.getState().updateNode('unit', { factory: { outcomes: { passed: 0.8, failed: 0.1, skipped: 0.1 } } })
    show('unit')
    pressEnter(remove('passed'))
    expect(Object.keys(stored('unit')?.outcomes ?? {})).toEqual(['failed', 'skipped'])
    expect(document.activeElement).toBe(remove('failed'))
    pressEnter(remove('skipped'))
    expect(Object.keys(stored('unit')?.outcomes ?? {})).toEqual(['failed'])
    expect(document.activeElement).toBe(ends().querySelector('.bf-another'))
  })

  it('after the button at the head of the section: on the first row, where Shift+Q puts it', () => {
    show('coder')
    enter(field('At once'), '4')
    enter(field('Takes'), '1h')
    pressEnter(everything())
    expect(stored('coder')).toBeUndefined()
    expect(everything().disabled).toBe(true)
    expect(document.activeElement).toBe(select('Done by'))
  })

  it('after "Takes no part": on "Let it take part"; and after that, on the first row again', () => {
    show('coder')
    more()
    act(() => select('In a run it').focus())
    choose(select('In a run it'), 'Takes no part')
    expect(stored('coder')).toEqual({ role: 'none' })
    const letIt = [...root().querySelectorAll('button')].find((button) => button.textContent === 'Let it take part')!
    expect(document.activeElement).toBe(letIt)
    pressEnter(letIt)
    expect(stored('coder')).toBeUndefined()
    expect(document.activeElement).toBe(select('Done by'))
  })

  it('leaves the keyboard where it is when nothing went away, and takes none for a change from elsewhere', async () => {
    show('coder')
    const box = field('At once')
    enter(box, '2')
    expect(document.activeElement).toBe(box)
    // A press answers at once: what goes away a moment later (an agent's edit, another tab's) went for another reason.
    await new Promise((resolve) => setTimeout(resolve, 0))
    act(() => box.blur())
    act(() => useDoc.getState().updateNode('coder', { factory: { role: 'none' } }))
    expect(root().textContent).toContain('Takes no part in a run.')
    expect(document.activeElement).toBe(document.body)
  })
})

describe('"Done by"', () => {
  it('gives the numbers that were still usual to the new doer and keeps what was set, in one undo step', () => {
    show('coder')
    enter(field('Takes'), '6m')
    const before = undoSteps()
    choose(select('Done by'), 'A person')
    expect(undoSteps()).toBe(before + 1)
    expect(stored('coder')).toMatchObject({ by: 'person', takes: 360, hours: 'office', tokens: 0, cost: 0, workers: 1, varies: 1 })
    // A person leads with other rows: office hours arrive.
    expect(labels()).toEqual(['Done by', 'At once', 'Takes', 'Varies', 'Works', 'Ends as'])
    expect(select('Works').textContent).toContain('Office hours')
    expect(unit('At once')).toBe('person')
    // What was typed is the person's own; what followed the doer is still usual, the usual of a person.
    expect(isOwn('Done by')).toBe(true)
    expect(isOwn('Takes')).toBe(true)
    expect(field('Takes').value).toBe('6 min')
    expect(isOwn('Works')).toBe(false)
    expect(isOwn('At once')).toBe(false)
    expect(back('Takes')?.getAttribute('aria-label')).toBe('Use the usual: 20 min')
    more()
    expect(field('Tokens').value).toBe('0')
    expect(isOwn('Tokens')).toBe(false)

    // "Use the usual" on a row is the usual of the doer the person chose.
    click(back('Takes')!)
    expect(field('Takes').value).toBe('20 min')
    expect(isOwn('Takes')).toBe(false)

    // And on "Done by" it is the shape's own doer again, with its own numbers.
    click(back('Done by')!)
    expect(stored('coder')).toBeUndefined()
    expect(select('Done by').textContent).toContain('An agent')
  })
})

describe('"Ends as"', () => {
  const shares = () => [...row('Ends as').querySelectorAll<HTMLInputElement>('.bf-outcome input')].map((el) => el.value)
  const total = () => Math.round(Object.values(stored('unit')?.outcomes ?? {}).reduce((a, b) => a + b, 0) * 1e6) / 1e6

  it('keeps the shares adding up after every edit, each one undo step', () => {
    show('unit')
    expect(shares()).toEqual(['92%', '8%'])
    const before = undoSteps()
    enter(row('Ends as').querySelector<HTMLInputElement>('.bf-outcome input')!, '70')
    expect(stored('unit')).toEqual({ outcomes: { passed: 0.7, failed: 0.3 } })
    expect(shares()).toEqual(['70%', '30%'])
    expect(isOwn('Ends as')).toBe(true)

    click(row('Ends as').querySelector('.bf-another')!)
    click([...document.querySelectorAll('[role="menuitem"]')].find((el) => el.textContent?.trim() === 'skipped')!)
    expect(Object.keys(stored('unit')?.outcomes ?? {})).toEqual(['passed', 'failed', 'skipped'])
    expect(total()).toBe(1)

    enter(row('Ends as').querySelectorAll<HTMLInputElement>('.bf-outcome input')[2], '25')
    expect(stored('unit')?.outcomes?.skipped).toBe(0.25)
    expect(total()).toBe(1)

    click(row('Ends as').querySelector('[aria-label="Remove failed"]')!)
    expect(Object.keys(stored('unit')?.outcomes ?? {})).toEqual(['passed', 'skipped'])
    expect(total()).toBe(1)
    expect(undoSteps()).toBe(before + 4)

    click(back('Ends as')!)
    expect(stored('unit')).toBeUndefined()
    expect(shares()).toEqual(['92%', '8%'])
  })
})

describe('several shapes', () => {
  it('show a value where they agree, and one edit goes to all of them in one undo step', () => {
    show('coder', 'second', 'third')
    expect(labels()).toEqual(['Done by', 'At once', 'Takes', 'Varies', 'Tokens', 'Costs', 'Ends as', 'Gives up after', 'Makes it flawed'])
    expect(field('Takes').value).toBe('10 min')
    const before = undoSteps()
    enter(field('Takes'), '6m')
    expect(undoSteps()).toBe(before + 1)
    for (const id of ['coder', 'second', 'third']) expect(stored(id)).toEqual({ takes: 360 })
    expect(field('Takes').value).toBe('6 min')
    expect(isOwn('Takes')).toBe(true)
    useDoc.getState().undo()
    for (const id of ['coder', 'second', 'third']) expect(stored(id)).toBeUndefined()
  })

  it('read "Mixed" where they do not agree, and what is typed next goes to all of them', () => {
    useDoc.getState().updateNode('second', { factory: { workers: 5, hours: 'office' } })
    useDoc.getState().updateNode('third', { factory: { workers: 9, outcomes: { passed: 0.5, failed: 0.5 } } })
    show('coder', 'second', 'third')
    expect(field('At once').value).toBe('')
    expect(field('At once').placeholder).toBe('Mixed')
    expect(unit('At once')).toBeUndefined()
    expect(row('Ends as').textContent).toContain('Mixed')
    expect(isOwn('At once')).toBe(true)
    more()
    expect(select('Works').textContent).toContain('Mixed')
    const before = undoSteps()
    enter(field('At once'), '3')
    expect(undoSteps()).toBe(before + 1)
    for (const id of ['coder', 'second', 'third']) expect(stored(id)?.workers).toBe(3)
    expect(field('At once').value).toBe('3')

    click(back('At once')!)
    for (const id of ['coder', 'second', 'third']) expect(stored(id)?.workers).toBeUndefined()
    expect(undoSteps()).toBe(before + 2)
  })

  it('keep the keyboard in a row that read "Mixed" when it gets its number, typed or put back', () => {
    useDoc.getState().updateNode('coder', { factory: { workers: 4 } })
    useDoc.getState().updateNode('second', { factory: { workers: 7 } })
    show('coder', 'second')
    const box = field('At once')
    expect(box.placeholder).toBe('Mixed')
    enter(box, '3')
    expect(field('At once')).toBe(box)
    expect(document.activeElement).toBe(box)
    expect(unit('At once')).toBe('agents')

    act(() => useDoc.getState().updateNode('second', { factory: { workers: 7 } }))
    expect(field('At once').placeholder).toBe('Mixed')
    click(back('At once')!)
    expect(field('At once')).toBe(box)
    expect(box.value).toBe('1')
    expect(document.activeElement).toBe(box)
  })

  it('say no word after a number that the selected shapes count in different words: a reviewer and two agents are not "3 people"', () => {
    const doc = threeAgents()
    doc.nodes.rev = createNode({ id: 'rev', concept: 'reviewer', layerId: doc.nodes.coder.layerId, theme: doc.settings.shapeTheme, x: 0, z: 600 })
    useDoc.getState().setDocument(doc)
    show('rev', 'second', 'third')
    // One of each at once: a person and two agents. No one word says what they are.
    const box = field('At once')
    expect(box.value).toBe('1')
    expect(unit('At once')).toBeUndefined()
    const before = undoSteps()
    enter(box, '3')
    for (const id of ['rev', 'second', 'third']) expect(stored(id)?.workers).toBe(3)
    expect(undoSteps()).toBe(before + 1)
    expect(field('At once')).toBe(box)
    expect(box.value).toBe('3')
    expect(unit('At once')).toBeUndefined()
    expect(document.activeElement).toBe(box)
    // What an agent costs is "a visit" and what a store that is called costs "a call": of both, neither is said.
    unmountAll()
    act(() => useDoc.getState().updateNodes(['coder', 'rag'], { factory: { cost: 0.5 } }))
    show('coder', 'rag')
    expect(field('Costs').value).toBe('$0.50')
    expect(unit('Costs')).toBeUndefined()
    // Shapes that are counted in one word keep it, whatever number each has: the agents alone, the reviewer alone.
    unmountAll()
    show('second', 'third')
    expect(unit('At once')).toBe('agents')
    unmountAll()
    show('rev')
    expect(unit('At once')).toBe('people')
    unmountAll()
    show('coder')
    expect(unit('Costs')).toBe('a visit')
  })

  it('say no unit after "Mixed" in a share, and keep the keyboard in the box when its number comes', () => {
    useDoc.getState().updateNode('second', { factory: { flaws: 0.3 } })
    show('coder', 'second')
    const box = field('Makes it flawed')
    expect(box.placeholder).toBe('Mixed')
    expect(unit('Makes it flawed')).toBeUndefined()
    enter(box, '20')
    expect(stored('coder')).toEqual({ flaws: 0.2 })
    expect(stored('second')).toEqual({ flaws: 0.2 })
    expect(field('Makes it flawed')).toBe(box)
    expect(document.activeElement).toBe(box)
    expect(unit('Makes it flawed')).toBe('of visits')
  })

  it('keep the keyboard in a "Mixed" count that has no word after it when its number comes', () => {
    const doc = threeAgents()
    const { layerId } = doc.nodes.coder
    const theme = doc.settings.shapeTheme
    doc.nodes.queue = createNode({ id: 'queue', concept: 'work-queue', layerId, theme, x: 0, z: 600 })
    doc.nodes.other = createNode({ id: 'other', concept: 'work-queue', layerId, theme, x: 300, z: 600 })
    doc.nodes.other.factory = { holds: 50 }
    useDoc.getState().setDocument(doc)
    show('queue', 'other')
    const box = field('Holds at most')
    expect(box.placeholder).toBe('Mixed')
    expect(unit('Holds at most')).toBeUndefined()
    enter(box, '20')
    expect(stored('queue')).toEqual({ holds: 20 })
    expect(stored('other')).toEqual({ holds: 20 })
    expect(field('Holds at most')).toBe(box)
    expect(document.activeElement).toBe(box)
  })

  it('say "Mixed" beside a switch they do not agree on, and a press turns it on for all', () => {
    useDoc.getState().updateNode('second', { factory: { joins: true } })
    show('coder', 'second')
    more()
    const joins = () => row('Waits for every part')
    expect(joins().querySelector('.k-switch__label')?.textContent).toBe('Mixed')
    expect(joins().querySelector('input')?.getAttribute('aria-label')).toBe('Waits for every part: Mixed')
    const before = undoSteps()
    click(joins().querySelector('input')!)
    expect(stored('coder')?.joins).toBe(true)
    expect(stored('second')?.joins).toBe(true)
    expect(undoSteps()).toBe(before + 1)
    expect(joins().querySelector('.k-switch__label')).toBeNull()
    expect(joins().querySelector<HTMLInputElement>('input')?.checked).toBe(true)
  })

  it('edit "Ends as" where they differ: a line for every way, an edit on each shape’s own, one undo step', () => {
    useDoc.getState().updateNode('third', { factory: { outcomes: { passed: 0.5, failed: 0.5 } } })
    show('coder', 'second', 'third')
    const ends = () => row('Ends as')
    const names = () => [...ends().querySelectorAll('.bf-outcome__name')].map((el) => el.textContent)
    const boxes = () => [...ends().querySelectorAll<HTMLInputElement>('.bf-outcome input')]
    expect(ends().querySelector('.bf-note')?.textContent).toBe('Mixed')
    expect(names()).toEqual(['passed', 'failed'])
    expect(boxes().map((box) => box.placeholder)).toEqual(['Mixed', 'Mixed'])

    const before = undoSteps()
    enter(boxes()[1], '20')
    expect(undoSteps()).toBe(before + 1)
    expect(stored('third')?.outcomes).toEqual({ passed: 0.8, failed: 0.2 })
    // The two that always ended as done can now fail too, and still end as done otherwise.
    expect(stored('coder')?.outcomes).toEqual({ done: 0.8, failed: 0.2 })
    expect(stored('second')?.outcomes).toEqual({ done: 0.8, failed: 0.2 })
    expect(names()).toEqual(['done', 'failed', 'passed'])
    expect(boxes().map((box) => box.value)).toEqual(['', '20%', ''])

    // With nothing of their own left, they agree again.
    act(() => useDoc.getState().undo())
    expect(stored('coder')).toBeUndefined()
    click(back('Ends as')!)
    expect(stored('third')).toBeUndefined()
    expect(ends().textContent).toContain('Always done')
  })

  it('of different kinds show the rows they all have', () => {
    show('coder', 'unit')
    // "Makes it flawed" leads for the agent and is behind "More" for the check: both have it, so it is shown.
    expect(labels()).toEqual(['Done by', 'At once', 'Takes', 'Varies', 'Tokens', 'Costs', 'Ends as', 'Gives up after', 'Makes it flawed'])
    expect(select('Done by').textContent).toContain('Mixed')
    unmountAll()
    show('coder', 'chat')
    expect(labels()).toEqual(['Varies'])
  })

  it('change "Done by" for all of them in one undo step', () => {
    show('coder', 'second', 'third')
    const before = undoSteps()
    choose(select('Done by'), 'Code')
    expect(undoSteps()).toBe(before + 1)
    for (const id of ['coder', 'second', 'third']) expect(stored(id)).toMatchObject({ by: 'code', takes: 5, workers: 0 })
  })
})

describe('on the floating toolbar', () => {
  /** The toolbar's controls for one shape, as `quick/ShapeQuick.tsx` mounts them, told which side the bar stands on. */
  function Quick({ id, opens }: { id: string; opens?: 'above' | 'below' }) {
    const reading = useShapeReading([id])
    return (
      <>
        {quickRows(reading).map((each) => (
          <ShapeControl key={each.key} row={each} reading={reading} quick opens={opens} />
        ))}
      </>
    )
  }
  /** Opens a list that stands in the middle of the window (jsdom lays nothing out), and says which side it opened on. */
  const sideOf = (label: string) => {
    const trigger = host.querySelector<HTMLElement>(`[role="combobox"][aria-label="${label}"]`)!
    trigger.getBoundingClientRect = () => new DOMRect(100, 400, 120, 28)
    click(trigger)
    const side = document.querySelector<HTMLElement>('[role="listbox"]')?.dataset.side
    click(trigger)
    return side
  }

  it('opens its lists on the side the bar stands on, away from the shape: above, below, and below when it is not told', () => {
    host = mount(<Quick id="chat" opens="above" />)
    expect(sideOf('Every')).toBe('top')
    expect(sideOf('Sends')).toBe('top')
    unmountAll()
    host = mount(<Quick id="coder" opens="above" />)
    expect(sideOf('Done by')).toBe('top')
    expect(sideOf('Takes')).toBe('top')
    unmountAll()
    host = mount(<Quick id="coder" opens="below" />)
    expect(sideOf('Takes')).toBe('bottom')
    unmountAll()
    host = mount(<Quick id="coder" />)
    expect(sideOf('Takes')).toBe('bottom')
  })
})

describe('the three sentences', () => {
  it('say that a note takes no part, and let it', () => {
    const doc = threeAgents()
    doc.nodes.memo = createNode({ id: 'memo', kind: 'note', layerId: doc.nodes.coder.layerId, x: 0, z: 400, label: 'Remember' })
    useDoc.getState().setDocument(doc)
    show('memo')
    expect(root().textContent).toContain('Takes no part in a run.')
    expect(rowEls()).toEqual([])
    const before = undoSteps()
    click([...root().querySelectorAll('button')].find((button) => button.textContent === 'Let it take part')!)
    expect(stored('memo')).toEqual({ role: 'work' })
    expect(undoSteps()).toBe(before + 1)
    expect(labels()).toContain('Takes')
  })

  it('leave a shape out through "In a run it", and let it take part again as what it is', () => {
    show('coder')
    more()
    expect(entries(select('In a run it'))).toEqual(['Starts work', 'Does work', 'Holds work', 'Takes no part'])
    choose(select('In a run it'), 'Takes no part')
    expect(stored('coder')).toEqual({ role: 'none' })
    expect(root().textContent).toContain('Takes no part in a run.')
    click([...root().querySelectorAll('button')].find((button) => button.textContent === 'Let it take part')!)
    expect(stored('coder')).toBeUndefined()
    expect(labels()[0]).toBe('Done by')
  })

  it('say that work goes inside a shape with a diagram, with "At once" alone and a way in', () => {
    const inside = {
      shapes: [{ id: 'start', role: 'source' as const, by: 'system' as const, every: 5, makes: 'task' }, { id: 'build', takes: 40 }],
      connectors: [{ id: 'i1', from: 'start', to: 'build' }],
    }
    useDoc.getState().setDocument(
      factoryDoc([{ id: 'src', role: 'source', by: 'system' }, { id: 'door', workers: 1, takes: 999, inside: 'in' }, { id: 'ok' }], [{ id: 'e1', from: 'src', to: 'door' }, { id: 'e2', from: 'door', to: 'ok' }], { in: inside }),
    )
    show('door')
    expect(root().textContent).toContain("Work goes inside: 'in' runs in its place. Its own time, outcomes and cost are not used.")
    expect(labels()).toEqual(['At once'])
    expect([...root().querySelectorAll('button')].some((button) => button.textContent?.startsWith('Open the diagram'))).toBe(true)
    expect(host.querySelector('[data-build-fold="shape-more"]')).toBeNull()
  })

  it('say under "More" whose budget a shape spends from: the Budget in its zone', () => {
    const doc = threeAgents()
    const { layerId } = doc.nodes.coder
    const at = doc.nodes.coder.position
    const theme = doc.settings.shapeTheme
    doc.nodes.tenant = createNode({ id: 'tenant', concept: 'tenant', layerId, theme, x: at.x, z: at.z, label: 'Tenant Acme' })
    doc.nodes.tenant.size = { ...doc.nodes.tenant.size, width: 400, depth: 400 }
    doc.nodes.money = createNode({ id: 'money', concept: 'budget', layerId, theme, x: at.x + 100, z: at.z + 100 })
    useDoc.getState().setDocument(doc)
    const said = () => [...host.querySelectorAll('[data-build-fold="shape-more"] .bf-note')].map((note) => note.textContent)
    show('coder')
    more()
    expect(said()).toEqual(['Its spending counts against Budget, $500.'])
    // A shape outside that zone spends from nobody's budget; with one inside and one outside there is no one line.
    unmountAll()
    show('second')
    expect(said()).toEqual([])
    unmountAll()
    show('coder', 'second')
    expect(said()).toEqual([])
    // The Budget itself has its row and no line about itself.
    unmountAll()
    show('money')
    expect(labels()).toEqual(['May spend'])
    expect(host.textContent).not.toContain('spending counts')
  })

  it('say it of every shape for a Budget that stands in no zone: it watches the whole diagram', () => {
    const doc = threeAgents()
    const { layerId } = doc.nodes.coder
    const theme = doc.settings.shapeTheme
    doc.nodes.money = createNode({ id: 'money', concept: 'budget', layerId, theme, x: 3000, z: 3000, label: 'Whole budget' })
    doc.nodes.money.factory = { budget: 1250 }
    useDoc.getState().setDocument(doc)
    show('coder')
    more()
    expect(host.querySelector('[data-build-fold="shape-more"]')?.textContent).toContain('Its spending counts against Whole budget, $1,250.')
    unmountAll()
    show('coder', 'second')
    expect(host.querySelector('[data-build-fold="shape-more"]')?.textContent).toContain('Their spending counts against Whole budget, $1,250.')
  })
})
