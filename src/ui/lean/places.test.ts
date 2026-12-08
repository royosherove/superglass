// @vitest-environment jsdom
import { Gauge } from 'lucide-react'
import { afterEach, describe, expect, it } from 'vitest'
import { PLACE_SAYS } from '../../factory/words/leanLines'
import { FACTORY_VIEWS } from '../../store/uiStore'
import type { AnyView } from '../../store/uiStore'
import { registerFactoryView } from '../factory/slots'
import { registerViewRow, viewRow } from '../factory/viewList'
import type { ViewRow } from '../factory/viewList'
import { viewsWithTab } from '../factory/views'
import { waitForCard } from '../factory/viewsTestkit'
import { PLACES, placeSays, placesOf } from './places'

/*
 * The one table of the simple UI's (UI-v2's) places: the views of AI factory in the order of a day's work, each
 * with what it says it is for. A place's name and command are its view's own, read from the list of views.
 */

const SEVEN = ['build', 'observe', 'story', 'simulate', 'bottleneck', 'phases', 'movie']
const undo: Array<() => void> = []

/** A view as a host adds it while the app runs: its parts, then its row. What is answered takes both back, once. */
function add(view: string, name: string, about: string): () => void {
  const row: ViewRow = { view: view as AnyView, name, about, icon: Gauge, command: `factory.view.${view}`, motion: 'beats', lens: 'none' }
  const takes = [registerViewRow(row), registerFactoryView(row.view, { Card: () => null })]
  const take = (): void => {
    for (const one of takes.splice(0)) one()
  }
  undo.push(take)
  return take
}

const standing = () => placesOf(viewsWithTab())

afterEach(() => {
  for (const take of undo.splice(0).reverse()) take()
})

describe('the places of the simple UI', () => {
  it('hold every view of AI factory in exactly one place, in the order Build, Observe, Story, Simulate, Bottleneck, Phases, Movie', () => {
    expect(PLACES.map((place) => place.view)).toEqual(SEVEN)
    expect(FACTORY_VIEWS.map((view) => PLACES.filter((place) => place.view === view).length)).toEqual(FACTORY_VIEWS.map(() => 1))
    expect(standing().map((place) => place.view)).toEqual(SEVEN)
  })

  it('name a view that is registered, each by that view’s own row: its name and its command are the very strings', () => {
    for (const place of standing()) {
      const row = viewRow(place.view)
      expect(row, place.view).toBeDefined()
      expect(place.name, place.view).toBe(row!.name)
      expect(place.command, place.view).toBe(row!.command)
    }
  })

  it('take a view that is added as a place after Movie, in the order it came, said as its row says it; taken back, its place is gone', () => {
    const takeLook = add('x-look', 'Look', 'a view of my own')
    add('x-tokens', 'Tokens', 'Tokens: what a run spends')
    expect(standing().map((place) => place.view)).toEqual([...SEVEN, 'x-look', 'x-tokens'])
    expect(standing().slice(7).map((place) => [place.name, place.says])).toEqual([
      ['Look', 'Look: a view of my own'],
      ['Tokens', 'Tokens: what a run spends'],
    ])
    takeLook()
    expect(standing().map((place) => place.view)).toEqual([...SEVEN, 'x-tokens'])
  })

  it('give every one of the seven its sentence, which begins with the place’s name: none is without words; and what a place says at a rest is what the place line says of it', () => {
    expect(PLACES.filter((place) => !place.says.trim()).length).toBe(0)
    for (const place of standing()) {
      expect(place.says, place.view).toBe(PLACE_SAYS[place.view as keyof typeof PLACE_SAYS])
      expect(place.says.startsWith(`${place.name}: `), place.says).toBe(true)
      expect(placeSays(place.view), place.view).toBe(place.says)
    }
  })

  it('do not hold a view that waits for its card until it has one', () => {
    undo.push(waitForCard('bottleneck'))
    expect(standing().map((place) => place.view)).toEqual(SEVEN.filter((view) => view !== 'bottleneck'))
    undo.push(registerFactoryView('bottleneck', { Card: () => null }))
    expect(standing().map((place) => place.view)).toEqual(SEVEN)
  })
})
