import { describe, expect, it } from 'vitest'
import { addDecision, decisionsOf } from '../../model/decisions'
import { about, drawing, fields } from '../../model/decisions.testkit'
import { formOf, hasWords, newForm, readForm, withAbout, withAnotherOption, withOption, withoutOption, withState } from './form'
import { REPLACED_BY_NEEDED } from './words'

const TODAY = '2026-11-27'

describe('the form of a decision', () => {
  it('a new one is "decided", today, about what was asked; with a title it reads as a record', () => {
    const doc = drawing()
    const form = { ...newForm([about(doc, { node: 'a' })], TODAY), title: 'One gateway' }
    expect(readForm(form)).toEqual({ fields: { title: 'One gateway', state: 'decided', about: [{ node: 'a', name: 'Gateway' }], on: TODAY }, cuts: [], notes: [] })
  })

  it('an option is added as an empty last row, removed where it stands, and put back where it stood', () => {
    const form = { ...newForm([], TODAY), considered: [{ what: 'Direct calls', why: '' }, { what: 'A sidecar', why: 'Twelve to patch' }, { what: 'A queue', why: '' }] }
    const left = withoutOption(form, 1)
    expect(left.considered.map((row) => row.what)).toEqual(['Direct calls', 'A queue'])
    expect(withOption(left, 1, form.considered[1])).toEqual(form)
    expect(withAnotherOption(left).considered).toEqual([...left.considered, { what: '', why: '' }])
  })

  it.each([
    [{ what: 'Direct calls', why: '' }, true],
    [{ what: '', why: 'No keys' }, true],
    [{ what: '  ', why: '' }, false],
  ])('an option %j says something: %s', (row, says) => {
    expect(hasWords(row)).toBe(says)
  })

  it('with no title it cannot be saved, and says why', () => {
    expect(readForm(newForm([], TODAY))).toMatchObject({ fields: null, notes: ['A decision needs "What was decided".'] })
  })

  it('a record comes back from its form as it was', () => {
    const doc = structuredClone(drawing())
    addDecision(doc, 'k1', fields('Old way'))
    const written = addDecision(doc, 'k2', fields('One gateway', { state: 'replaced', replacedBy: 'k1', why: 'Keys\nin one place', considered: [{ what: 'Direct calls', why: 'No keys' }, { what: 'A sidecar' }], follows: 'Configs', about: [about(doc, { node: 'a' })], by: 'the room', on: TODAY }))
    const { id: _id, number: _number, ...parts } = decisionsOf(doc)[1]
    expect(written).toBeDefined()
    expect(readForm(formOf(decisionsOf(doc)[1])).fields).toEqual(parts)
  })

  it('says the reader\'s own sentence for what is too long, and for a ninth thing considered', () => {
    const form = { ...newForm([], TODAY), title: 'x'.repeat(141), considered: Array.from({ length: 9 }, (_, n) => ({ what: `option ${n}`, why: '' })) }
    expect(readForm(form).cuts).toEqual(['"What else was considered" has 8 entries at most; this has 9.', '"What was decided" has 140 characters at most; this has 141.'].reverse())
  })

  it('a "why not" typed with no option is not dropped in silence: the form says what is missing and is not saved', () => {
    const form = { ...newForm([], TODAY), title: 'One gateway', considered: [{ what: '', why: 'Only a why not' }] }
    expect(readForm(form).notes).toEqual(['A "why not" needs the option it is about ("What else was considered").'])
  })

  it('"Replaced" with no decision chosen that replaced it says so, and reads once one is chosen', () => {
    const form = { ...newForm([], TODAY), title: 'Old way', state: 'replaced' as const }
    expect(readForm(form).notes).toEqual([REPLACED_BY_NEEDED])
    expect(readForm({ ...form, replacedBy: 'k1' }).notes).toEqual([])
  })

  it('a state that becomes "decided" takes today where no day was typed, and keeps a day that was', () => {
    const proposed = { ...newForm([], TODAY), state: 'proposed' as const, on: '' }
    expect(withState(proposed, 'decided', TODAY).on).toBe(TODAY)
    expect(withState({ ...proposed, on: '2026-01-05' }, 'decided', TODAY).on).toBe('2026-01-05')
    expect(withState(proposed, 'replaced', TODAY).on).toBe('')
  })

  it('"Add the selected shapes" adds each item once', () => {
    const doc = drawing()
    const form = newForm([about(doc, { node: 'a' })], TODAY)
    expect(withAbout(form, [about(doc, { node: 'a' }), about(doc, { edge: 'ab' })]).about).toEqual([{ node: 'a', name: 'Gateway' }, { edge: 'ab', name: 'calls' }])
    expect(withAbout(form, [about(doc, { node: 'a' })])).toBe(form)
  })
})
