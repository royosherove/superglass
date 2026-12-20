import type { ContentBuilder, Point } from '../../builder'
import { addContainer, addNode, addPart, addSheet, goes } from './deployment'

/** How far apart the primary, the standby and the backups stand in their row (x). */
const STEP = 340

/** Draws a copy of the rentals database in the machine that runs it: the machine as wide and as deep as the database server of the sheet. */
function addCopy(d: ContentBuilder, key: string, name: string, [x, z]: Point): void {
  addNode(d, key, name, 'Linux', x - 110, x + 110, z - 135, z + 95)
  addContainer(d, 'database', [x, z], `database_${key}`)
}

/**
 * Inside the database server: the rentals database runs twice, on a primary that copies every change to a
 * standby, and the standby is copied to the backups each night. All three stand in one row from west to east.
 */
export function addInsideDatabaseServer(d: ContentBuilder): void {
  addSheet(d)
  addCopy(d, 'primary', 'Primary', [-STEP, 0])
  addCopy(d, 'standby', 'Standby', [0, 0])
  addPart(d, 'backups', 'Backups', [STEP, 0])

  d.link('database_primary', 'database_standby', { ...goes('replication'), from: 'e', to: 'w' })
  d.link('database_standby', 'backups', { ...goes('nightly copy'), from: 'e', to: 'w' })
}
