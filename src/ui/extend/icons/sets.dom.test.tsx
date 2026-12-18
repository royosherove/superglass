// @vitest-environment jsdom
import { act } from 'react'
import { createRoot } from 'react-dom/client'
import type { Root } from 'react-dom/client'
import { afterEach, beforeAll, beforeEach, describe, expect, it } from 'vitest'
import { registerShapeTheme, shapeThemes } from '../../../art/registry'
import { SHIPPED_SETS } from '../../../art/shippedSets'
import type { Extension } from '../../../extend/format'
import { setKnown } from '../../../extend/known'
import { ThemeSwitcher } from '../../rail/ThemeSwitcher'
import { awaySet, chooserSets } from './away'

/**
 * The choosers of shape themes follow the registry's news and name a drawing's own set while that set
 * is away.
 */

const LOOK = { id: 'x-look', name: 'Look', description: 'A set from outside.' }
const kept = (accepted: boolean, on: boolean): Extension =>
  ({ format: 'superglass-extension', version: 1, id: 'x-look', kind: 'icons', contract: 1, name: 'Look', about: 'A set.', by: 'agent', made: '', changed: '', accepted, on, content: { pictures: {} } })

let host: HTMLDivElement
let root: Root

beforeAll(() => {
  ;(globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }).IS_REACT_ACT_ENVIRONMENT = true
  globalThis.ResizeObserver ??= class {
    observe() {}
    unobserve() {}
    disconnect() {}
  } as unknown as typeof ResizeObserver
})
beforeEach(() => {
  host = document.createElement('div')
  document.body.append(host)
  root = createRoot(host)
})
afterEach(() => {
  act(() => root.unmount())
  host.remove()
  setKnown([])
})

/** What the rail's select shows as the diagram's shape theme. */
const shown = (): string => host.querySelector('button')?.textContent ?? ''

describe('the sets a chooser lists', () => {
  it('are the registry\'s own for a drawing in one of them, to the letter', () => {
    for (const theme of shapeThemes()) expect(chooserSets(theme.id)).toBe(shapeThemes())
    expect(chooserSets('no-such-theme')).toBe(shapeThemes())
    expect(awaySet('tiles')).toBeNull()
    expect(awaySet('no-such-theme')).toBeNull()
  })

  /** The name of the last set that ships: a set of a person stands after it. */
  const LAST_SHIPPED = SHIPPED_SETS[SHIPPED_SETS.length - 1].name

  it('name a drawing\'s own set while it is away, as one row more before Classic shapes', () => {
    expect(awaySet('x-look')).toMatchObject({ id: 'x-look', name: 'x-look (not in this app)' })
    expect(chooserSets('x-look').map((theme) => theme.name).slice(-3)).toEqual([LAST_SHIPPED, 'x-look (not in this app)', 'Classic shapes'])
    setKnown([{ id: 'x-look', extension: kept(true, false) }])
    expect(awaySet('x-look')?.name).toBe('Look (switched off)')
    setKnown([{ id: 'x-look', extension: kept(false, true) }])
    expect(awaySet('x-look')?.name).toBe('Look (offered, not added yet)')
    const giveBack = registerShapeTheme(LOOK, {})
    expect(awaySet('x-look')).toBeNull()
    expect(chooserSets('x-look').map((theme) => theme.name).slice(-3)).toEqual([LAST_SHIPPED, 'Look', 'Classic shapes'])
    giveBack()
  })
})

describe('the rail\'s select', () => {
  it('shows the set a drawing is in while the set is away, and the set itself the moment it comes: no reload, no line of its own', () => {
    act(() => root.render(<ThemeSwitcher themeId="x-look" onDone={() => {}} />))
    expect(shown()).toContain('x-look (not in this app)')
    expect(host.textContent).toContain('Icon tiles stand in for its pictures until it is back.')

    act(() => setKnown([{ id: 'x-look', extension: kept(true, false) }]))
    expect(shown()).toContain('Look (switched off)')

    let giveBack = () => {}
    act(() => {
      giveBack = registerShapeTheme(LOOK, {})
    })
    expect(shown()).toContain('Look')
    expect(shown()).not.toContain('switched off')
    expect(host.textContent).toContain('A set from outside.')

    act(() => giveBack())
    expect(shown()).toContain('Look (switched off)')
  })

  it('shows a built-in set as ever', () => {
    act(() => root.render(<ThemeSwitcher themeId="notation" onDone={() => {}} />))
    expect(shown()).toContain('Notation')
  })
})
