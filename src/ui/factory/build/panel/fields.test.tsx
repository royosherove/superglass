// @vitest-environment jsdom
import { act } from 'react'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { readFactory } from '../../../../factory/engine'
import { factoryDoc } from '../../../../factory/engine/testkit'
import { runFields } from '../../../../factory/build/fields'
import type { RunField } from '../../../../factory/build/fields'
import { WORK_KINDS } from '../../../../model/factory'
import { FACTORY_LIMITS } from '../../../../model/validate'
import { backWords, everyOfRate, ownWords, rateChoices, resetFolds, stepSpan, unitWords } from './fieldParts'
import { CountField, Fold, Ink, KindSelect, MoneyField, OutcomesField, RunFieldRow, ShareField, SpanField, UsualRow } from './fields'
import { choose, click, enter, entries, key, leave, mount, prepare, remount, type, unmountAll } from './testkit'

/**
 * The row and the fields of "In a run" (docs/design/ai-factory-build.md, 3.4), each on its own: what it shows,
 * what it hands over for what a person types, steps to or chooses, and what it refuses.
 */

const input = (host: HTMLElement): HTMLInputElement => host.querySelector('input')!
const sum = (outcomes: Record<string, number>): number => Math.round(Object.values(outcomes).reduce((a, b) => a + b, 0) * 1e6) / 1e6

beforeEach(() => {
  prepare()
  resetFolds()
})
afterEach(unmountAll)

describe('a time', () => {
  it('shows the time as it is said everywhere, and "Mixed" for no single value', () => {
    expect(input(mount(<SpanField value={1200} onCommit={() => {}} />)).value).toBe('20 min')
    const mixed = input(mount(<SpanField value={null} onCommit={() => {}} />))
    expect(mixed.value).toBe('')
    expect(mixed.placeholder).toBe('Mixed')
  })

  it.each([
    ['6m', 360],
    ['90s', 90],
    ['20 min', 1200],
    ['1.5h', 5400],
    ['2 days', 172_800],
    ['1 week', 604_800],
  ])('reads %s', (text, seconds) => {
    const commit = vi.fn()
    enter(input(mount(<SpanField value={60} onCommit={commit} />)), text)
    expect(commit).toHaveBeenCalledExactlyOnceWith(seconds)
  })

  it('commits once for Enter and the leaving that follows it, and on leaving alone', () => {
    const commit = vi.fn()
    const host = mount(<SpanField value={1200} onCommit={commit} />)
    enter(input(host), '6m')
    remount(<SpanField value={360} onCommit={commit} />)
    expect(input(host).value).toBe('6 min')
    leave(input(host))
    expect(commit).toHaveBeenCalledTimes(1)
    type(input(host), '2h')
    leave(input(host))
    expect(commit).toHaveBeenLastCalledWith(7200)
    expect(commit).toHaveBeenCalledTimes(2)
  })

  it('puts the old value back for what cannot be read, and for a time below nothing', () => {
    const commit = vi.fn()
    const host = mount(<SpanField value={1200} onCommit={commit} />)
    for (const text of ['abc', '-5 min', '', '1 h 30']) {
      enter(input(host), text)
      expect(input(host).value).toBe('20 min')
    }
    expect(commit).not.toHaveBeenCalled()
  })

  it('holds a time to the longest a file keeps, and to the most the field is given', () => {
    const commit = vi.fn()
    enter(input(mount(<SpanField value={60} onCommit={commit} />)), '1000000 days')
    expect(commit).toHaveBeenLastCalledWith(FACTORY_LIMITS.seconds)
    enter(input(mount(<SpanField value={60} max={3600} onCommit={commit} />)), '2 days')
    expect(commit).toHaveBeenLastCalledWith(3600)
  })

  it('says what nothing means, and reads those words back as nothing', () => {
    const commit = vi.fn()
    const host = mount(<SpanField value={0} zero="for ever" onCommit={commit} />)
    expect(input(host).value).toBe('for ever')
    remount(<SpanField value={600} zero="Only when asked" onCommit={commit} />)
    enter(input(host), 'only when asked')
    expect(commit).toHaveBeenCalledExactlyOnceWith(0)
    // Its own word, as it is also written.
    remount(<SpanField value={600} zero="for ever" onCommit={commit} />)
    enter(input(host), 'Forever')
    expect(commit).toHaveBeenCalledTimes(2)
    expect(commit).toHaveBeenLastCalledWith(0)
  })

  it('reads a word for nothing only where it is the field\'s own: "no limit" in "Every" is not "Only when asked"', () => {
    const commit = vi.fn()
    // How often a shape sends work: "no limit" would mean the opposite of what 0 means there.
    const every = mount(<SpanField rate value={600} zero="Only when asked" onCommit={commit} />)
    for (const text of ['no limit', 'never', 'for ever', 'none']) {
      enter(input(every), text)
      expect(commit, text).not.toHaveBeenCalled()
      expect(input(every).value, text).toBe('10 min')
    }
    // Its own word and a typed 0 are nothing, as they were.
    enter(input(every), 'Only when asked')
    expect(commit).toHaveBeenLastCalledWith(0)
    enter(input(every), '0')
    expect(commit).toHaveBeenLastCalledWith(0)
    enter(input(every), '0 a day')
    expect(commit).toHaveBeenLastCalledWith(0)
    expect(commit).toHaveBeenCalledTimes(3)
    // "never" is not how long work waits at most: there 0 is "for ever".
    commit.mockClear()
    const waits = mount(<SpanField value={600} zero="for ever" onCommit={commit} />)
    for (const text of ['never', 'no limit', 'only when asked']) enter(input(waits), text)
    expect(commit).not.toHaveBeenCalled()
    // The same in a count and in a sum: "one by one" is not "no limit" at once, "free" is not a budget with no limit.
    const atOnce = mount(<CountField value={2} zero="no limit" unit="people" onCommit={commit} />)
    for (const text of ['one by one', 'never']) enter(input(atOnce), text)
    expect(commit).not.toHaveBeenCalled()
    expect(input(atOnce).value).toBe('2')
    enter(input(atOnce), 'unlimited')
    expect(commit).toHaveBeenLastCalledWith(0)
    commit.mockClear()
    const budget = mount(<MoneyField value={500} zero="no limit" unit="in a run" onCommit={commit} />)
    for (const text of ['free', 'nothing', 'none']) enter(input(budget), text)
    expect(commit).not.toHaveBeenCalled()
    enter(input(budget), 'no limit')
    expect(commit).toHaveBeenCalledExactlyOnceWith(0)
  })

  it('reads no word for nothing where nothing has no word: "no limit" is not how long something takes', () => {
    const commit = vi.fn()
    const host = mount(<SpanField value={1200} onCommit={commit} />)
    for (const text of ['no limit', 'never', 'for ever']) enter(input(host), text)
    expect(commit).not.toHaveBeenCalled()
    expect(input(host).value).toBe('20 min')
    enter(input(host), '0')
    expect(commit).toHaveBeenCalledExactlyOnceWith(0)
    const tokens = vi.fn()
    const count = mount(<CountField value={60_000} unit="tokens" onCommit={tokens} />)
    enter(input(count), 'no limit')
    expect(tokens).not.toHaveBeenCalled()
    const costs = vi.fn()
    const money = mount(<MoneyField value={0.9} unit="a visit" onCommit={costs} />)
    enter(input(money), 'no limit')
    expect(costs).not.toHaveBeenCalled()
    enter(input(money), '$0')
    expect(costs).toHaveBeenCalledExactlyOnceWith(0)
  })

  it('does not hand back what it shows: Enter in an untouched field rounds nothing', () => {
    const commit = vi.fn()
    const host = mount(<SpanField value={1234.5} onCommit={commit} />)
    key(input(host), 'Enter')
    enter(input(host), input(host).value)
    expect(commit).not.toHaveBeenCalled()
  })

  it('steps along the usual times with the arrows, one gesture for a held key', () => {
    const commit = vi.fn()
    const start = vi.fn()
    const end = vi.fn()
    const host = mount(<SpanField value={1200} onCommit={commit} onChangeStart={start} onChangeEnd={end} />)
    const field = input(host)
    type(field, '20 min')
    field.dispatchEvent(new KeyboardEvent('keydown', { key: 'ArrowUp', bubbles: true, cancelable: true }))
    expect(commit).toHaveBeenLastCalledWith(1800)
    remount(<SpanField value={1800} onCommit={commit} onChangeStart={start} onChangeEnd={end} />)
    field.dispatchEvent(new KeyboardEvent('keydown', { key: 'ArrowUp', bubbles: true, cancelable: true }))
    expect(commit).toHaveBeenLastCalledWith(2700)
    expect(start).toHaveBeenCalledTimes(1)
    expect(end).not.toHaveBeenCalled()
    field.dispatchEvent(new KeyboardEvent('keyup', { key: 'ArrowUp', bubbles: true }))
    expect(end).toHaveBeenCalledTimes(1)
    key(field, 'ArrowDown')
    expect(commit).toHaveBeenLastCalledWith(1200)
  })

  it('reads how many arrive in a time where the time is one between two arrivals', () => {
    const commit = vi.fn()
    const host = mount(<SpanField rate value={1800} zero="Only when asked" onCommit={commit} />)
    enter(input(host), '2 an hour')
    expect(commit).toHaveBeenCalledTimes(0)
    enter(input(host), '10 a day')
    expect(commit).toHaveBeenLastCalledWith(8640)
    enter(input(host), '1 a week')
    expect(commit).toHaveBeenLastCalledWith(604_800)
    enter(input(host), '45 min')
    expect(commit).toHaveBeenLastCalledWith(2700)
    expect(everyOfRate('2 an hour')).toBe(1800)
    expect(everyOfRate('3 per minute')).toBe(20)
    // None in any time is nothing: the row reads it as "Only when asked".
    expect(everyOfRate('0 a day')).toBe(0)
    expect(everyOfRate('20 min')).toBeNull()
    expect(everyOfRate('2 a fortnight')).toBeNull()
    // The count is read as every typed number is: a comma for the point, a comma for thousands, nothing else.
    expect(everyOfRate('1.5 an hour')).toBe(2400)
    expect(everyOfRate('1,5 an hour')).toBe(2400)
    expect(everyOfRate('1,250 a day')).toBe(69.12)
    expect(everyOfRate('1,2,3 a day')).toBeNull()
    // Only where the row is a time between arrivals.
    remount(<SpanField value={1800} onCommit={commit} />)
    commit.mockClear()
    enter(input(host), '10 a day')
    expect(commit).not.toHaveBeenCalled()
  })

  it('steps from a time between two rungs to the next rung, and stops at the ends', () => {
    expect(stepSpan(100, 1)).toBe(120)
    expect(stepSpan(100, -1)).toBe(60)
    expect(stepSpan(1, -1)).toBe(0)
    expect(stepSpan(1, -1, 1)).toBe(1)
    expect(stepSpan(0, 1)).toBe(1)
    expect(stepSpan(604_800, 1)).toBe(604_800)
    expect(stepSpan(3600, 1, 0, 3600)).toBe(3600)
  })

  it('is a list of the usual times in the floating toolbar, with a time of its own in its place', () => {
    const commit = vi.fn()
    const host = mount(<SpanField pick label="Takes" value={100} onCommit={commit} />)
    const select = host.querySelector('.k-select')!
    expect(select.getAttribute('aria-label')).toBe('Takes')
    expect(select.textContent).toContain('1.7 min')
    const listed = entries(select)
    expect(listed.slice(5, 9)).toEqual(['30 s', '1 min', '1.7 min', '2 min'])
    choose(select, '20 min')
    expect(commit).toHaveBeenCalledExactlyOnceWith(1200)
    remount(<SpanField pick value={null} zero="Only when asked" onCommit={commit} />)
    expect(host.querySelector('.k-select')!.textContent).toContain('Mixed')
    expect(entries(host.querySelector('.k-select')!)[0]).toBe('Only when asked')
  })

  it('opens that list on the side it is told (the toolbar stands above the shape), and below when it is told nothing', () => {
    /** No layout in jsdom: say where the list's button stands in the window (768 px tall), then open the list. */
    const sideOf = (host: HTMLElement): string | undefined => {
      const trigger = host.querySelector<HTMLButtonElement>('[role="combobox"]')!
      trigger.getBoundingClientRect = () => new DOMRect(100, 400, 120, 28)
      act(() => trigger.click())
      const side = document.querySelector<HTMLElement>('[role="listbox"]')?.dataset.side
      act(() => trigger.click())
      return side
    }
    expect(sideOf(mount(<SpanField pick label="Takes" value={60} onCommit={() => {}} />))).toBe('bottom')
    unmountAll()
    expect(sideOf(mount(<SpanField pick side="top" label="Takes" value={60} onCommit={() => {}} />))).toBe('top')
    unmountAll()
    expect(sideOf(mount(<KindSelect side="top" label="Sends" value="task" kinds={WORK_KINDS} onCommit={() => {}} />))).toBe('top')
    unmountAll()
    expect(sideOf(mount(<KindSelect label="Sends" value="task" kinds={WORK_KINDS} onCommit={() => {}} />))).toBe('bottom')
  })
})

describe('a count', () => {
  it('shows the number with the word for what is counted, and one of them in the singular', () => {
    const host = mount(<CountField value={2} unit="people" onCommit={() => {}} />)
    expect(input(host).value).toBe('2')
    expect(host.querySelector('.bf-unit')?.textContent).toBe('people')
    remount(<CountField value={1} unit="people" onCommit={() => {}} />)
    expect(host.querySelector('.bf-unit')?.textContent).toBe('person')
    remount(<CountField value={60_000} unit="tokens" onCommit={() => {}} />)
    expect(input(host).value).toBe('60,000')
    expect(unitWords('agents', 1)).toBe('agent')
    expect(unitWords('at a time', 1)).toBe('at a time')
    expect(unitWords('laps', 3)).toBe('laps')
  })

  it('reads 0 as the words of the field, alone, and reads them back', () => {
    const commit = vi.fn()
    const host = mount(<CountField value={0} zero="no limit" unit="people" onCommit={commit} />)
    expect(input(host).value).toBe('no limit')
    expect(host.querySelector('.bf-unit')).toBeNull()
    remount(<CountField value={3} zero="never" unit="laps" onCommit={commit} />)
    enter(input(host), 'Never')
    expect(commit).toHaveBeenLastCalledWith(0)
    enter(input(host), '0')
    expect(commit).toHaveBeenLastCalledWith(0)
  })

  it('reads what is typed, whole, and holds it to its limits', () => {
    const commit = vi.fn()
    const host = mount(<CountField value={1} zero="no limit" onCommit={commit} />)
    enter(input(host), '2')
    expect(commit).toHaveBeenLastCalledWith(2)
    enter(input(host), '1,000')
    expect(commit).toHaveBeenLastCalledWith(1000)
    enter(input(host), '2.6')
    expect(commit).toHaveBeenLastCalledWith(3)
    enter(input(host), '1000000')
    expect(commit).toHaveBeenLastCalledWith(FACTORY_LIMITS.workers)
    enter(input(host), 'no limit')
    expect(commit).toHaveBeenLastCalledWith(0)
    commit.mockClear()
    for (const text of ['abc', '-3', '']) enter(input(host), text)
    expect(commit).not.toHaveBeenCalled()
    expect(input(host).value).toBe('1')
    remount(<CountField value={1} min={1} max={1000} onCommit={commit} />)
    enter(input(host), '5000')
    expect(commit).toHaveBeenLastCalledWith(1000)
    enter(input(host), '0')
    expect(commit).toHaveBeenCalledTimes(1)
  })

  it('steps by one, by ten with Shift, and not below its least', () => {
    const commit = vi.fn()
    const host = mount(<CountField value={1} onCommit={commit} />)
    type(input(host), '1')
    key(input(host), 'ArrowUp')
    expect(commit).toHaveBeenLastCalledWith(2)
    key(input(host), 'ArrowUp', { shiftKey: true })
    expect(commit).toHaveBeenLastCalledWith(11)
    key(input(host), 'ArrowDown')
    expect(commit).toHaveBeenLastCalledWith(0)
    remount(<CountField value={0} onCommit={commit} />)
    commit.mockClear()
    key(input(host), 'ArrowDown')
    expect(commit).not.toHaveBeenCalled()
  })

  it('reads "Mixed", steps nowhere from it, and hands over what is typed', () => {
    const commit = vi.fn()
    const host = mount(<CountField value={null} unit="agents" onCommit={commit} />)
    expect(input(host).placeholder).toBe('Mixed')
    key(input(host), 'ArrowUp')
    leave(input(host))
    expect(commit).not.toHaveBeenCalled()
    enter(input(host), '4')
    expect(commit).toHaveBeenCalledExactlyOnceWith(4)
  })

  it('names itself where no row does, and has "×" before it in the toolbar', () => {
    const host = mount(<CountField value={2} label="At once" prefix="×" onCommit={() => {}} />)
    expect(input(host).getAttribute('aria-label')).toBe('At once')
    expect(host.querySelector('.bf-prefix')?.textContent).toBe('×')
  })

  it('hands over what was typed when it goes away with the keyboard in it', () => {
    const commit = vi.fn()
    const host = mount(<CountField value={1} onCommit={commit} />)
    type(input(host), '7')
    unmountAll()
    expect(commit).toHaveBeenCalledExactlyOnceWith(7)
  })

  it('is one and the same box when its unit goes at 0 and comes back: the keyboard and a held key stay in it', () => {
    const commit = vi.fn()
    const start = vi.fn()
    const end = vi.fn()
    const props = { zero: 'no limit', unit: 'people', onCommit: commit, onChangeStart: start, onChangeEnd: end }
    const host = mount(<CountField value={1} {...props} />)
    const field = input(host)
    act(() => field.focus())
    act(() => {
      field.dispatchEvent(new KeyboardEvent('keydown', { key: 'ArrowDown', bubbles: true, cancelable: true }))
    })
    expect(commit).toHaveBeenLastCalledWith(0)
    remount(<CountField value={0} {...props} />)
    expect(input(host)).toBe(field)
    expect(document.activeElement).toBe(field)
    expect(field.value).toBe('no limit')
    expect(host.querySelector('.bf-unit')).toBeNull()
    expect(end).not.toHaveBeenCalled()
    act(() => {
      field.dispatchEvent(new KeyboardEvent('keyup', { key: 'ArrowDown', bubbles: true }))
    })
    expect(start).toHaveBeenCalledTimes(1)
    expect(end).toHaveBeenCalledTimes(1)

    // Back up from "no limit", and from "Mixed" (an empty unit keeps its place) to a number: still that box.
    remount(<CountField value={2} {...props} />)
    expect(host.querySelector('.bf-unit')?.textContent).toBe('people')
    remount(<CountField value={null} {...props} unit="" />)
    expect(host.querySelector('.bf-unit')).toBeNull()
    remount(<CountField value={3} {...props} />)
    expect(input(host)).toBe(field)
    expect(document.activeElement).toBe(field)
  })

  it('ends the held key when it goes away with the key down, so that no undo step stays open', () => {
    const start = vi.fn()
    const end = vi.fn()
    const host = mount(<CountField value={3} onCommit={() => {}} onChangeStart={start} onChangeEnd={end} />)
    act(() => {
      input(host).dispatchEvent(new KeyboardEvent('keydown', { key: 'ArrowDown', bubbles: true, cancelable: true }))
    })
    expect(start).toHaveBeenCalledTimes(1)
    expect(end).not.toHaveBeenCalled()
    unmountAll()
    expect(end).toHaveBeenCalledTimes(1)
  })

  it('hands over a usual value that is typed again as it stands, and only a usual one', () => {
    const commit = vi.fn()
    const host = mount(<CountField value={1} unit="agents" onCommit={commit} />)
    enter(input(host), '2')
    expect(commit).toHaveBeenCalledExactlyOnceWith(2)
    // The person's own, typed again: no edit.
    remount(<CountField value={2} unit="agents" onCommit={commit} />)
    type(input(host), '3')
    enter(input(host), '2')
    expect(commit).toHaveBeenCalledTimes(1)
    // The usual one: untouched it stays usual; typed and entered it is handed over as it is.
    remount(<CountField value={2} unit="agents" unset onCommit={commit} />)
    leave(input(host))
    act(() => input(host).focus())
    key(input(host), 'Enter')
    expect(commit).toHaveBeenCalledTimes(1)
    type(input(host), '3')
    enter(input(host), '2')
    expect(commit).toHaveBeenCalledTimes(2)
    expect(commit).toHaveBeenLastCalledWith(2)
    // "2" typed over "2" changes no text, and is typed all the same.
    enter(input(host), '2')
    expect(commit).toHaveBeenCalledTimes(3)
    // Typed and left without Enter (Tab, a click elsewhere), with the text as it was: said as well. A usual value
    // a person typed is theirs however they leave the field (the second check of the panel, and the design's 4).
    type(input(host), '2')
    leave(input(host))
    expect(commit).toHaveBeenCalledTimes(4)
    expect(commit).toHaveBeenLastCalledWith(2)
    // Left with nothing typed, it stays the usual one; and so does a value that is the person's own already.
    act(() => input(host).focus())
    leave(input(host))
    expect(commit).toHaveBeenCalledTimes(4)
    remount(<CountField value={2} unit="agents" onCommit={commit} />)
    type(input(host), '2')
    leave(input(host))
    expect(commit).toHaveBeenCalledTimes(4)
  })

  it('a usual value typed again and left is handed over once, not once for the leaving and once for the change', () => {
    const commit = vi.fn()
    const host = mount(<SpanField value={600} unset onCommit={commit} />)
    // Another time, left with Tab: the one edit the kit reports.
    type(input(host), '20 min')
    leave(input(host))
    expect(commit).toHaveBeenCalledExactlyOnceWith(1200)
    // The usual time typed again as it stands: theirs now, said once.
    commit.mockClear()
    remount(<SpanField value={600} unset onCommit={commit} />)
    type(input(host), '10 min')
    leave(input(host))
    expect(commit).toHaveBeenCalledExactlyOnceWith(600)
    // "Mixed" typed over nothing is nothing.
    commit.mockClear()
    remount(<SpanField value={null} unset onCommit={commit} />)
    type(input(host), '')
    leave(input(host))
    expect(commit).not.toHaveBeenCalled()
  })

  it('reads a letter for thousands, millions and billions only where it is told to: tokens, not people', () => {
    const commit = vi.fn()
    // As a count of tokens is typed: "20k" is twenty thousand.
    const tokens = mount(<CountField value={1} unit="tokens" max={FACTORY_LIMITS.tokens} letters onCommit={commit} />)
    enter(input(tokens), '20k')
    expect(commit).toHaveBeenLastCalledWith(20_000)
    enter(input(tokens), '1.5M')
    expect(commit).toHaveBeenLastCalledWith(1_500_000)
    // A count of anything else: "6m" was more likely six minutes in the wrong row. It is not read, and the old value stays.
    commit.mockClear()
    const people = mount(<CountField value={3} unit="people" letters={false} onCommit={commit} />)
    for (const text of ['6m', '20k', '20 k', '1.2B', '6 m']) {
      enter(input(people), text)
      expect(commit, text).not.toHaveBeenCalled()
      expect(input(people).value, text).toBe('3')
    }
    // A plain number, its unit, the words in full and the word for nothing still read.
    enter(input(people), '6')
    expect(commit).toHaveBeenLastCalledWith(6)
    enter(input(people), '12 people')
    expect(commit).toHaveBeenLastCalledWith(12)
    enter(input(people), '3 thousand')
    expect(commit).toHaveBeenLastCalledWith(3000)
  })

  it('reads no such letter in a count that says nothing about letters: "6m" in "Times" is not six million', () => {
    const commit = vi.fn()
    // As the connector's "Times" mounts it: a count of calls, held to the most a file holds.
    const times = mount(<CountField value={8} unit="in one visit" max={FACTORY_LIMITS.times} onCommit={commit} />)
    for (const text of ['6m', '20k', '1.2B', '20 min', 'abc', '-3']) {
      enter(input(times), text)
      expect(commit, text).not.toHaveBeenCalled()
      expect(input(times).value, text).toBe('8')
    }
    enter(input(times), '12')
    expect(commit).toHaveBeenCalledExactlyOnceWith(12)
  })

  it('a weight may have a fraction: shown as it is stored, typed with a point or a comma, stepped to the next whole number', () => {
    const commit = vi.fn()
    const host = mount(<CountField value={0.5} max={100} fraction={2} letters={false} onCommit={commit} />)
    expect(input(host).value).toBe('0.5')
    enter(input(host), '2')
    expect(commit).toHaveBeenLastCalledWith(2)
    enter(input(host), '0.25')
    expect(commit).toHaveBeenLastCalledWith(0.25)
    enter(input(host), '1,5')
    expect(commit).toHaveBeenLastCalledWith(1.5)
    enter(input(host), '250')
    expect(commit).toHaveBeenLastCalledWith(100)
    commit.mockClear()
    for (const text of ['abc', '-1', '2k', '20%']) enter(input(host), text)
    expect(commit).not.toHaveBeenCalled()
    key(input(host), 'ArrowUp')
    expect(commit).toHaveBeenLastCalledWith(1)
    key(input(host), 'ArrowDown')
    expect(commit).toHaveBeenLastCalledWith(0)
    // A whole count stays whole: "2.6" people are three.
    commit.mockClear()
    enter(input(mount(<CountField value={1} unit="people" onCommit={commit} />)), '2.6')
    expect(commit).toHaveBeenCalledExactlyOnceWith(3)
  })

  it('hands the value itself over for its own words, not what the words round to', () => {
    const commit = vi.fn()
    const host = mount(<ShareField value={1 / 3} unset onCommit={commit} />)
    enter(input(host), '33%')
    expect(commit).toHaveBeenCalledExactlyOnceWith(1 / 3)
  })
})

describe('a share', () => {
  it('shows a percentage and reads one, with or without its sign', () => {
    const commit = vi.fn()
    const host = mount(<ShareField value={0.8} unit="of visits" onCommit={commit} />)
    expect(input(host).value).toBe('80%')
    expect(host.querySelector('.bf-unit')?.textContent).toBe('of visits')
    enter(input(host), '70')
    expect(commit).toHaveBeenLastCalledWith(0.7)
    enter(input(host), '65%')
    expect(commit).toHaveBeenLastCalledWith(0.65)
    enter(input(host), '0.5')
    expect(commit).toHaveBeenLastCalledWith(0.5)
    enter(input(host), '250')
    expect(commit).toHaveBeenLastCalledWith(1)
    // A whole number typed into a field of percentages is a percentage.
    enter(input(host), '1')
    expect(commit).toHaveBeenLastCalledWith(0.01)
    enter(input(host), '1 in 4')
    expect(commit).toHaveBeenLastCalledWith(0.25)
    commit.mockClear()
    for (const text of ['abc', '-20']) enter(input(host), text)
    expect(commit).not.toHaveBeenCalled()
  })

  it('steps by one in a hundred, by ten with Shift, between none and all', () => {
    const commit = vi.fn()
    const host = mount(<ShareField value={0.92} onCommit={commit} />)
    type(input(host), '92%')
    key(input(host), 'ArrowUp')
    expect(commit).toHaveBeenLastCalledWith(0.93)
    key(input(host), 'ArrowUp', { shiftKey: true })
    expect(commit).toHaveBeenLastCalledWith(1)
    key(input(host), 'ArrowDown', { shiftKey: true })
    expect(commit).toHaveBeenLastCalledWith(0.82)
  })

  it('is one and the same box when its words go for "Mixed" and come back with a number: the keyboard stays in it', () => {
    const host = mount(<ShareField value={0.1} unit="of visits" onCommit={() => {}} />)
    const field = input(host)
    act(() => field.focus())
    expect(host.querySelector('.bf-unit')?.textContent).toBe('of visits')
    // An empty unit says nothing and keeps its place: "Mixed", not "Mixed of visits".
    remount(<ShareField value={null} unit="" onCommit={() => {}} />)
    expect(host.querySelector('.bf-unit')).toBeNull()
    expect(input(host)).toBe(field)
    expect(field.placeholder).toBe('Mixed')
    remount(<ShareField value={0.25} unit="of visits" onCommit={() => {}} />)
    expect(input(host)).toBe(field)
    expect(document.activeElement).toBe(field)
    expect(field.value).toBe('25%')
    // With no unit at all it is the bare box, as in a line of "Ends as".
    const bare = mount(<ShareField value={0.5} onCommit={() => {}} />)
    expect(bare.querySelector('.bf-with-unit')).toBeNull()
  })
})

describe('a sum of money', () => {
  it('shows dollars and reads them', () => {
    const commit = vi.fn()
    const host = mount(<MoneyField value={0.9} unit="a visit" onCommit={commit} />)
    expect(input(host).value).toBe('$0.90')
    expect(host.querySelector('.bf-unit')?.textContent).toBe('a visit')
    enter(input(host), '$1.25')
    expect(commit).toHaveBeenLastCalledWith(1.25)
    enter(input(host), '500')
    expect(commit).toHaveBeenLastCalledWith(500)
    enter(input(host), '99999999999')
    expect(commit).toHaveBeenLastCalledWith(FACTORY_LIMITS.money)
    commit.mockClear()
    for (const text of ['abc', '-1']) enter(input(host), text)
    expect(commit).not.toHaveBeenCalled()
  })

  it('says what nothing means for a budget, and steps by a tenth of its size', () => {
    const commit = vi.fn()
    const host = mount(<MoneyField value={0} zero="no limit" unit="in a run" onCommit={commit} />)
    expect(input(host).value).toBe('no limit')
    expect(host.querySelector('.bf-unit')).toBeNull()
    remount(<MoneyField value={500} zero="no limit" onCommit={commit} />)
    type(input(host), '$500')
    key(input(host), 'ArrowUp')
    expect(commit).toHaveBeenLastCalledWith(510)
    remount(<MoneyField value={0.3} onCommit={commit} />)
    key(input(host), 'ArrowDown')
    expect(commit).toHaveBeenLastCalledWith(0.2)
  })
})

describe('a kind of work', () => {
  const kinds = WORK_KINDS.slice(0, 5)

  it('lists the kinds with their colour and glyph, the usual one first', () => {
    const commit = vi.fn()
    const host = mount(<KindSelect value="task" kinds={kinds} usual="task" none="It leaves as it came" onCommit={commit} />)
    const select = host.querySelector('.k-select')!
    expect(select.textContent).toContain('task')
    expect(select.querySelector('.bf-kind svg')).not.toBeNull()
    expect(entries(select)).toEqual(['It leaves as it came', 'task', 'request', 'event', 'signal', 'spec'])
    choose(select, 'event')
    expect(commit).toHaveBeenCalledExactlyOnceWith('event')
    choose(select, 'It leaves as it came')
    expect(commit).toHaveBeenLastCalledWith('')
  })

  it('takes its entries and their words from a row, and reads "Mixed"', () => {
    const host = mount(
      <KindSelect
        value={null}
        kinds={kinds}
        options={[
          { value: '', label: 'What it was' },
          { value: 'spec', label: 'spec' },
          { value: 'request', label: 'Reads' },
        ]}
        onCommit={() => {}}
      />,
    )
    const select = host.querySelector('.k-select')!
    expect(select.textContent).toContain('Mixed')
    expect(entries(select)).toEqual(['What it was', 'spec', 'Reads'])
  })
})

describe('the ways a visit can end', () => {
  const names = (host: HTMLElement) => [...host.querySelectorAll('.bf-outcome__name')].map((el) => el.textContent)
  const shares = (host: HTMLElement) => [...host.querySelectorAll<HTMLInputElement>('.bf-outcome input')].map((el) => el.value)

  it('has one line an outcome, said in words, in the colour of its tone, with its share', () => {
    const host = mount(<OutcomesField outcomes={{ approved: 0.8, changed: 0.2, timedOut: 0 }} onChange={() => {}} />)
    // "changed" is said "sent back with changes", as every list says it (the core's 2.4).
    expect(names(host)).toEqual(['approved', 'sent back with changes', 'timed out'])
    expect(shares(host)).toEqual(['80%', '20%', '0%'])
    const tones = [...host.querySelectorAll<HTMLElement>('.bf-outcome__name')].map((el) => el.style.getPropertyValue('--bf-tone'))
    expect(tones).toEqual(['#2fc55e', '#ffb627', '#ff6b63'])
  })

  it('says "Always done" for none, and "Mixed" when the selected shapes differ', () => {
    const host = mount(<OutcomesField outcomes={{}} onChange={() => {}} />)
    expect(host.textContent).toContain('Always done')
    remount(<OutcomesField outcomes={null} onChange={() => {}} />)
    expect(host.textContent).toBe('Mixed')
  })

  it('has a line for every way shapes that differ can end, and makes an edit on each one’s own', () => {
    type Outcomes = Record<string, number>
    const theirs: Outcomes[] = [{ approved: 0.8, changed: 0.2 }, { approved: 0.8, failed: 0.2 }, {}]
    let made: (own: Outcomes) => Outcomes = (own) => own
    const edit = (own: Outcomes): Outcomes => made(own)
    const whole = vi.fn()
    const host = mount(
      <OutcomesField
        outcomes={null}
        onChange={whole}
        ofEach={theirs}
        onEach={(next) => {
          made = next
        }}
      />,
    )
    expect(host.querySelector('.bf-note')?.textContent).toBe('Mixed')
    expect(names(host)).toEqual(['approved', 'sent back with changes', 'failed'])
    // No share is agreed on by all three: the third cannot end in any of these ways.
    expect(shares(host)).toEqual(['', '', ''])
    expect([...host.querySelectorAll<HTMLInputElement>('.bf-outcome input')].map((el) => el.placeholder)).toEqual(['Mixed', 'Mixed', 'Mixed'])

    // A share typed goes to each: the one that had the way keeps its others, the ones that had not get it.
    enter(host.querySelectorAll<HTMLInputElement>('.bf-outcome input')[1], '30')
    const after = theirs.map(edit)
    expect(after[0]).toEqual({ approved: 0.7, changed: 0.3 })
    expect(after[1].changed).toBeCloseTo(0.3)
    expect(sum(after[1])).toBe(1)
    expect(after[2]).toEqual({ done: 0.7, changed: 0.3 })

    // A line's × takes the way from those that have it and leaves the others as they are.
    click(host.querySelector('[aria-label="Remove failed"]')!)
    expect(edit(theirs[1])).toEqual({ approved: 1 })
    expect(edit(theirs[0])).toBe(theirs[0])

    // "Another way" adds one to each.
    click(host.querySelector('.bf-another')!)
    click([...document.querySelectorAll('[role="menuitem"]')].find((el) => el.textContent?.trim() === 'rejected')!)
    expect(Object.keys(edit(theirs[0]))).toEqual(['approved', 'changed', 'rejected'])
    expect(edit(theirs[2])).toEqual({ done: 0.9, rejected: 0.1 })
    expect(whole).not.toHaveBeenCalled()
  })

  it('makes the other of two follow, and keeps the proportions of the others when there are more', () => {
    const change = vi.fn()
    const host = mount(<OutcomesField outcomes={{ approved: 0.8, changed: 0.2 }} onChange={change} />)
    enter(host.querySelector<HTMLInputElement>('.bf-outcome input')!, '70')
    expect(change).toHaveBeenLastCalledWith({ approved: 0.7, changed: 0.3 })
    remount(<OutcomesField outcomes={{ passed: 0.6, failed: 0.3, skipped: 0.1 }} onChange={change} />)
    enter(host.querySelector<HTMLInputElement>('.bf-outcome input')!, '20')
    const next = change.mock.lastCall![0] as Record<string, number>
    expect(next.passed).toBe(0.2)
    expect(next.failed / next.skipped).toBeCloseTo(3)
    expect(sum(next)).toBe(1)
    expect(Object.keys(next)).toEqual(['passed', 'failed', 'skipped'])
  })

  it('adds one of the standard names, and the shares still add up', () => {
    const change = vi.fn()
    const host = mount(<OutcomesField outcomes={{ approved: 0.8, changed: 0.2 }} onChange={change} />)
    click(host.querySelector('.bf-another')!)
    const offered = [...document.querySelectorAll('[role="menuitem"]')].map((el) => el.textContent?.trim())
    expect(offered).toContain('failed')
    expect(offered).toContain('timed out')
    expect(offered).not.toContain('approved')
    expect(offered[offered.length - 1]).toBe('A name of your own…')
    click([...document.querySelectorAll('[role="menuitem"]')].find((el) => el.textContent?.trim() === 'rejected')!)
    const next = change.mock.lastCall![0] as Record<string, number>
    expect(Object.keys(next)).toEqual(['approved', 'changed', 'rejected'])
    expect(next.rejected).toBe(0.1)
    expect(sum(next)).toBe(1)
  })

  it('adds a typed name, and refuses one a file would not keep or the shape already has', () => {
    const change = vi.fn()
    const host = mount(<OutcomesField outcomes={{ approved: 0.8, changed: 0.2 }} onChange={change} />)
    const own = () => {
      click(host.querySelector('.bf-another')!)
      click([...document.querySelectorAll('[role="menuitem"]')].find((el) => el.textContent?.trim() === 'A name of your own…')!)
      return host.querySelector<HTMLInputElement>('.bf-outcome--new input')!
    }
    const field = own()
    type(field, '2 late')
    expect(host.textContent).toContain('Up to 24 letters, digits or spaces, starting with a letter.')
    key(field, 'Enter')
    type(field, 'Approved')
    expect(host.textContent).toContain('It already ends that way.')
    key(field, 'Enter')
    expect(change).not.toHaveBeenCalled()
    enter(field, 'needs changes')
    const next = change.mock.lastCall![0] as Record<string, number>
    expect(Object.keys(next)).toEqual(['approved', 'changed', 'needs changes'])
    expect(sum(next)).toBe(1)
    expect(host.querySelector('.bf-outcome--new')).toBeNull()
  })

  it('gives a name up on Esc, and takes one that was typed when the box is left', () => {
    const change = vi.fn()
    const host = mount(<OutcomesField outcomes={{ approved: 0.8, changed: 0.2 }} onChange={change} />)
    const own = () => {
      click(host.querySelector('.bf-another')!)
      click([...document.querySelectorAll('[role="menuitem"]')].find((el) => el.textContent?.trim() === 'A name of your own…')!)
      return host.querySelector<HTMLInputElement>('.bf-outcome--new input')!
    }
    const field = own()
    type(field, 'escalated')
    key(field, 'Escape')
    expect(change).not.toHaveBeenCalled()
    expect(host.querySelector('.bf-outcome--new')).toBeNull()
    const again = own()
    expect(again.value).toBe('')
    type(again, 'escalated')
    leave(again)
    expect(Object.keys(change.mock.lastCall![0] as Record<string, number>)).toEqual(['approved', 'changed', 'escalated'])
  })

  it('removes a line with its ×, and gives its share to the others', () => {
    const change = vi.fn()
    const host = mount(<OutcomesField outcomes={{ approved: 0.7, changed: 0.2, rejected: 0.1 }} onChange={change} />)
    click(host.querySelector('[aria-label="Remove rejected"]')!)
    const next = change.mock.lastCall![0] as Record<string, number>
    expect(Object.keys(next)).toEqual(['approved', 'changed'])
    expect(sum(next)).toBe(1)
    remount(<OutcomesField outcomes={{ done: 1 }} onChange={change} />)
    click(host.querySelector('[aria-label="Remove done"]')!)
    expect(change).toHaveBeenLastCalledWith({})
  })

  it('offers no more than a file keeps', () => {
    const eight = Object.fromEntries(['a', 'b', 'c', 'd', 'e', 'f', 'g', 'h'].map((name) => [name, 0.125]))
    const host = mount(<OutcomesField outcomes={eight} onChange={() => {}} />)
    expect(host.querySelector<HTMLButtonElement>('.bf-another')!.disabled).toBe(true)
  })
})

describe('a row', () => {
  it('is in muted ink with no dot and no button while its value is the usual one', () => {
    const host = mount(
      <UsualRow label="Takes" own={false} usual="20 min" onUsual={() => {}}>
        <SpanField value={1200} onCommit={() => {}} />
      </UsualRow>,
    )
    const row = host.querySelector('.bf-row')!
    expect(row.classList.contains('is-usual')).toBe(true)
    expect(row.querySelector('.bf-dot')).toBeNull()
    expect(row.querySelector('.bf-row__back button')).toBeNull()
    expect(row.querySelector('.k-field__label')?.textContent).toBe('Takes')
  })

  it('is in ink with a dot once a person set it, and one button puts it back', () => {
    const back = vi.fn()
    const host = mount(
      <UsualRow label="At once" own usual="1" usualFor="a reviewer" onUsual={back}>
        <CountField value={2} onCommit={() => {}} />
      </UsualRow>,
    )
    const row = host.querySelector('.bf-row')!
    expect(row.classList.contains('is-own')).toBe(true)
    expect(row.querySelector('.bf-dot')).not.toBeNull()
    const button = row.querySelector<HTMLButtonElement>('.bf-row__back button')!
    expect(button.getAttribute('aria-label')).toBe('Use the usual: 1')
    click(button)
    expect(back).toHaveBeenCalledTimes(1)
    // The keyboard stays in the row.
    expect(document.activeElement).toBe(input(host))
    // The field is named by its row, and the row says that a person set it.
    const label = host.querySelector('.k-field__label')!
    expect(input(host).getAttribute('aria-labelledby')).toBe(label.id)
    expect(label.querySelector('[role="img"]')?.getAttribute('aria-label')).toBe('You set this:')
  })

  it('says whose usual it is', () => {
    expect(ownWords('1', 'a reviewer')).toBe('You set this. The usual for a reviewer is 1.')
    expect(ownWords('20 min')).toBe('You set this. The usual is 20 min.')
    expect(ownWords()).toBe('You set this.')
    expect(ownWords('A person', 'a coding agent')).toBe('You set this. The usual for a coding agent is a person.')
    expect(ownWords('$0.90')).toBe('You set this. The usual is $0.90.')
    expect(backWords('20 min')).toBe('Use the usual: 20 min')
    expect(backWords()).toBe('Use the usual')
  })

  it('carries the name a command looks for, and its hint', () => {
    const host = mount(
      <UsualRow label="Works" own={false} row="office" hint="Mon to Fri, 9 to 17">
        <span />
      </UsualRow>,
    )
    expect(host.querySelector('[data-build-row="office"]')).not.toBeNull()
    expect(host.querySelector('.k-field__hint')?.textContent).toBe('Mon to Fri, 9 to 17')
  })

  it('marks a control of the toolbar the same way', () => {
    const host = mount(
      <Ink own>
        <span />
      </Ink>,
    )
    expect(host.querySelector('.bf-ink.is-own')).not.toBeNull()
    remount(
      <Ink own={false}>
        <span />
      </Ink>,
    )
    expect(host.querySelector('.bf-ink.is-usual')).not.toBeNull()
  })
})

describe('a folded part', () => {
  it('is folded until asked for, and stays as it was left for the next selection', () => {
    const host = mount(
      <Fold id="more" title="More" hint="Not used in a run.">
        <p>inside</p>
      </Fold>,
    )
    const toggle = host.querySelector<HTMLButtonElement>('.bf-fold__toggle')!
    expect(toggle.getAttribute('aria-expanded')).toBe('false')
    expect(host.textContent).toContain('Not used in a run.')
    expect(host.textContent).not.toContain('inside')
    click(toggle)
    expect(host.textContent).toContain('inside')
    unmountAll()
    const again = mount(
      <Fold id="more" title="More">
        <p>inside</p>
      </Fold>,
    )
    expect(again.textContent).toContain('inside')
    expect(again.querySelector('.bf-fold__toggle')?.getAttribute('aria-expanded')).toBe('true')
  })
})

describe('the menu of rates beside "Every"', () => {
  const rates = (host: HTMLElement): HTMLButtonElement => host.querySelector<HTMLButtonElement>('.bf-rates')!
  const offered = (): string[] => [...document.querySelectorAll('[role="menuitemcheckbox"]')].map((el) => el.textContent?.trim() ?? '')
  const pick = (words: string): void => click([...document.querySelectorAll('[role="menuitemcheckbox"]')].find((el) => el.textContent?.trim() === words)!)

  it('says its rates as a rate is said everywhere, each with the time between two arrivals it stands for', () => {
    expect(rateChoices()).toEqual([
      { every: 3600, label: '1 an hour' },
      { every: 1800, label: '2 an hour' },
      { every: 8640, label: '10 a day' },
      { every: 86_400, label: '1 a day' },
    ])
    // Each is a rate the field reads back when it is typed.
    for (const { every, label } of rateChoices()) expect(everyOfRate(label), label).toBe(every)
  })

  it('stands beside a time between two arrivals only, named for what it does', () => {
    expect(rates(mount(<SpanField value={1200} onCommit={() => {}} />))).toBeNull()
    const host = mount(<SpanField rate value={1200} zero="Only when asked" onCommit={() => {}} />)
    expect(rates(host)).not.toBeNull()
    expect(rates(host).getAttribute('aria-label')).toBe('Pick a rate')
    click(rates(host))
    expect(offered()).toEqual(['1 an hour', '2 an hour', '10 a day', '1 a day'])
  })

  it('hands over the time a picked rate stands for, and ticks the rate in force', () => {
    const commit = vi.fn()
    const host = mount(<SpanField rate value={1200} zero="Only when asked" onCommit={commit} />)
    click(rates(host))
    pick('2 an hour')
    expect(commit).toHaveBeenCalledExactlyOnceWith(1800)
    remount(<SpanField rate value={1800} zero="Only when asked" onCommit={commit} />)
    expect(input(host).value).toBe('30 min')
    click(rates(host))
    const ticked = [...document.querySelectorAll('[role="menuitemcheckbox"][aria-checked="true"]')].map((el) => el.textContent?.trim())
    expect(ticked).toEqual(['2 an hour'])
    // The rate in force, picked again, is no edit; where nobody set it yet, it is theirs from then on.
    pick('2 an hour')
    expect(commit).toHaveBeenCalledTimes(1)
    remount(<SpanField rate unset value={1800} zero="Only when asked" onCommit={commit} />)
    click(rates(host))
    pick('2 an hour')
    expect(commit).toHaveBeenCalledTimes(2)
    expect(commit).toHaveBeenLastCalledWith(1800)
  })
})

describe('RunFieldRow: one row for one run number, for every view', () => {
  /** A small factory the engine reads: a trigger, a reviewer with two at once, a call made eight times. */
  const doc = factoryDoc(
    [
      { id: 'chat', role: 'source', by: 'system', every: 600 },
      { id: 'agent', by: 'agent', workers: 1, takes: 60, tokens: 20_000, cost: 0.3, outcomes: { done: 0.8, failed: 0.2 }, catches: 0.5, resumes: true },
      { id: 'model', by: 'system', takes: 2 },
    ],
    [
      { id: 'e1', from: 'chat', to: 'agent' },
      { id: 'e2', from: 'agent', to: 'model', role: 'call', times: 8 },
    ],
  )
  const graph = readFactory(doc)
  const all = (id: string): RunField[] => {
    const target = graph.stations.get(id) ?? graph.links.get(id)
    if (!target) throw new Error(`nothing called ${id}`)
    const { first, more } = runFields(target, graph, doc)
    return [...first, ...more]
  }
  const fieldOf = (id: string, key: string, kind?: RunField['kind']): RunField => {
    const field = all(id).find((each) => each.key === key && (kind === undefined || each.kind === kind))
    if (!field) throw new Error(`no field ${key} of ${id}`)
    return field
  }
  const row = (host: HTMLElement): HTMLElement => host.querySelector<HTMLElement>('.bf-row')!

  it('draws a row for every kind of field, named by its label and marked with its key', () => {
    const kinds = new Set<string>()
    for (const id of ['chat', 'agent', 'e1', 'e2']) {
      for (const field of all(id)) {
        kinds.add(field.kind)
        const host = mount(<RunFieldRow field={field} onChange={() => {}} />)
        expect(row(host).dataset.buildRow, `${id}: ${field.key}`).toBe(field.key)
        expect(host.querySelector('.k-field__label')?.textContent, `${id}: ${field.key}`).toContain(field.label)
        expect(host.querySelector('.bf-row__value')?.children.length, `${id}: ${field.key}`).toBeGreaterThan(0)
        unmountAll()
      }
    }
    expect([...kinds].sort()).toEqual(['count', 'kind', 'money', 'outcomes', 'select', 'share', 'span', 'switch', 'tokens'])
  })

  it('a count: the number and its word, "1 agent" for one, and ↑ hands over the next number at once', () => {
    const change = vi.fn()
    const workers = fieldOf('agent', 'workers')
    const host = mount(<RunFieldRow field={workers} onChange={change} />)
    expect(input(host).value).toBe('1')
    expect(host.querySelector('.bf-unit')?.textContent).toBe('agent')
    key(input(host), 'ArrowUp')
    expect(change).toHaveBeenCalledExactlyOnceWith(2)
    remount(<RunFieldRow field={{ ...workers, value: 2, set: true }} onChange={change} />)
    expect(input(host).value).toBe('2')
    expect(host.querySelector('.bf-unit')?.textContent).toBe('agents')
    key(input(host), 'ArrowDown')
    expect(change).toHaveBeenLastCalledWith(1)
    // What 0 reads as, typed back or stepped to.
    enter(input(host), 'no limit')
    expect(change).toHaveBeenLastCalledWith(0)
    remount(<RunFieldRow field={{ ...workers, value: 0, set: true }} onChange={change} />)
    expect(input(host).value).toBe('no limit')
    expect(host.querySelector('.bf-unit')).toBeNull()
  })

  it('reads what is typed as the Design tab does, and keeps the old value for what cannot be read', () => {
    const change = vi.fn()
    const takes = mount(<RunFieldRow field={fieldOf('agent', 'takes')} onChange={change} />)
    enter(input(takes), '20 min')
    expect(change).toHaveBeenLastCalledWith(1200)
    enter(input(takes), '6m')
    expect(change).toHaveBeenLastCalledWith(360)
    change.mockClear()
    for (const text of ['no limit', 'abc', '-5']) {
      enter(input(takes), text)
      expect(change, text).not.toHaveBeenCalled()
    }
    expect(input(takes).value).toBe('1 min')
    // "6m" in a count of agents is not six million: it is not read. Nor is a word or a number below nothing.
    const workers = mount(<RunFieldRow field={fieldOf('agent', 'workers')} onChange={change} />)
    for (const text of ['6m', '20 min', 'abc', '-2']) {
      enter(input(workers), text)
      expect(change, text).not.toHaveBeenCalled()
    }
    expect(input(workers).value).toBe('1')
    enter(input(workers), 'no limit')
    expect(change).toHaveBeenCalledExactlyOnceWith(0)
    // Tokens are said with a letter, so they are read with one.
    const tokens = mount(<RunFieldRow field={fieldOf('agent', 'tokens')} onChange={change} />)
    enter(input(tokens), '60k')
    expect(change).toHaveBeenLastCalledWith(60_000)
    const cost = mount(<RunFieldRow field={fieldOf('agent', 'cost')} onChange={change} />)
    enter(input(cost), '$0.90')
    expect(change).toHaveBeenLastCalledWith(0.9)
    expect(cost.querySelector('.bf-unit')?.textContent).toBe('a visit')
    const catches = mount(<RunFieldRow field={fieldOf('agent', 'catches')} onChange={change} />)
    expect(input(catches).value).toBe('50%')
    enter(input(catches), '70')
    expect(change).toHaveBeenLastCalledWith(0.7)
  })

  it('a time steps along the ladder the field brings', () => {
    const change = vi.fn()
    const takes = fieldOf('agent', 'takes')
    const host = mount(<RunFieldRow field={takes} onChange={change} />)
    key(input(host), 'ArrowUp')
    expect(change).toHaveBeenLastCalledWith(120)
    remount(<RunFieldRow field={{ ...takes, steps: [10, 100, 1000] }} onChange={change} />)
    key(input(host), 'ArrowUp')
    expect(change).toHaveBeenLastCalledWith(100)
    key(input(host), 'ArrowDown')
    expect(change).toHaveBeenLastCalledWith(10)
  })

  it('"Every" reads a rate and has the menu of rates beside it', () => {
    const change = vi.fn()
    const host = mount(<RunFieldRow field={fieldOf('chat', 'every')} onChange={change} />)
    expect(input(host).value).toBe('10 min')
    enter(input(host), '2 an hour')
    expect(change).toHaveBeenLastCalledWith(1800)
    click(host.querySelector('.bf-rates')!)
    click([...document.querySelectorAll('[role="menuitemcheckbox"]')].find((el) => el.textContent?.trim() === '1 a day')!)
    expect(change).toHaveBeenLastCalledWith(86_400)
    expect(mount(<RunFieldRow field={fieldOf('agent', 'takes')} onChange={change} />).querySelector('.bf-rates')).toBeNull()
  })

  it('a select hands over the choice as the model holds it; a choice of yes or no as true or false', () => {
    const change = vi.fn()
    const by = mount(<RunFieldRow field={fieldOf('agent', 'by')} onChange={change} />)
    expect(by.querySelector('.k-select')?.textContent).toContain('An agent')
    choose(by.querySelector('.k-select')!, 'A person')
    expect(change).toHaveBeenLastCalledWith('person')
    // The choice in force, chosen again, is no edit.
    change.mockClear()
    choose(by.querySelector('.k-select')!, 'An agent')
    expect(change).not.toHaveBeenCalled()
    const resumes = fieldOf('agent', 'resumes')
    expect(resumes.value).toBe(true)
    const host = mount(<RunFieldRow field={resumes} onChange={change} />)
    expect(host.querySelector('.k-select')?.textContent).toContain('Carries on where it was')
    choose(host.querySelector('.k-select')!, 'Starts again')
    expect(change).toHaveBeenLastCalledWith(false)
    remount(<RunFieldRow field={{ ...resumes, value: false, set: true }} onChange={change} />)
    expect(host.querySelector('.k-select')?.textContent).toContain('Starts again')
    choose(host.querySelector('.k-select')!, 'Carries on where it was')
    expect(change).toHaveBeenLastCalledWith(true)
    // A number among the choices is handed over as that number.
    const varies = mount(<RunFieldRow field={fieldOf('agent', 'varies', 'select')} onChange={change} />)
    choose(varies.querySelector('.k-select')!, 'Sometimes much longer')
    expect(change).toHaveBeenLastCalledWith(1)
  })

  it('a kind of work is chosen by name and handed over by id, with the tile of each kind', () => {
    const change = vi.fn()
    const host = mount(<RunFieldRow field={fieldOf('e1', 'only')} onChange={change} />)
    expect(host.querySelector('.k-select')?.textContent).toContain('Any kind of work')
    click(host.querySelector('.k-select')!)
    expect(document.querySelectorAll('[role="option"] .bf-kind').length).toBe(WORK_KINDS.length)
    click(host.querySelector('.k-select')!)
    choose(host.querySelector('.k-select')!, 'pull request')
    expect(change).toHaveBeenCalledExactlyOnceWith('pull-request')
  })

  it('a switch hands over on and off', () => {
    const change = vi.fn()
    const parks = fieldOf('e2', 'parks')
    const host = mount(<RunFieldRow field={parks} onChange={change} />)
    const box = host.querySelector<HTMLInputElement>('input[role="switch"]')!
    expect(box.checked).toBe(false)
    click(box)
    expect(change).toHaveBeenCalledExactlyOnceWith(true)
    remount(<RunFieldRow field={{ ...parks, value: true, set: true }} onChange={change} />)
    expect(host.querySelector<HTMLInputElement>('input[role="switch"]')!.checked).toBe(true)
  })

  it('outcomes are handed over whole, still adding up', () => {
    const change = vi.fn()
    const host = mount(<RunFieldRow field={fieldOf('agent', 'outcomes')} onChange={change} />)
    const shares = [...host.querySelectorAll<HTMLInputElement>('.bf-outcome input')]
    expect(shares.map((each) => each.value)).toEqual(['80%', '20%'])
    enter(shares[1], '30')
    expect(change).toHaveBeenCalledExactlyOnceWith({ done: 0.7, failed: 0.3 })
  })

  it('is muted while the value is the usual one, and in ink with a dot once a person set it', () => {
    const takes = fieldOf('agent', 'takes')
    expect(takes.set).toBe(true)
    const own = mount(<RunFieldRow field={takes} onChange={() => {}} />)
    expect(row(own).classList.contains('is-own')).toBe(true)
    expect(own.querySelector('.bf-dot')).not.toBeNull()
    const usual = mount(<RunFieldRow field={{ ...takes, set: false }} onChange={() => {}} />)
    expect(row(usual).classList.contains('is-usual')).toBe(true)
    expect(usual.querySelector('.bf-dot')).toBeNull()
    expect(usual.querySelector('.bf-row__back button')).toBeNull()
  })

  it('"Use the usual" says the usual value and hands over undefined', () => {
    const change = vi.fn()
    const takes = { ...fieldOf('agent', 'takes'), value: 60, usual: 120, set: true }
    const host = mount(<RunFieldRow field={takes} onChange={change} />)
    const back = host.querySelector<HTMLButtonElement>('.bf-row__back button')!
    expect(back.getAttribute('aria-label')).toBe('Use the usual: 2 min')
    click(back)
    expect(change).toHaveBeenCalledExactlyOnceWith(undefined)
    // The usual of a choice and of a count is said in the row's own words.
    const by = mount(<RunFieldRow field={{ ...fieldOf('agent', 'by'), value: 'person', usual: 'agent', set: true }} onChange={change} />)
    expect(by.querySelector('.bf-row__back button')?.getAttribute('aria-label')).toBe('Use the usual: An agent')
    const workers = mount(<RunFieldRow field={{ ...fieldOf('agent', 'workers'), value: 3, usual: 0, set: true }} onChange={change} />)
    expect(workers.querySelector('.bf-row__back button')?.getAttribute('aria-label')).toBe('Use the usual: no limit')
  })

  it('a usual value typed again as it stands is handed over, with Enter and on leaving', () => {
    const change = vi.fn()
    const takes = { ...fieldOf('agent', 'takes'), set: false }
    const host = mount(<RunFieldRow field={takes} onChange={change} />)
    enter(input(host), '1 min')
    expect(change).toHaveBeenCalledExactlyOnceWith(60)
    type(input(host), '1 min')
    leave(input(host))
    expect(change).toHaveBeenCalledTimes(2)
    // Once it is the person's own, typing it again is no edit.
    remount(<RunFieldRow field={{ ...takes, set: true }} onChange={change} />)
    enter(input(host), '1 min')
    expect(change).toHaveBeenCalledTimes(2)
  })

  it('reads "Mixed" for no single value, with no word after it', () => {
    const host = mount(<RunFieldRow field={{ ...fieldOf('agent', 'workers'), value: null }} onChange={() => {}} />)
    expect(input(host).value).toBe('')
    expect(input(host).placeholder).toBe('Mixed')
    expect(host.querySelector('.bf-unit')).toBeNull()
    const by = mount(<RunFieldRow field={{ ...fieldOf('agent', 'by'), value: null }} onChange={() => {}} />)
    expect(by.querySelector('.k-select')?.textContent).toContain('Mixed')
    const parks = mount(<RunFieldRow field={{ ...fieldOf('e2', 'parks'), value: null }} onChange={() => {}} />)
    expect(parks.textContent).toContain('Mixed')
    // A share: "Mixed", not "Mixed of visits", and the box is the same one when a number comes.
    const flaws = fieldOf('agent', 'flaws')
    expect(flaws.unit).toBe('of visits')
    const share = mount(<RunFieldRow field={{ ...flaws, value: null }} onChange={() => {}} />)
    const box = input(share)
    expect(box.placeholder).toBe('Mixed')
    expect(share.querySelector('.bf-unit')).toBeNull()
    remount(<RunFieldRow field={{ ...flaws, value: 0.2 }} onChange={() => {}} />)
    expect(input(share)).toBe(box)
    expect(share.querySelector('.bf-unit')?.textContent).toBe('of visits')
  })

  it('has its line under it, and none when compact', () => {
    const catches = fieldOf('agent', 'catches')
    expect(catches.hint).toBe('The chance that wrong work is caught here and ends as failed.')
    const full = mount(<RunFieldRow field={catches} onChange={() => {}} />)
    expect(full.textContent).toContain('The chance that wrong work is caught here and ends as failed.')
    expect(row(full).classList.contains('bf-row--compact')).toBe(false)
    const compact = mount(<RunFieldRow field={catches} onChange={() => {}} compact />)
    expect(compact.textContent).not.toContain('The chance that wrong work')
    expect(row(compact).classList.contains('bf-row--compact')).toBe(true)
    expect(compact.querySelector('.k-input--sm')).not.toBeNull()
  })

  it('a hand-off\'s share is a weight: a number that may have a fraction, with no percentage', () => {
    const change = vi.fn()
    const share: RunField = { key: 'share', label: 'Share', kind: 'count', value: 0.5, usual: 1, set: true, min: 0, max: 100, hint: '1 in 3: 33% of failed work goes this way.' }
    const host = mount(<RunFieldRow field={share} onChange={change} />)
    expect(input(host).value).toBe('0.5')
    enter(input(host), '2')
    expect(change).toHaveBeenLastCalledWith(2)
    enter(input(host), '250')
    expect(change).toHaveBeenLastCalledWith(100)
    expect(host.querySelector('.bf-row__back button')?.getAttribute('aria-label')).toBe('Use the usual: 1')
    expect(host.textContent).toContain('33% of failed work goes this way.')
  })

  it('says the words beside a number as the Design tab does, also when compact', () => {
    // A call's "How often": "In 100% of visits".
    const often = fieldOf('e2', 'share')
    expect(often.label).toBe('How often')
    for (const compact of [false, true]) {
      const host = mount(<RunFieldRow field={often} onChange={() => {}} compact={compact} />)
      expect(host.querySelector('.bf-row__value')?.textContent, String(compact)).toBe('Inof visits')
      expect(host.querySelector('.bf-prefix')?.textContent).toBe('In')
      expect(input(host).value).toBe('100%')
      unmountAll()
    }
    // A share of visits that is no call's has no word before it.
    expect(mount(<RunFieldRow field={fieldOf('agent', 'flaws')} onChange={() => {}} />).querySelector('.bf-prefix')).toBeNull()
    // Words after a count that are several words stand as they are given, also on a card.
    const times = mount(<RunFieldRow field={fieldOf('e2', 'times')} onChange={() => {}} compact />)
    expect(times.querySelector('.bf-unit')?.textContent).toBe('in one visit')
    // Outcomes on a card: the row says that it is several lines, so that its label stays with the first.
    const ends = row(mount(<RunFieldRow field={fieldOf('agent', 'outcomes')} onChange={() => {}} compact />))
    expect(ends.classList.contains('bf-row--compact')).toBe(true)
    expect(ends.classList.contains('bf-row--lines')).toBe(true)
  })

  it('names the way back as whoever mounts it means it: the usual, or what is drawn (a what-if\'s number)', () => {
    const change = vi.fn()
    const workers = { ...fieldOf('agent', 'workers'), value: 2, usual: 1, set: true }
    // Said by nobody: the usual, as in the Design tab.
    const usual = mount(<RunFieldRow field={workers} onChange={change} />)
    expect(usual.querySelector('.bf-row__back button')?.getAttribute('aria-label')).toBe('Use the usual: 1')
    expect(usual.querySelector('.bf-dot')?.getAttribute('aria-label')).toBe('You set this:')
    const same = mount(<RunFieldRow field={workers} onChange={change} back="usual" />)
    expect(same.querySelector('.bf-row__back button')?.getAttribute('aria-label')).toBe('Use the usual: 1')
    // Simulate's card: the number is a what-if's, and the way back leads to what is drawn.
    const drawn = mount(<RunFieldRow field={workers} onChange={change} compact back="drawn" />)
    const button = drawn.querySelector<HTMLButtonElement>('.bf-row__back button')!
    expect(button.getAttribute('aria-label')).toBe('Back to what is drawn: 1')
    expect(drawn.querySelector('.bf-dot')?.getAttribute('aria-label')).toBe('In this what-if:')
    click(button)
    expect(change).toHaveBeenCalledExactlyOnceWith(undefined)
    expect(document.activeElement).toBe(input(drawn))
    // The dot's words, and the button's, for each way back.
    expect(ownWords('1', undefined, 'drawn')).toBe('In this what-if. Drawn: 1.')
    expect(ownWords('A person', undefined, 'drawn')).toBe('In this what-if. Drawn: a person.')
    expect(ownWords(undefined, undefined, 'drawn')).toBe('In this what-if.')
    expect(ownWords('1', 'a reviewer', 'usual')).toBe('You set this. The usual for a reviewer is 1.')
    expect(backWords('20 min', 'drawn')).toBe('Back to what is drawn: 20 min')
    expect(backWords(undefined, 'drawn')).toBe('Back to what is drawn')
    expect(backWords('20 min', 'usual')).toBe('Use the usual: 20 min')
    // A number that is not set has no dot and no button, whatever the way back is called.
    const unset = mount(<RunFieldRow field={{ ...workers, value: 1, set: false }} onChange={change} back="drawn" />)
    expect(unset.querySelector('.bf-dot')).toBeNull()
    expect(unset.querySelector('.bf-row__back button')).toBeNull()
  })

  it('reads a letter for thousands in tokens and in no other count', () => {
    const change = vi.fn()
    const tokens = mount(<RunFieldRow field={fieldOf('agent', 'tokens')} onChange={change} />)
    enter(input(tokens), '6m')
    expect(change).toHaveBeenCalledExactlyOnceWith(6_000_000)
    change.mockClear()
    const times = mount(<RunFieldRow field={fieldOf('e2', 'times')} onChange={change} />)
    for (const text of ['6m', '20 min', 'abc', '-3']) enter(input(times), text)
    expect(change).not.toHaveBeenCalled()
    expect(input(times).value).toBe('8')
  })

  it('"no limit" typed into "Every" is not read: the shape goes on sending', () => {
    const change = vi.fn()
    const host = mount(<RunFieldRow field={fieldOf('chat', 'every')} onChange={change} />)
    enter(input(host), 'no limit')
    expect(change).not.toHaveBeenCalled()
    expect(input(host).value).toBe('10 min')
    enter(input(host), 'only when asked')
    expect(change).toHaveBeenCalledExactlyOnceWith(0)
  })

  it('opens no undo step and keeps no key to itself: every key reaches a listener above it', () => {
    const heard: string[] = []
    const above = (e: KeyboardEvent): void => {
      heard.push(`${e.shiftKey ? 'Shift+' : ''}${e.metaKey ? 'Meta+' : ''}${e.key}`)
    }
    document.body.addEventListener('keydown', above)
    try {
      const change = vi.fn()
      const host = mount(<RunFieldRow field={fieldOf('agent', 'workers')} onChange={change} />)
      act(() => input(host).focus())
      key(input(host), '1', { shiftKey: true })
      key(input(host), 'z', { metaKey: true })
      key(input(host), 'ArrowUp')
      key(input(host), 'ArrowDown')
      key(input(host), 'Enter')
      expect(heard).toEqual(['Shift+1', 'Meta+z', 'ArrowUp', 'ArrowDown', 'Enter'])
      // The two keys it uses did their work all the same.
      expect(change).toHaveBeenCalledTimes(2)
      // The Design tab's own field keeps ↑ and ↓, as it always did: the stage must not hear them there.
      heard.length = 0
      const own = mount(<CountField value={1} unit="agents" onCommit={change} />)
      act(() => input(own).focus())
      key(input(own), 'ArrowUp')
      key(input(own), '1', { shiftKey: true })
      expect(heard).toEqual(['Shift+1'])
    } finally {
      document.body.removeEventListener('keydown', above)
    }
  })
})
