// @vitest-environment jsdom
import { afterEach, beforeEach, describe, expect, it } from 'vitest'
import { gapsDoc } from '../../../../factory/advice/testkit'
import { useDoc } from '../../../../store/docStore'
import { useUI } from '../../../../store/uiStore'
import { USUAL_FOR_ALL } from '../buildWords'
import { ConnectorRunSections } from './ConnectorRunSections'
import { resetFolds } from './fieldParts'
import { ShapeRunSections } from './ShapeRunSections'
import { click, mount, prepare, unmountAll } from './testkit'

/**
 * Where "Put the usual numbers back for everything here" stands in "In a run": it
 * throws numbers away, so it lies on no other control. It hung 30 px over the rows, level with the section's
 * title, and when the row "Team" came to stand there a press on the last letters of "Set the team…" put every
 * number back. What a window paints is measured in the app (e2e/usual-for-all.spec.ts) and what the sheet says
 * is held beside this file (usualForAll.css.test.ts); here: where the button is among the rows.
 */

const button = (host: HTMLElement) => host.querySelector<HTMLButtonElement>('.bf-all')!

beforeEach(() => {
  prepare()
  resetFolds()
  useUI.setState({ appMode: 'factory', factoryView: 'build', selection: { nodeIds: [], edgeIds: [] } })
  useDoc.getState().setDocument(gapsDoc())
})
afterEach(unmountAll)

describe('where the button stands among the rows', () => {
  it('is the last thing of a shape’s rows, behind "More", so that the keyboard comes to it last', () => {
    const host = mount(<ShapeRunSections nodeIds={['coder']} />)
    const rows = host.querySelector<HTMLElement>('.bf-rows')!
    expect(button(host).getAttribute('aria-label')).toBe(USUAL_FOR_ALL)
    expect(rows.lastElementChild).toBe(button(host))
    expect(rows.querySelector('[data-build-fold="shape-more"]')).not.toBeNull()
    click(rows.querySelector('[data-build-fold="shape-more"] .bf-fold__toggle')!)
    expect(rows.lastElementChild).toBe(button(host))
  })

  it('is the last thing of a connector’s rows', () => {
    const [edgeId] = Object.keys(useDoc.getState().doc.edges)
    const host = mount(<ConnectorRunSections edgeIds={[edgeId]} />)
    expect(button(host).getAttribute('aria-label')).toBe(USUAL_FOR_ALL)
    expect(host.querySelector('.bc-rows')!.lastElementChild).toBe(button(host))
  })
})
