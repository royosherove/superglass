// @vitest-environment jsdom
import { act } from 'react'
import type { Root } from 'react-dom/client'
import { afterEach, beforeAll, beforeEach, describe, expect, it, vi } from 'vitest'
import { registerAllCommands } from '../../commands/defs'
import { resetApp } from '../../commands/defs/testkit'
import { runCommand } from '../../commands/registry'
import { chooseShapeGrouping } from '../../store/shapeGrouping'
import { startShell } from '../../store/shellChoice'
import { useUI } from '../../store/uiStore'
import { placeInPage, takeOutOfPage } from '../agent/testing/panelDom'
import { asWhereNoFolderCame } from '../chrome/leanStands'
import { awsDoorOpen } from '../rail/awsDoorOpen'
import { CLOUD_AREA, cloudMakerPacks } from '../rail/packGroups'
import { ShapeList } from './ShapeList'

/*
 * “Shape…” of the simple UI (UI-v2) in a copy of the app that does not hold the pack of AWS: the door of the packs
 * hands the model no table and no list of resource types of AWS, in every row of this file. What the list and the
 * holder of the door draw with the pack is held by their own rows (./ShapeList.test.tsx, ./AwsHolder.test.tsx).
 */

vi.mock('../../packs/shipped', async (original) => {
  const real = await original<typeof import('../../packs/shipped')>()
  return {
    ...real,
    shippedTable: (folder: string) => (folder === 'aws' ? undefined : real.shippedTable(folder)),
    shippedResourceTypes: (folder: string) => (folder === 'aws' ? undefined : real.shippedResourceTypes(folder)),
  }
})
vi.mock('../../export', async () => (await import('../../commands/defs/standIns')).exportStandIn())
vi.mock('../../persistence', async () => (await import('../../commands/defs/standIns')).persistenceStandIn())
vi.mock('../../scene/interaction', async () => (await import('../../commands/defs/standIns')).interactionStandIn())
;(globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }).IS_REACT_ACT_ENVIRONMENT = true

let page: { host: HTMLDivElement; root: Root }
const button = () => page.host.querySelector<HTMLButtonElement>('button')!
const list = () => document.querySelector<HTMLElement>('.lean-shapes')
const field = () => list()!.querySelector<HTMLInputElement>('input')!
const press = (on: Element) => act(() => void on.dispatchEvent(new MouseEvent('click', { bubbles: true, cancelable: true })))

/** Letters typed into the list's field, as React hears them. */
function type(text: string): void {
  const set = Object.getOwnPropertyDescriptor(HTMLInputElement.prototype, 'value')!.set!
  act(() => {
    set.call(field(), text)
    field().dispatchEvent(new Event('input', { bubbles: true }))
  })
}

beforeAll(() => {
  Element.prototype.hasPointerCapture = () => false
  Element.prototype.scrollIntoView = () => undefined
})

beforeEach(() => {
  localStorage.clear()
  chooseShapeGrouping('pack')
  resetApp()
  registerAllCommands()
  useUI.setState({ appMode: 'factory', factoryView: 'build', showUI: true, buildOnly: false, dialog: null })
  startShell('lean')
  page = placeInPage()
  act(() => page.root.render(<ShapeList />))
})

afterEach(() => {
  takeOutOfPage(page)
  startShell(null)
  asWhereNoFolderCame()
})

describe('the list of shapes of the simple UI where the pack of AWS brought no shape', () => {
  it('draws no door of AWS under its names, and the packs of the cloud makers stand under their words', () => {
    press(button())
    expect(list()).not.toBeNull()
    expect(list()!.querySelector('.lean-shapes__door')).toBeNull()
    expect(list()!.querySelector('[data-command="insert.aws"]')).toBeNull()
    expect(list()!.querySelector('.lean-shapes__area')?.textContent).toBe(CLOUD_AREA)
    expect(list()!.querySelectorAll('.lean-shapes__makers li')).toHaveLength(cloudMakerPacks().length)
  })

  it('names no door where a typed word finds no shape', () => {
    press(button())
    type('zzqqxx')
    const none = list()!.querySelector('.lean-shapes__none')?.textContent ?? ''
    expect(none).toContain('No shape is found by “zzqqxx”. Try “database”, “queue” or “agent”.')
    expect(none).not.toContain('look in')
  })

  it('hangs no panel of the door on “Shape…”: a run of the door’s command does nothing and raises no flag', () => {
    let ran = true
    act(() => void (ran = runCommand('insert.aws')))
    expect([ran, awsDoorOpen()]).toEqual([false, false])
    expect(document.querySelector('.rail-library--aws')).toBeNull()
    expect(document.querySelector('.k-flyout.rail-flyout--library')).toBeNull()
  })
})
