// @vitest-environment jsdom
import { act } from 'react'
import { afterEach, beforeEach, expect, it } from 'vitest'
import { resetApp, select } from '../../commands/defs/testkit'
import { drawnAsFile, showLaterNames, wearNames } from '../../commands/phaseShownTestkit'
import { placeInPage, takeOutOfPage } from '../../ui/agent/testing/panelDom'
import { offerAsPicture, useOfferedShape } from './asPicture'

/* What the plate that offers a drawing as a picture calls the shape that the drawing became: the name on the stage. */

function Offered() {
  return <output>{useOfferedShape()}</output>
}

let page: ReturnType<typeof placeInPage>

beforeEach(() => {
  ;(globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }).IS_REACT_ACT_ENVIRONMENT = true
  resetApp()
  page = placeInPage()
})

afterEach(() => {
  act(drawnAsFile)
  takeOutOfPage(page)
})

it('names the shape as the stage draws it, and follows a phase and a step', () => {
  offerAsPicture({ file: new Blob(), shape: 'b' })
  select(['b'])
  act(() => page.root.render(<Offered />))
  expect(page.host.textContent).toBe('Route')
  act(() => showLaterNames({ b: 'Second look' }))
  expect(page.host.textContent).toBe('Second look')
  act(() => wearNames({ b: 'Look at noon' }))
  expect(page.host.textContent).toBe('Look at noon')
  act(drawnAsFile)
  expect(page.host.textContent).toBe('Route')
})
