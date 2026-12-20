import { describe, expect, it } from 'vitest'
import { HANDS_KEPT, handSteps, handWith, wayOfInput } from './noteDocHandSteps'

/*
 * The hands that stood with the texts of a dialog: which hand a step back or ahead is handed, and what the
 * list lets go. How the dialog uses it is held in ./NoteDocDialog.pictures.dom.test.tsx.
 */

const [GATE, YARD, DOCK] = [['gate'], ['yard'], ['dock']]

describe('the hands that stood with the texts of a note', () => {
  it('a new text keeps the hand as it is; a step back and a step ahead are handed the hand of the text they come to', () => {
    const steps = handSteps('one', GATE)
    expect(handWith(steps, 'two', YARD, 'new')).toBe(YARD)
    expect(handWith(steps, 'one', YARD, 'back')).toBe(GATE)
    expect(handWith(steps, 'two', GATE, 'ahead')).toBe(YARD)
  })

  it('a step goes to the nearest text that reads the same: of two that read alike, back to the later and ahead to the earlier', () => {
    const steps = handSteps('one', GATE)
    handWith(steps, 'two', YARD, 'new')
    handWith(steps, 'one', DOCK, 'new')
    handWith(steps, 'three', DOCK, 'new')
    expect(handWith(steps, 'one', DOCK, 'back')).toBe(DOCK)
    expect(handWith(steps, 'two', DOCK, 'back')).toBe(YARD)
    expect(handWith(steps, 'one', YARD, 'back')).toBe(GATE)
    expect(handWith(steps, 'one', GATE, 'ahead')).toBe(DOCK)
  })

  it('a new text lets go what stood ahead: a step ahead to a text let go so keeps the hand as it is and stands after the text shown', () => {
    const steps = handSteps('one', GATE)
    handWith(steps, 'two', YARD, 'new')
    handWith(steps, 'one', YARD, 'back')
    handWith(steps, 'three', GATE, 'new')
    expect(handWith(steps, 'two', GATE, 'ahead')).toBe(GATE)
    expect([steps.stood.map((one) => one.text), steps.at]).toEqual([['one', 'three', 'two'], 2])
  })

  it('a step back or ahead that finds no text stands in the list beside the text shown and lets go nothing: after more texts than the list holds, the steps ahead come again to the hand with the picture that was laid', () => {
    const [before, after] = [600, 500]
    const laid = before + 2
    const last = laid + after
    const steps = handSteps('0', GATE)
    let hand: readonly string[] = GATE
    // Every key a text of its own: letters, the line of a picture taken out, another picture laid, letters.
    for (let n = 1; n <= last; n += 1) hand = handWith(steps, String(n), n === laid ? YARD : hand, 'new')
    // As many steps back as a browser keeps: the last of them come to texts that the list holds no more.
    const oldest = last - HANDS_KEPT
    for (let n = last - 1; n >= oldest; n -= 1) hand = handWith(steps, String(n), hand, 'back')
    expect([hand, steps.stood[steps.at].text, steps.stood.length > HANDS_KEPT]).toEqual([GATE, String(oldest), true])
    const ahead: (readonly string[])[] = []
    for (let n = oldest + 1; n <= last; n += 1) ahead.push((hand = handWith(steps, String(n), hand, 'ahead')))
    expect([ahead[laid - 2 - oldest], ahead[laid - 1 - oldest], hand]).toEqual([GATE, YARD, YARD])
    expect(steps.at).toBe(steps.stood.length - 1)
  })

  it('holds a bound of texts: past it the oldest text between two of its own hand goes first, and the last text before a picture came in stays', () => {
    const steps = handSteps('0', GATE)
    for (let n = 1; n <= HANDS_KEPT; n += 1) handWith(steps, String(n), YARD, 'new')
    expect([steps.stood.length, steps.stood.slice(0, 3).map((one) => one.text), steps.at]).toEqual([HANDS_KEPT, ['0', '1', '3'], HANDS_KEPT - 1])
    expect(handWith(steps, '0', YARD, 'back')).toBe(GATE)
  })

  it('where no text stands between two of its own hand, the oldest of all goes', () => {
    const steps = handSteps('0', ['0'])
    for (let n = 1; n <= HANDS_KEPT + 1; n += 1) handWith(steps, String(n), [String(n)], 'new')
    expect([steps.stood.length, steps.stood[0].text, steps.at]).toEqual([HANDS_KEPT, '2', HANDS_KEPT - 1])
  })

  it('with more steps than the list holds texts, every step back to the start and ahead to the end is handed the hand that its text had: a picture laid early, then more texts than the bound', () => {
    const [laid, last] = [100, HANDS_KEPT + 200]
    const handOf = (n: number): readonly string[] => (n < laid ? GATE : YARD)
    const steps = handSteps('0', GATE)
    let hand: readonly string[] = GATE
    for (let n = 1; n <= last; n += 1) hand = handWith(steps, String(n), handOf(n), 'new')
    const wrong: number[] = []
    for (let n = last - 1; n >= 0; n -= 1) if ((hand = handWith(steps, String(n), hand, 'back')) !== handOf(n)) wrong.push(n)
    for (let n = 1; n <= last; n += 1) if ((hand = handWith(steps, String(n), hand, 'ahead')) !== handOf(n)) wrong.push(n)
    expect(wrong).toEqual([])
  })

  it('a seeded walk beside a history kept by place, where a run of letters is one step and a laid picture a step of its own: every step back or ahead is handed the hand of its place, and the list stays at its bound but for the steps that found no text', () => {
    let seed = 77
    const random = (below: number): number => {
      seed = (Math.imul(seed, 1103515245) + 12345) >>> 0
      return (seed >>> 8) % below
    }
    const [SEQUENCES, OPERATIONS, LONGEST_RUN] = [300, 14, 1500]
    let [landings, wrong, most] = [0, 0, 0]
    for (let sequence = 0; sequence < SEQUENCES; sequence += 1) {
      const began: readonly string[] = ['gate', 'yard']
      const history = [{ text: 't0', hand: began }]
      const steps = handSteps('t0', began)
      let [at, texts, hand] = [0, 0, began]
      /** A text that the browser keeps as a step: what stood ahead of the place is let go. */
      const kept = (): void => {
        history.splice(at + 1)
        at = history.push({ text: `t${texts}`, hand }) - 1
      }
      for (let operation = 0; operation < OPERATIONS; operation += 1) {
        const kind = random(10)
        if (kind < 3) {
          for (let letters = 1 + random(LONGEST_RUN); letters > 0; letters -= 1) hand = handWith(steps, `t${(texts += 1)}`, hand, 'new')
          kept()
        } else if (kind < 5) {
          const laid = [...hand]
          laid[random(2)] = `laid ${sequence}.${operation}`
          hand = handWith(steps, `t${(texts += 1)}`, laid, 'new')
          kept()
        } else {
          const way = kind < 8 ? 'back' : 'ahead'
          if (way === 'back' ? at === 0 : at === history.length - 1) continue
          at += way === 'back' ? -1 : 1
          hand = handWith(steps, history[at].text, hand, way)
          landings += 1
        }
        most = Math.max(most, steps.stood.length)
        if (hand !== history[at].hand) wrong += 1
      }
    }
    expect([wrong, landings > 1000, most <= HANDS_KEPT + OPERATIONS]).toEqual([0, true, true])
  })

  it('reads the way of a change of a field from the kind that the browser says', () => {
    const ways = ['historyUndo', 'historyRedo', 'insertText'].map((inputType) => wayOfInput(Object.assign(new Event('input'), { inputType })))
    expect([...ways, wayOfInput(new Event('input'))]).toEqual(['back', 'ahead', 'new', 'new'])
  })
})
