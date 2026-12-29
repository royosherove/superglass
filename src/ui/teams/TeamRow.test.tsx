// @vitest-environment jsdom
import { act } from 'react'
import { createRoot } from 'react-dom/client'
import type { Root } from 'react-dom/client'
import { afterEach, beforeAll, beforeEach, describe, expect, it, vi } from 'vitest'
import { registerAllCommands } from '../../commands/defs'
import { drawnAsFile, showLaterNames, wearNames } from '../../commands/phaseShownTestkit'
import { resetApp, select } from '../../commands/defs/testkit'
import { threeTeams } from '../../factory/teams/testkit'
import { useUI } from '../../store/uiStore'
import { setTeamOf } from './actions'
import { useTeamMenu } from './store'
import { TeamRow } from './TeamRow'

vi.mock('../../export', async () => (await import('../../commands/defs/standIns')).exportStandIn())
vi.mock('../../persistence', async () => (await import('../../commands/defs/standIns')).persistenceStandIn())
vi.mock('../../scene/interaction', async () => (await import('../../commands/defs/standIns')).interactionStandIn())

let host: HTMLElement
let root: Root

beforeAll(() => {
  ;(globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }).IS_REACT_ACT_ENVIRONMENT = true
  useUI.setState({ appMode: 'factory' })
  registerAllCommands()
})

beforeEach(() => {
  resetApp(threeTeams().doc)
  useUI.setState({ appMode: 'factory', factoryView: 'build' })
  useTeamMenu.setState({ menu: null })
  host = document.createElement('div')
  document.body.append(host)
  root = createRoot(host)
})
afterEach(() => {
  act(() => root.unmount())
  host.remove()
})

/** The row for these shapes, as it reads: its label, its words (undefined: none are drawn), and the colour of its swatch (null: none). */
function row(...ids: string[]): { label: string | null | undefined; words: string | null | undefined; swatch: string | null } {
  act(() => root.render(<TeamRow nodeIds={ids} />))
  const swatch = host.querySelector<HTMLElement>('.team-swatch')
  return { label: host.querySelector('.k-field__label')?.textContent, words: host.querySelector('.team-row__words')?.textContent, swatch: swatch ? swatch.style.background : null }
}

describe('the row "Team" of the Design panel', () => {
  it('says a shape’s own team with its colour', () => {
    expect(row('reviewer')).toMatchObject({ label: 'Team', words: 'Security' })
    expect(row('reviewer').swatch).not.toBeNull()
  })

  it('says from where a team comes that is not the shape’s own', () => {
    expect(row('deploy').words).toBe('Operations, from the zone Ops')
    expect(row('inbox').words).toBe('Security, from Reviewer, whom it keeps work for')
  })

  it('names the shape or zone that gives the team as the stage draws it, and follows a phase and a step', () => {
    const words = (): string | null | undefined => host.querySelector('.team-row__words')?.textContent
    row('inbox')
    act(() => showLaterNames({ reviewer: 'Second look' }))
    expect(words()).toBe('Security, from Second look, whom it keeps work for')
    act(() => wearNames({ reviewer: 'Look at noon' }))
    expect(words()).toBe('Security, from Look at noon, whom it keeps work for')
    act(drawnAsFile)
    expect(words()).toBe('Security, from Reviewer, whom it keeps work for')
  })

  it('says the drawing’s spelling of a team that a shape writes another way', () => {
    expect(row('agent').words).toBe('Platform')
  })

  it('shows the label and the button alone for a shape with no team: no words, no swatch', () => {
    expect(row('lonely')).toEqual({ label: 'Team', words: undefined, swatch: null })
    expect(host.querySelector('.team-row__value')?.textContent).toBe('Set the team…')
  })

  it('says a zone’s team', () => {
    expect(row('ops').words).toBe('Operations')
  })

  it('says of several shapes the team they share, else how many teams, and whether some have none, and nothing where none has a team', () => {
    expect(row('intake', 'agent').words).toBe('Platform')
    expect(row('intake', 'reviewer', 'deploy')).toMatchObject({ words: '3 teams', swatch: null })
    expect(row('intake', 'lonely').words).toBe('Platform, and some with no team')
    expect(row('lonely', 'note').words).toBeUndefined()
  })

  it('stands in one line, its words whole in a tooltip where the line cuts them', () => {
    const { words } = row('intake')
    expect(host.querySelector('.k-field--stack')).toBeNull()
    expect(host.querySelector('.team-row__words')?.getAttribute('title')).toBe(words)
  })

  it('follows a change of the team', () => {
    expect(row('lonely').words).toBeUndefined()
    act(() => setTeamOf(['lonely'], 'Security'))
    expect(host.querySelector('.team-row__words')?.textContent).toBe('Security')
  })

  it('has a button that opens the menu "Set the team…" for what is selected', () => {
    row('lonely')
    act(() => select(['lonely']))
    const button = host.querySelector('button')
    expect(button?.textContent).toBe('Set the team…')
    act(() => button?.click())
    expect(useTeamMenu.getState().menu).not.toBeNull()
  })
})
