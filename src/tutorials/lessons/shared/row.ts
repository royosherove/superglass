import { doorOf } from '../../doors'
import type { Tutorial } from '../../types'

/**
 * What the table of tutorials says of a lesson, for the lesson's own head. `ROWS` of ../../doors.ts is the one
 * place for a tutorial's title, what it is about, its interface and the view it is about (a view's name is
 * read from the table of names there): the list shows them before a lesson has loaded, so a lesson reads them
 * and writes none. The table reaches the lessons only through its glob, so a lesson may import it.
 */
export function rowOf(id: string): Pick<Tutorial, 'id' | 'title' | 'about' | 'app' | 'view'> {
  const door = doorOf(id)
  if (!door) throw new Error(`The table of tutorials has no row "${id}"`)
  return { id, title: door.title, about: door.about, app: door.app, ...(door.view ? { view: door.view } : {}) }
}
