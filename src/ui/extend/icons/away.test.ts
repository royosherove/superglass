import { afterEach, describe, expect, it } from 'vitest'
import { registerShapeTheme, shapeThemes } from '../../../art/registry'
import type { Command } from '../../../commands/registry'
import type { Extension } from '../../../extend/format'
import { setKnown } from '../../../extend/known'
import { createDocument } from '../../../model/defaults'
import type { ArchDocument } from '../../../model/types'
import { resolveMenu } from '../../chrome/menuModel'
import type { CommandRow, MenuRow } from '../../chrome/menuModel'
import { MENUS } from '../../chrome/menuSpec'
import { artworkSource } from '../../inspector/shapeThemes'
import { awayNotice, awaySet, chooserSets, setName } from './away'

/**
 * What is said of the set a drawing is in while that set is away, in each of the four ways a set can be away
 * (the three choosers), and the row of View, Icon set.
 */

const LOOK = { id: 'x-look', name: 'Look', description: 'A set from outside.' }
const kept = (accepted: boolean): Extension =>
  ({ format: 'superglass-extension', version: 1, id: 'x-look', kind: 'icons', contract: 1, name: 'Look', about: 'A set.', by: 'agent', made: '', changed: '', accepted, on: false, content: { pictures: {} } })

function drawnIn(themeId: string): ArchDocument {
  const doc = createDocument()
  doc.settings.shapeTheme = themeId
  return doc
}

afterEach(() => setKnown([]))

describe('the shape\'s panel, of a shape of a set that is away', () => {
  it('says which set the shape is in and that Icon tiles stand in, in each of the ways a set is away, and the set\'s own name once it is there', () => {
    const said = () => artworkSource({ art: 'x-look/inbox' })
    expect(said()).toBe('From x-look (not in this app): Icon tiles stand in')
    setKnown([{ id: 'x-look', extension: kept(true) }])
    expect(said()).toBe('From Look (switched off): Icon tiles stand in')
    setKnown([], [{ id: 'x-look', kind: 'icons', name: 'Look', accepted: true }])
    expect(said()).toBe('From Look (taken out): Icon tiles stand in')
    const giveBack = registerShapeTheme(LOOK, {})
    expect(said()).toBe('From the Look theme')
    giveBack()
    expect(said()).toBe('From Look (taken out): Icon tiles stand in')
  })

  it('says of a set of the build that is not there what it said', () => {
    expect(artworkSource({ art: 'gone/slack' })).toBe('A built-in picture')
  })
})

describe('a set that is away, as the shelf knows it', () => {
  it('has one name wherever it is said: its row\'s while it is there, the shelf\'s or the one it was taken out with while it is away, else its id', () => {
    expect(setName('x-look')).toBe('x-look')
    setKnown([{ id: 'x-look', extension: kept(true) }])
    expect(setName('x-look')).toBe('Look')
    setKnown([], [{ id: 'x-look', kind: 'icons', name: 'Look', accepted: true }])
    expect(setName('x-look')).toBe('Look')
    const giveBack = registerShapeTheme({ ...LOOK, name: 'Look, as it is now' }, {})
    expect(setName('x-look')).toBe('Look, as it is now')
    giveBack()
    expect(setName('tiles')).toBe('Icon tiles')
  })

  it('is named in the row and in the notice by where it stands: switched off, offered, taken out, not in this app', () => {
    const said = () => [awaySet('x-look')?.name, awayNotice(drawnIn('x-look'))]
    // This app knows nothing of the id: both ways back are named, the pack by the folder that the id gives.
    expect(said()).toEqual(['x-look (not in this app)', 'This diagram is drawn in the icon set "x-look", which is not in this app: Icon tiles stand in. It comes back when the pack "look" is installed (Settings, Packs) or it is added as an icon set (File, Extensions).'])
    setKnown([{ id: 'x-look', extension: kept(true) }])
    expect(said()).toEqual(['Look (switched off)', 'This diagram is drawn in the icon set "Look", which is switched off: Icon tiles stand in. File, Extensions switches it on.'])
    setKnown([{ id: 'x-look', extension: kept(false) }])
    expect(said()).toEqual(['Look (offered, not added yet)', 'This diagram is drawn in the icon set "Look", which is offered and not added yet: Icon tiles stand in. File, Extensions adds it.'])
    // Taken out, it has a way back and its name: File, Extensions offers "Put back" for it.
    setKnown([], [{ id: 'x-look', kind: 'icons', name: 'Look', accepted: true }])
    expect(said()).toEqual(['Look (taken out)', 'This diagram is drawn in the icon set "Look", which was taken out: Icon tiles stand in. File, Extensions puts it back.'])
  })

  it('is no row and no sentence for a set that is there, for Classic shapes and for the shipped sets', () => {
    const giveBack = registerShapeTheme(LOOK, {})
    for (const id of ['x-look', 'classic', 'tiles', 'notation']) {
      expect(awaySet(id), id).toBeNull()
      expect(awayNotice(drawnIn(id)), id).toBeNull()
      expect(chooserSets(id), id).toBe(shapeThemes())
    }
    giveBack()
  })
})

describe('View, Icon set for a drawing whose set is away', () => {
  /** A command for every set that is there, as the app registers them. */
  const commands = (): Command[] => shapeThemes().map((theme) => ({ id: `theme.${theme.id}`, title: `Icon set: ${theme.name}`, group: 'View', run: () => {} }))
  function themeRows(doc: ArchDocument): CommandRow[] {
    const byId = new Map(commands().map((command) => [command.id, command]))
    const rows = resolveMenu(MENUS.find((menu) => menu.id === 'view')!.entries, { lookup: { get: (id) => byId.get(id), all: () => [...byId.values()] }, doc, viewMode: '2d' })
    const list = rows.find((row): row is Extract<MenuRow, { type: 'submenu' }> => row.type === 'submenu' && row.title === 'Icon set')!
    return list.rows.filter((row): row is CommandRow => row.type === 'command' && row.id !== 'theme.next')
  }

  it('names the set as one row more before Classic shapes, ticked, that nothing chooses; no other row is ticked', () => {
    setKnown([{ id: 'x-look', extension: kept(true) }])
    const rows = themeRows(drawnIn('x-look'))
    expect(rows.map((row) => row.title)).toEqual([...shapeThemes().slice(0, -1).map((theme) => theme.name), 'Look (switched off)', 'Classic shapes'])
    expect(rows.filter((row) => row.checked)).toEqual([{ type: 'command', id: 'theme.x-look', title: 'Look (switched off)', enabled: false, checked: true }])
  })

  it('is the list as ever for a drawing in a set that is there, and offers the away set to no other drawing', () => {
    setKnown([{ id: 'x-look', extension: kept(true) }])
    const rows = themeRows(drawnIn('notation'))
    expect(rows.map((row) => row.id)).toEqual(shapeThemes().map((theme) => `theme.${theme.id}`))
    expect(rows.filter((row) => row.checked).map((row) => row.id)).toEqual(['theme.notation'])
  })
})
