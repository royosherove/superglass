import { describe, expect, it } from 'vitest'
import { outOfReach } from './outOfReach'
import { ADD_INSTEAD, ADD_INSTEAD_HINT, alreadyLeads, broughtIntoView, choosesNothing, CONNECTS_NOTHING, ENTER_ADDS_A_SHAPE, ENTER_GOES, GOES_NOWHERE, notSelected } from './words'
import type { Obstacle } from './words'

/** The sentences of the two dialogs that find a shape by its name, where a shape cannot be chosen. */

describe('why a shape the keyboard cannot reach cannot be chosen', () => {
  it.each<[Obstacle, string, string]>([
    ['hidden', 'On a hidden layer', 'Inbox is on the hidden layer “People”'],
    ['locked', 'On a locked layer', 'Inbox is on the locked layer “People”'],
    ['dimmed', 'On a dimmed layer', 'Inbox is on the dimmed layer “People”'],
    ['faded', 'On a layer the zoom has faded', 'Inbox is on “People”, a layer the zoom has faded'],
    ['away', 'Not showing now', 'Inbox is not showing now'],
  ])('%s: the row says "%s" and the sentence names the shape and its layer', (obstacle, row, why) => {
    expect(outOfReach(obstacle, 'Inbox', 'People')).toMatchObject({ row, why })
  })

  it('names no layer where the layer has no name', () => {
    expect(outOfReach('hidden', 'Inbox', '').why).toBe('Inbox is on a hidden layer')
    expect(outOfReach('faded', 'Inbox', '').why).toBe('Inbox is on a layer the zoom has faded')
  })
})

describe('a caller’s sentence and why its shape was not selected, in one message', () => {
  it.each<[Obstacle, string]>([
    ['locked', 'Its shape is on a locked layer: not selected.'],
    ['dimmed', 'Its shape is on a dimmed layer: not selected.'],
    ['faded', 'Its shape is on a layer the zoom has faded: not selected.'],
  ])('%s: the sentence first, then "%s"', (obstacle, why) => {
    expect(notSelected('The decision D1 “One store” was added by an agent.', outOfReach(obstacle, 'Inbox', 'People'))).toBe(`The decision D1 “One store” was added by an agent. ${why}`)
  })
})

describe('the sentence under the search field, where the very name typed cannot be chosen', () => {
  const leads = alreadyLeads('Partner', 'Swarm')

  it('promises the arrows only where they have another shape to choose', () => {
    expect(choosesNothing(leads, CONNECTS_NOTHING, true)).toBe('Partner already leads to Swarm, so Enter connects nothing. The arrows choose another shape.')
  })

  it('says to type another name where no other shape holds the word', () => {
    expect(choosesNothing(leads, CONNECTS_NOTHING, false)).toBe('Partner already leads to Swarm, so Enter connects nothing. Type another name.')
  })

  it('says what brings a shape within reach, in the place of another name: the shape named is the one wanted', () => {
    expect(choosesNothing(outOfReach('faded', 'Reviewer', 'People'), GOES_NOWHERE, false)).toBe(
      'Reviewer is on “People”, a layer the zoom has faded, so Enter goes nowhere. Zoom out to reach it.',
    )
  })

  it('says both where a shape out of reach has a namesake in the list', () => {
    expect(choosesNothing(outOfReach('hidden', 'Reviewer', 'People'), GOES_NOWHERE, true)).toBe(
      'Reviewer is on the hidden layer “People”, so Enter goes nowhere. Show the layer to reach it. The arrows choose another shape.',
    )
  })

  it('says, where going to a shape selected nothing, why and what brings the shape within reach', () => {
    expect(broughtIntoView(outOfReach('locked', 'Reviewer', 'People'))).toBe('Reviewer is on the locked layer “People”: it is shown, not selected. Unlock the layer to reach it.')
    expect(broughtIntoView(outOfReach('dimmed', 'Reviewer', ''))).toBe('Reviewer is on a dimmed layer: it is shown, not selected.')
  })
})

describe('the last row of "Go to", which hands what was typed to the list that adds a shape', () => {
  it('ends in three dots, as every row that opens something more, and says what it opens', () => {
    expect(ADD_INSTEAD).toBe('Add a shape instead…')
    expect(ADD_INSTEAD_HINT).toBe('Opens the list of shapes with what you typed')
  })

  it('has a word of its own for Enter in the line of keys', () => {
    expect([ENTER_ADDS_A_SHAPE, ENTER_GOES]).toEqual(['Add', 'Go'])
  })
})
