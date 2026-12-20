import { describe, expect, it } from 'vitest'
import { show } from '../../api/fields'
import { applyOps } from '../../api/ops'
import { NOT_KEPT, USUAL_FIGURES } from '../note'
import { NOT_MARKED, NO_NOTE, standsSays, whatStands } from './stands'
import { NO_GUIDE_YET } from './tail'
import { DEPLOY, drawn, filledTail, recording } from './testing'
import { madeToSayWork } from '../../model/testing/madeToSayWork'

const FILE = DEPLOY.name
const answer = recording(FILE)
const says = (doc: Parameters<typeof whatStands>[0]): string => standsSays(FILE, whatStands(doc, FILE))

describe('what stands in a drawing made from a file', () => {
  it('counts a true draft: every shape says what it was made from and what is not known', () => {
    const stands = whatStands(drawn(DEPLOY, answer), FILE)
    expect(stands).toMatchObject({ madeFrom: 8, notKnown: 8, unsaid: 0, kept: true, marked: true, noGuide: false, changed: [] })
    expect(stands.note).toMatchObject({ sentence: answer.says, leftOut: answer.leftOut, couldNotTell: answer.couldNotTell })
    expect(standsSays(FILE, stands)).toBe('8 shapes say where in "deploy.yml" they came from; 8 say what is not known.')
  })

  it('says how many shapes do not say where they came from', () => {
    const bare = ['Linter', 'Scanner', 'Registry'].map((label) => ({ op: 'addShape', label }))
    expect(says(drawn(DEPLOY, { ...answer, ops: [...answer.ops, ...bare] }))).toBe('8 shapes say where in "deploy.yml" they came from; 8 say what is not known. 3 shapes do not say where they came from.')
  })

  it('does not count a shape that says "Made from" and not what is not known', () => {
    const sure = { op: 'addShape', label: 'Repository', factory: { facts: { 'Made from': 'deploy.yml, line 16' } } }
    expect(says(drawn(DEPLOY, { ...answer, ops: [...answer.ops, sure] }))).toBe('9 shapes say where in "deploy.yml" they came from; 8 say what is not known.')
  })

  it('says nothing more where the last operation of the tail was left out: nothing in the drawing says how work runs all the same', () => {
    const doc = drawn(DEPLOY, answer, filledTail(DEPLOY, answer).slice(0, -1))
    expect(whatStands(doc, FILE).marked).toBe(true)
    expect(says(doc)).toBe('8 shapes say where in "deploy.yml" they came from; 8 say what is not known.')
  })

  it('says that its times and rates would be judged as the company\'s where the drawing says how work runs', () => {
    const doc = madeToSayWork(drawn(DEPLOY, answer))
    expect(whatStands(doc, FILE).marked).toBe(false)
    expect(says(doc)).toBe(`8 shapes say where in "deploy.yml" they came from; 8 say what is not known. ${NOT_MARKED}`)
    expect(NOT_MARKED).not.toMatch(/mark/)
  })

  it("names the app's own line of the note that no longer stands to the letter", () => {
    const changed = filledTail(DEPLOY, answer).map((op) => ('label' in op && typeof op.label === 'string' ? { ...op, label: op.label.replace("not this company's", 'measured last week') } : op))
    const stands = whatStands(drawn(DEPLOY, answer, changed), FILE)
    expect(stands.changed).toEqual([USUAL_FIGURES])
    expect(standsSays(FILE, stands)).toContain(`The note no longer says, to the letter: ${show(USUAL_FIGURES)}`)
  })

  it('reads the one sentence of a cut text from the note', () => {
    const cut = { read: 59_983, of: 100_700, line: 3157 }
    expect(whatStands(drawn({ ...DEPLOY, cut }, answer), FILE).note?.own.cut).toBe('Read up to line 3,157: 59,983 of 100,700 bytes.')
  })

  it('says that the file is not kept where it was sent anyway', () => {
    const doc = drawn({ ...DEPLOY, sentAnyway: true }, answer)
    expect(whatStands(doc, FILE)).toMatchObject({ kept: false, changed: [] })
    expect(says(doc)).toBe(`8 shapes say where in "deploy.yml" they came from; 8 say what is not known. ${NOT_KEPT}`)
  })

  it('reads the words of a kind of file that has no guide yet', () => {
    expect(whatStands(drawn(DEPLOY, { ...answer, leftOut: `${NO_GUIDE_YET}, 12 resources` }), FILE).noGuide).toBe(true)
  })

  it('says all of it of a draft that ignored the guide and the tail: no fact, no note, no mark, no file', () => {
    const doc = drawn(DEPLOY, recording('ignored.yml'), [])
    expect(says(doc)).toBe(`4 shapes do not say where they came from. ${NO_NOTE} ${NOT_KEPT} ${NOT_MARKED}`)
  })

  it('goes on counting the words a person did not strike: a typed figure changes nothing', () => {
    const doc = drawn(DEPLOY, answer)
    const typed = applyOps(doc, [{ op: 'updateShape', shape: 'build', factory: { takes: 240 } }]).doc
    expect(whatStands(typed, FILE)).toMatchObject({ madeFrom: 8, notKnown: 8 })
  })

  it('says of an empty drawing that no shape was drawn from the file', () => {
    const none = { ...DEPLOY, card: null }
    expect(says(drawn(none, { ...answer, ops: [] }))).toBe(`No shape was drawn from "deploy.yml". ${NOT_KEPT}`)
  })
})
