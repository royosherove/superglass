import { describe, expect, it } from 'vitest'
import { expectNameSaidSafely } from '../../testing/namesSaid'
import { PLAY_KEY } from '../../factory/words/playKey'
import { saysPresentingKeys } from '../chrome/toastList'
import { fullScreenStarted, presentingKeys, presentingLine, presentTip } from './words'

describe('the sentences that say how to leave a mode', () => {
  it('says the key that leaves full screen, and what Esc does there: held where the page keeps it, at once where not', () => {
    expect(fullScreenStarted('Alt+⏎', true)).toBe('Full screen. Alt+⏎ leaves it. Hold Esc to leave too.')
    expect(fullScreenStarted('Alt+⏎', false)).toBe('Full screen. Alt+⏎ or Esc leaves it.')
  })

  it('names what "Present" will present', () => {
    expect(presentTip('Ticket to merged pull request')).toBe('Present “Ticket to merged pull request”')
  })

  it('says the keys of presenting for the slides of each interface: steps that Space plays by itself, views whose data flow Space plays and pauses', () => {
    expect(presentingKeys('step')).toBe('Presenting. Right click or → for the next step, ← to go back, Space plays by itself, Esc ends.')
    expect(presentingKeys('view')).toBe('Presenting. Right click or → for the next view, ← to go back, Space plays and pauses, Esc ends.')
  })

  it.each(['step', 'view', 'phase'] as const)('begins the keys of a %s with the words that the chrome tells the message by, inside a diagram too', (slide) => {
    for (const inside of [false, true]) {
      const said = presentingKeys(slide, inside)
      expect(said.startsWith('Presenting. ')).toBe(true)
      expect(saysPresentingKeys({ message: said })).toBe(true)
    }
  })

  it('names the key of Play once in the keys of a view and keeps the sentence within the letters that its card was counted for', () => {
    for (const [inside, atMost] of [[false, 95], [true, 121]] as const) {
      const said = presentingKeys('view', inside)
      expect(said.split(PLAY_KEY)).toHaveLength(2)
      expect([...said].length).toBeLessThanOrEqual(atMost)
    }
  })

  it('says what Esc does where presenting starts inside the diagram of a shape: it leaves that diagram first', () => {
    expect(presentingKeys('step', true)).toBe('Presenting. Right click or → for the next step, ← to go back, Space plays by itself, Esc leaves this diagram, then ends.')
    expect(presentingKeys('view', true)).toBe('Presenting. Right click or → for the next view, ← to go back, Space plays and pauses, Esc leaves this diagram, then ends.')
    expect(presentingKeys('view', false)).toBe(presentingKeys('view'))
  })

  it('says what is presented and how far it is, with no count before the first step or with nothing to step through, and says the last with the key that goes back to the start', () => {
    const steps = (at: number, count: number, inside?: string) => presentingLine('A working day', { word: 'step', at, count, inside, empty: false }, 'Save this view', 'Home')
    expect(steps(2, 7)).toBe('Presenting “A working day”, step 2 of 7.')
    expect(steps(7, 7)).toBe('Presenting “A working day”, step 7 of 7, the last. Home goes back to the start.')
    // One slide alone is the last and the first: no key is named for a way that is not there.
    expect(steps(1, 1)).toBe('Presenting “A working day”, step 1 of 1, the last.')
    expect(steps(0, 7)).toBe('Presenting “A working day”.')
    expect(steps(0, 0)).toBe('Presenting “A working day”.')
    expect(steps(3, 10, 'Inside CI')).toBe('Presenting “A working day”, step 3 of 10, inside “Inside CI”.')
  })

  it('names the phase that holds the stage after the story, before how far it is, and no phase where none holds', () => {
    const steps = (at: number, count: number, asOf?: string) => presentingLine('A ticket, from the board to production', { word: 'step', at, count, empty: false }, 'Save this view', 'Home', asOf)
    expect(steps(2, 3, 'Today')).toBe('Presenting “A ticket, from the board to production” as of “Today”, step 2 of 3.')
    expect(steps(3, 3, 'Today')).toBe('Presenting “A ticket, from the board to production” as of “Today”, step 3 of 3, the last. Home goes back to the start.')
    expect(steps(0, 0, 'Pilot')).toBe('Presenting “A ticket, from the board to production” as of “Pilot”.')
    expect(steps(2, 3)).toBe('Presenting “A ticket, from the board to production”, step 2 of 3.')
  })

  it('says why "Next" does nothing where the run has no step, and what makes one', () => {
    expect(presentingLine('A working day', { word: 'step', at: 0, count: 0, empty: true }, 'Save this view', 'Home')).toBe(
      'Presenting “A working day”. No step to tell yet: add shapes and connect them. Each step the work takes is a slide.',
    )
  })

  it('names the saved view in hand in Basic, and says how a slide is made where the drawing has no saved view', () => {
    const views = (at: number, count: number, name?: string, inside?: string) =>
      presentingLine('Layered system', { word: 'view', at, count, name, inside, empty: count === 0 }, 'Save this view', 'Home')
    expect(views(2, 3, 'Services close-up')).toBe('Presenting “Layered system”, view 2 of 3: “Services close-up”.')
    expect(views(3, 3, 'From above')).toBe('Presenting “Layered system”, view 3 of 3, the last: “From above”. Home goes back to the start.')
    expect(views(0, 0)).toBe('Presenting “Layered system”. No saved view yet: place the view and press “Save this view”. Each one is a slide.')
    // Inside a shape's diagram as it opens: its own views, none in hand yet.
    expect(views(0, 2, undefined, 'Inside CI')).toBe('Presenting “Layered system”, inside “Inside CI”.')
  })

  it('names the phase in hand and says its one fact, where presenting walks the phases of a drawing', () => {
    const phases = (at: number, fact?: string) =>
      presentingLine('Ticket to pull request', { word: 'phase', at, count: 3, name: ['Today', 'Pilot', 'Scale'][at - 1], fact, empty: false }, 'Save this view', 'Home')
    expect(phases(2, 'Done 42 a day')).toBe('Presenting “Ticket to pull request”, phase 2 of 3: “Pilot”. Done 42 a day.')
    expect(phases(1, 'Working out…')).toBe('Presenting “Ticket to pull request”, phase 1 of 3: “Today”. Working out…')
    expect(phases(3)).toBe('Presenting “Ticket to pull request”, phase 3 of 3, the last: “Scale”. Home goes back to the start.')
    expect(presentingKeys('phase')).toBe('Presenting. Right click or → for the next phase, ← to go back, Esc ends.')
  })
})

describe('a name of the drawing in the line while presenting', () => {
  it('says the phase on the stage and a saved view on one line between one pair of marks that the name cannot close: a phase by its first 48 characters, a saved view whole', () => {
    const slide = (word: 'phase' | 'view') => (name: string) => presentingLine('Layered system', { word, at: 2, count: 3, name, empty: false }, 'Save this view', 'Home')
    expectNameSaidSafely(slide('phase'))
    expectNameSaidSafely(slide('view'), { whole: true })
  })
})
