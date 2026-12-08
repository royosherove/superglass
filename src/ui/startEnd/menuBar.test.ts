import { describe, expect, it } from 'vitest'
import type { Command } from '../../commands/registry'
import { createDocument } from '../../model/defaults'
import { resolveMenu } from '../chrome/menuModel'
import type { MenuContext, MenuRow } from '../chrome/menuModel'
import { FACTORY_MENUS, MENUS } from '../chrome/menuSpec'
import { FACTORY_VIEW_INFO } from '../factory/views'
import { END_POINT, START_POINT } from './ids'

/**
 * The menu bar's two ways in to a start point and an end point: in Basic one row of Flow, "Start and end
 * points"; in AI factory the foot of Factory > Build (the Factory menu itself has room for no row more inside
 * a 720px-tall window). Each row says its command's own title as it stands.
 */

const command = (id: string, title: string): Command => ({ id, title, group: 'Factory', run: () => {} })
const TWO = [command(START_POINT, 'Remove start point'), command(END_POINT, 'Set end point on 3 shapes')]

function context(commands: Command[]): MenuContext {
  const byId = new Map(commands.map((one) => [one.id, one]))
  return { lookup: { get: (id) => byId.get(id), all: () => [...byId.values()] }, doc: createDocument(), viewMode: '2d' }
}
const entriesOf = (menus: typeof MENUS, id: string) => menus.find((menu) => menu.id === id)!.entries
const sub = (rows: MenuRow[], title: string): MenuRow[] => rows.flatMap((row) => (row.type === 'submenu' && row.title === title ? row.rows : []))
const said = (rows: MenuRow[]): unknown[] => rows.map((row) => (row.type === 'command' ? row.title : row.type))

describe('Basic: Flow', () => {
  it('ends with the row “Start and end points”, the two commands under it by their titles as they stand', () => {
    const rows = resolveMenu(entriesOf(MENUS, 'flow'), context(TWO))
    expect(rows.at(-1)).toMatchObject({ type: 'submenu', title: 'Start and end points' })
    expect(said(sub(rows, 'Start and end points'))).toEqual(['Remove start point', 'Set end point on 3 shapes'])
  })

  it('has no such row until the commands are there', () => {
    expect(sub(resolveMenu(entriesOf(MENUS, 'flow'), context([])), 'Start and end points')).toEqual([])
  })
})

describe('AI factory: Factory > Build', () => {
  const build = FACTORY_VIEW_INFO.build.name
  const factory = { appMode: 'factory', view: 'build', lens: 'none', dockOpen: false } as const

  it('ends with the two rows after a line of their own, and the Factory menu itself has no row of them', () => {
    const viewCommand = command('build.edit', 'Edit what it does in a run')
    const rows = resolveMenu(entriesOf(FACTORY_MENUS, 'factory'), { ...context([...TWO, viewCommand]), factory })
    expect(said(sub(rows, build)).slice(-3)).toEqual(['separator', 'Remove start point', 'Set end point on 3 shapes'])
    expect(said(rows)).not.toContain('Remove start point')
  })
})
