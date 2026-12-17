// @vitest-environment jsdom
import { act } from 'react'
import type { Root } from 'react-dom/client'
import { afterEach, beforeEach, describe, expect, it } from 'vitest'
import { setSingleKeysEnabled } from '../../commands/registry'
import { startShell } from '../../store/shellChoice'
import { chooseTypedLetters, resetTypedLetters } from '../../store/typedLetters'
import { useUI } from '../../store/uiStore'
import type { FactoryView } from '../../store/uiStore'
import { placeInPage, takeOutOfPage } from '../agent/testing/panelDom'
import { BASIC_PLACE } from '../chrome/leanPlace'
import { letterStartsAName, useLetterStartsAName } from './letterStarts'

;(globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }).IS_REACT_ACT_ENVIRONMENT = true

let page: { host: HTMLDivElement; root: Root }
function Reader() {
  return <p>{useLetterStartsAName() ? 'a name' : 'no name'}</p>
}
const says = () => page.host.querySelector('p')?.textContent
const at = (place: FactoryView | typeof BASIC_PLACE) => useUI.setState(place === BASIC_PLACE ? { appMode: 'basic' } : { appMode: 'factory', factoryView: place })

beforeEach(() => {
  useUI.setState({ appMode: 'factory', factoryView: 'build' })
  startShell('lean')
  page = placeInPage()
})

afterEach(() => {
  takeOutOfPage(page)
  resetTypedLetters()
  setSingleKeysEnabled(true)
  useUI.setState({ appMode: 'factory', factoryView: 'build' })
  startShell(null)
})

describe('whether a typed letter starts the name of a shape, as the simple UI’s sentences ask it', () => {
  it('answers yes where a letter starts a name, in every place of the simple UI, and no where it runs its shortcut or does nothing: by a person’s choice of the letters and by the switch of single-key shortcuts; in the classic UI it is no', () => {
    expect(letterStartsAName(), 'where a drawing is made').toBe(true)
    at(BASIC_PLACE)
    expect(letterStartsAName(), 'on a plain diagram').toBe(true)
    at('simulate')
    expect(letterStartsAName(), 'where a run is read').toBe(true)
    at('build')
    chooseTypedLetters('shortcuts')
    expect(letterStartsAName(), 'the letters run shortcuts').toBe(false)
    chooseTypedLetters('shape')
    setSingleKeysEnabled(false)
    expect(letterStartsAName(), 'single-key shortcuts off').toBe(false)
    setSingleKeysEnabled(true)
    expect(letterStartsAName(), 'on again').toBe(true)
    startShell('full')
    expect(letterStartsAName(), 'the classic UI').toBe(false)
  })

  it('draws a component that says it again, at once, when the choice of the letters changes and when single-key shortcuts are switched, and says the same in every place', () => {
    act(() => page.root.render(<Reader />))
    expect(says(), 'where a drawing is made').toBe('a name')
    act(() => chooseTypedLetters('shortcuts'))
    expect(says(), 'the letters run shortcuts').toBe('no name')
    act(() => chooseTypedLetters('shape'))
    expect(says(), 'given back to the names').toBe('a name')
    act(() => setSingleKeysEnabled(false))
    expect(says(), 'single-key shortcuts off').toBe('no name')
    act(() => setSingleKeysEnabled(true))
    expect(says(), 'on again').toBe('a name')
    act(() => at('observe'))
    expect(says(), 'where a run is read').toBe('a name')
    act(() => at(BASIC_PLACE))
    expect(says(), 'on a plain diagram').toBe('a name')
  })
})
