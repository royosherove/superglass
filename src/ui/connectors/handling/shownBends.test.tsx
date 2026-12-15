// @vitest-environment jsdom
import { act } from 'react'
import { createRoot } from 'react-dom/client'
import type { Root } from 'react-dom/client'
import { afterEach, beforeEach, describe, expect, it } from 'vitest'
import { ASIDE_SAYS, BENT, bentFixture, BESIDE, PILOT, showPhase, TODAY } from '../../../scene/handles/bentTestkit'
import { useDoc } from '../../../store/docStore'
import { useSelectedEdges } from '../../../store/selectors'
import { useUI } from '../../../store/uiStore'
import { showsBends, useBendsAsideVoice, useShowBends } from './shownBends'

/** What a component is answered: whether the selected connectors show bend points, and the voice of the status line. */
function Asked() {
  const shows = useShowBends(useSelectedEdges())
  return <p>{`${shows ? 'shows' : 'shows none'} | ${useBendsAsideVoice() ?? 'no voice'}`}</p>
}

let host: HTMLDivElement
let root: Root

const answered = () => host.textContent
const select = (edgeIds: string[], nodeIds: string[] = []): void => act(() => useUI.getState().select({ nodeIds, edgeIds }))
const show = (phase: string | null): void => act(() => showPhase(phase))

beforeEach(() => {
  ;(globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }).IS_REACT_ACT_ENVIRONMENT = true
  useDoc.getState().setDocument(bentFixture())
  useUI.setState({ selection: { nodeIds: [], edgeIds: [] } })
  host = document.createElement('div')
  document.body.append(host)
  root = createRoot(host)
  act(() => root.render(<Asked />))
})

afterEach(() => {
  act(() => root.unmount())
  host.remove()
  showPhase(null)
})

describe('the bend points of a connector that are seen', () => {
  it('are those of the file while the stage draws the line through them, and none while a phase is shown that draws an end elsewhere', () => {
    const bent = () => useDoc.getState().doc.edges[BENT]
    expect(showsBends(bent())).toBe(true)
    showPhase(PILOT)
    expect(showsBends(bent())).toBe(false)
    expect(showsBends(useDoc.getState().doc.edges[BESIDE])).toBe(false)
    showPhase(TODAY)
    expect(showsBends(bent())).toBe(true)
  })

  it('answer a component anew with a press on a phase and with a change of the drawing', () => {
    select([BENT])
    expect(answered()).toBe('shows | no voice')
    show(PILOT)
    expect(answered()).toBe(`shows none | ${ASIDE_SAYS}`)
    show(TODAY)
    expect(answered()).toBe('shows | no voice')
    act(() => useDoc.getState().apply((draft) => void delete draft.edges[BENT].waypoints))
    expect(answered()).toBe('shows none | no voice')
  })

  it('give the status line its voice for that connector alone: not with a second connector or a shape selected', () => {
    show(PILOT)
    select([BENT])
    expect(answered()).toBe(`shows none | ${ASIDE_SAYS}`)
    select([BENT, BESIDE])
    expect(answered()).toBe('shows none | no voice')
    select([BENT], ['n_build'])
    expect(answered()).toBe('shows none | no voice')
    select([BESIDE])
    expect(answered()).toBe('shows none | no voice')
  })
})
