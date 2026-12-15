// @vitest-environment jsdom
import { act } from 'react'
import type { Root } from 'react-dom/client'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { connectFacts } from '../../api/testing/connectFacts'
import { TECH } from '../../name.mjs'
import { forgetServer } from '../../remote/health'
import { useRemote } from '../../remote/status'
import { useUI } from '../../store/uiStore'
import { placeInPage, takeOutOfPage } from '../agent/testing/panelDom'
import { ConnectStatus } from './ConnectStatus'
import { connect, useConnect } from './store'

/**
 * The status on the top bar as the app draws it: what it says in each state (in words, by a picture of its own
 * and to a screen reader), that a press opens the dialog, and that a page of plain files asks nobody.
 */

;(globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }).IS_REACT_ACT_ENVIRONMENT = true

const FACTS = connectFacts()

let page: { host: HTMLDivElement; root: Root }

const settle = async (): Promise<void> => {
  await act(async () => {
    for (let i = 0; i < 10; i++) await Promise.resolve()
  })
}

const status = () => document.querySelector<HTMLButtonElement>('button.chrome-connect')!
const said = (form: 'label' | 'short') => [...status().querySelectorAll(`.chrome-connect__${form} [data-current]`)].map((word) => word.textContent)
const picture = () => status().querySelector('svg')?.getAttribute('class') ?? ''

async function draw(): Promise<void> {
  act(() => page.root.render(<ConnectStatus />))
  await settle()
}

beforeEach(() => {
  forgetServer()
  page = placeInPage()
  useConnect.setState({ facts: null, known: false, checking: false, part: 'agent' })
})

afterEach(() => {
  takeOutOfPage(page)
  useUI.getState().openDialog(null)
  vi.restoreAllMocks()
  vi.unstubAllEnvs()
})

describe('what it says', () => {
  beforeEach(() => {
    vi.spyOn(connect, 'watch').mockReturnValue(() => {})
  })

  it('says nothing before the first answer is in, and keeps its place', async () => {
    await draw()
    expect(said('label')).toEqual([])
    expect(said('short')).toEqual([])
    expect(status().getAttribute('data-state')).toBe('unknown')
    expect(status().getAttribute('aria-label')).toBe('Connect your own agent')
  })

  it('with no server: "Agents: cannot connect", "Agents: no", a pulled plug', async () => {
    useConnect.setState({ known: true })
    await draw()
    expect(said('label')).toEqual(['Agents: cannot connect'])
    expect(said('short')).toEqual(['Agents: no'])
    expect(status().getAttribute('data-state')).toBe('cannot')
    expect(picture()).toContain('lucide-unplug')
    expect(status().getAttribute('aria-label')).toBe('Agents: cannot connect. Connect your own agent')
  })

  it('with a server: "Agents: can connect", "Agents: yes", a plug', async () => {
    useConnect.setState({ known: true, facts: FACTS })
    await draw()
    expect(said('label')).toEqual(['Agents: can connect'])
    expect(said('short')).toEqual(['Agents: yes'])
    expect(status().getAttribute('data-state')).toBe('can')
    expect(picture()).toContain('lucide-plug')
    expect(picture()).not.toContain('lucide-unplug')
    expect(status().getAttribute('aria-label')).toBe('Agents: can connect. Connect your own agent')
  })

  it('holds every wording of a form in one cell, so that its width never follows its words', async () => {
    useConnect.setState({ known: true })
    await draw()
    expect([...status().querySelectorAll('.chrome-connect__label > *')].map((word) => word.textContent)).toEqual(['Agents: cannot connect', 'Agents: can connect'])
    expect([...status().querySelectorAll('.chrome-connect__short > *')].map((word) => word.textContent)).toEqual(['Agents: no', 'Agents: yes'])
    expect(status().querySelector('.chrome-connect__label')?.classList.contains('chrome-swap')).toBe(true)
  })

  it('stands in the room the bar leaves free, which is marked with the form it is laid in', async () => {
    useConnect.setState({ known: true })
    await draw()
    const room = status().parentElement!
    expect(room.className).toBe('chrome-top__room')
    expect(room.parentElement?.className).toBe('chrome-top__free')
    // A test's page lays nothing out (every width is 0): the roomiest form is held.
    expect(room.getAttribute('data-form')).toBe('long')
  })

  it('a press opens the dialog', async () => {
    vi.spyOn(connect, 'look').mockResolvedValue()
    useConnect.setState({ known: true, facts: FACTS })
    await draw()
    act(() => status().click())
    expect(useUI.getState().dialog).toBe('connect')
  })
})

describe('a page of plain files', () => {
  it('makes no request: no mark of a server, no ?doc=, not the development server', async () => {
    vi.stubEnv('DEV', false)
    useRemote.setState({ connected: false, documentId: null })
    const fetched = vi.spyOn(globalThis, 'fetch')
    await draw()
    await settle()
    expect(fetched).not.toHaveBeenCalled()
    expect(useConnect.getState()).toMatchObject({ facts: null, known: true })
    expect(said('short')).toEqual(['Agents: no'])
  })

  it('asks where the server marked its page: the quiet question first, the route after a yes', async () => {
    vi.stubEnv('DEV', false)
    const mark = document.createElement('meta')
    mark.name = 'superglass-server'
    document.head.append(mark)
    const fetched = vi.spyOn(globalThis, 'fetch').mockImplementation(async (input) => {
      const body = String(input).startsWith('/api/health') ? { ok: true, name: 'arch3d' } : FACTS
      return new Response(JSON.stringify(body), { status: 200, headers: { 'Content-Type': 'application/json' } })
    })
    await draw()
    await settle()
    mark.remove()
    expect(fetched.mock.calls.map(([input]) => String(input))).toEqual(['/api/health', '/api/connect'])
    expect(said('short')).toEqual(['Agents: yes'])
  })

  it('asks where the server marked its page with today’s word and says today’s word as its name', async () => {
    vi.stubEnv('DEV', false)
    const mark = document.createElement('meta')
    mark.name = `${TECH.pageMark.read[0]}server`
    document.head.append(mark)
    const fetched = vi.spyOn(globalThis, 'fetch').mockImplementation(async (input) => {
      const body = String(input).startsWith('/api/health') ? { ok: true, name: TECH.healthName.read[0] } : FACTS
      return new Response(JSON.stringify(body), { status: 200, headers: { 'Content-Type': 'application/json' } })
    })
    await draw()
    await settle()
    mark.remove()
    expect(fetched.mock.calls.map(([input]) => String(input))).toEqual(['/api/health', '/api/connect'])
    expect(said('short')).toEqual(['Agents: yes'])
  })
})
