import path from 'node:path'
import { describe, expect, it } from 'vitest'
import { keepsKeys, refusedAs, refusedByAny, SYSTEM_PLACES } from './folderRule'
import type { FolderIs, RefusedPlaces } from './folderRule'

/**
 * The AppData folder of a home folder on Windows, asked of what the file system would say and with no file
 * system here: the system is handed as a value and every path is written as Windows writes it, so the rule
 * answers on any machine as it answers on Windows.
 */

/** A folder on the first disk of these cases: every path its own inode unless a case says otherwise. */
const inodes = new Map<string, bigint>()
function at(folder: string, more: Partial<FolderIs> = {}): FolderIs {
  if (!inodes.has(folder)) inodes.set(folder, BigInt(inodes.size + 100))
  return { path: folder, dev: 1n, ino: inodes.get(folder), ...more }
}
/** A folder first, then each folder above it up to the root, as the system whose paths these are would say them. */
function chain(folder: string, said: Record<string, Partial<FolderIs>> = {}, paths: Pick<typeof path, 'dirname'> = path.win32): FolderIs[] {
  const above = paths.dirname(folder)
  return above === folder ? [at(folder, said[folder])] : [at(folder, said[folder]), ...chain(above, said, paths)]
}
/** The same folders as a file system that gives no device and no inode says them: by their paths alone. */
const byPathAlone = (folders: readonly FolderIs[]): FolderIs[] => folders.map((folder) => ({ path: folder.path }))

const HOME = 'C:\\Users\\ada'
const APP_DATA = `${HOME}\\AppData`
const SYSTEM = SYSTEM_PLACES.map((place) => ({ path: place }))
const PLACES: RefusedPlaces = { home: chain(HOME), keys: [at(`${HOME}\\.ssh`), at(APP_DATA)], system: SYSTEM }

describe('the AppData folder of a home folder on Windows', () => {
  it('refuses AppData directly in the home folder and what lies inside, three folders deep too', () => {
    for (const folder of [APP_DATA, `${APP_DATA}\\Roaming`, `${APP_DATA}\\Roaming\\npm\\node_modules\\shop`]) expect(refusedAs(chain(folder), PLACES, 'win32'), folder).toBe('appdata')
  })

  it('refuses another spelling of its capitals: by the same device and inode, and by its name where the file system gave no inode', () => {
    const spelled = { [`${HOME}\\APPDATA`]: { ino: at(APP_DATA).ino } }
    expect(refusedAs(chain(`${HOME}\\APPDATA`, spelled), PLACES, 'win32')).toBe('appdata')
    expect(refusedAs(chain(`${HOME}\\APPDATA\\Local\\shop`, spelled), PLACES, 'win32')).toBe('appdata')
    const unnumbered: RefusedPlaces = { home: byPathAlone(PLACES.home), keys: byPathAlone(PLACES.keys), system: SYSTEM }
    for (const folder of [`${HOME}\\appdata`, `${HOME}\\APPDATA\\Local\\shop`]) expect(refusedAs(byPathAlone(chain(folder)), unnumbered, 'win32'), folder).toBe('appdata')
  })

  it('refuses it in the home folder under a second name: another path, the device and inode of the home folder', () => {
    const second = 'D:\\profiles\\ada'
    const said = { [second]: { ino: at(HOME).ino } }
    expect(refusedAs(chain(`${second}\\AppData`, said), PLACES, 'win32')).toBe('appdata')
    expect(refusedAs(chain(`${second}\\appdata\\Roaming\\shop`, said), PLACES, 'win32')).toBe('appdata')
    // A project there is the project it is under the first name.
    expect(refusedAs(chain(`${second}\\code\\shop`, said), PLACES, 'win32')).toBeNull()
  })

  it('refuses it in the second home folder of a user who has two', () => {
    // A server started with the home folder set elsewhere: the places of that one alone do not know the user's own.
    const said: RefusedPlaces = { home: chain('E:\\scratch\\home'), keys: [], system: SYSTEM }
    expect(refusedAs(chain(`${APP_DATA}\\Local`), said, 'win32')).toBeNull()
    expect(refusedByAny(chain(`${APP_DATA}\\Local`), [said, PLACES], 'win32')).toBe('appdata')
    expect(refusedByAny(chain('E:\\scratch\\home\\AppData\\Local'), [said, PLACES], 'win32')).toBe('appdata')
    expect(refusedByAny(chain('E:\\scratch\\home\\code'), [said, PLACES], 'win32')).toBeNull()
  })

  it('refuses a folder on another drive that the AppData of the home folder is a link to, and what lies inside', () => {
    const linked: RefusedPlaces = { ...PLACES, keys: [{ path: APP_DATA, dev: 7n, ino: 5n }] }
    const leadsThere = { 'D:\\store\\roaming': { dev: 7n, ino: 5n } }
    for (const folder of ['D:\\store\\roaming', 'D:\\store\\roaming\\npm']) expect(refusedAs(chain(folder, leadsThere), linked, 'win32'), folder).toBe('appdata')
    // Beside it, a folder that nothing leads to is taken.
    expect(refusedAs(chain('D:\\store\\other', leadsThere), linked, 'win32')).toBeNull()
  })

  it('takes a folder named AppData deeper down, a name that only begins or ends like it, and the same inode on another device', () => {
    for (const folder of [`${HOME}\\code\\shop\\AppData`, `${HOME}\\AppDataOld`, `${HOME}\\MyAppData`, 'D:\\work\\AppData']) expect(refusedAs(chain(folder), PLACES, 'win32'), folder).toBeNull()
    expect(refusedAs(chain('D:\\work', { 'D:\\work': { dev: 2n, ino: at(APP_DATA).ino } }), PLACES, 'win32')).toBeNull()
  })

  it('refuses the home folder and its dot folders on Windows as before, and takes a project', () => {
    for (const folder of [HOME, 'C:\\Users', 'C:\\']) expect(refusedAs(chain(folder), PLACES, 'win32'), folder).toBe('holds-home')
    // A dot folder that the list has, and one that it has not: by its name, read as Windows writes a path.
    for (const folder of [`${HOME}\\.ssh\\keys`, `${HOME}\\.aws`]) expect(refusedAs(chain(folder), PLACES, 'win32'), folder).toBe('keys')
    for (const folder of [`${HOME}\\code\\shop`, `${HOME}\\code\\shop\\.github`, 'D:\\work\\shop']) expect(refusedAs(chain(folder), PLACES, 'win32'), folder).toBeNull()
  })

  it('refuses the folders Windows and Program Files of the drive C and what lies inside, in other capitals by the same device and inode', () => {
    for (const folder of ['C:\\Windows', 'C:\\Windows\\System32', 'C:\\Program Files', 'C:\\Program Files\\Git\\bin']) expect(refusedAs(chain(folder), PLACES, 'win32'), folder).toBe('system')
    const numbered: RefusedPlaces = { ...PLACES, system: SYSTEM_PLACES.map((place) => at(place)) }
    const spelled = { 'C:\\WINDOWS': { ino: at('C:\\Windows').ino }, 'C:\\program files': { ino: at('C:\\Program Files').ino } }
    for (const folder of ['C:\\WINDOWS', 'C:\\WINDOWS\\system32', 'C:\\program files\\Git']) expect(refusedAs(chain(folder, spelled), numbered, 'win32'), folder).toBe('system')
  })

  it('takes a folder of those names on another drive or deeper down, and a name that only begins like one', () => {
    for (const folder of ['D:\\Windows', 'D:\\work\\Program Files', `${HOME}\\code\\Windows`, 'C:\\Windows notes', 'C:\\work\\shop']) expect(refusedAs(chain(folder), PLACES, 'win32'), folder).toBeNull()
  })

  it('takes on macOS and on Linux, and where no system is handed, what is taken today: AppData in the home folder, a project there, a project\'s dot folder, a folder outside', () => {
    for (const [platform, home] of [['darwin', '/Users/ada'], ['linux', '/home/ada'], [undefined, '/home/ada']] as const) {
      const here = (folder: string): FolderIs[] => chain(folder, {}, path.posix)
      // The list of such a home never has AppData: no name of these systems keeps keys there.
      const places: RefusedPlaces = { home: here(home), keys: [at(`${home}/.ssh`)], system: SYSTEM_PLACES.map((place) => at(place)) }
      for (const folder of [`${home}/AppData`, `${home}/AppData/Roaming/shop`, `${home}/code/shop`, `${home}/code/shop/.github`, '/srv/checkout']) {
        expect(refusedAs(here(folder), places, platform), `${platform}: ${folder}`).toBeNull()
      }
      expect(refusedAs(here(`${home}/.ssh`), places, platform), platform).toBe('keys')
    }
  })

  it('knows the name on Windows alone, in any capitals', () => {
    for (const name of ['AppData', 'APPDATA', 'appdata']) expect(keepsKeys(name, 'win32'), name).toBe(true)
    for (const name of ['AppDataOld', 'MyAppData', 'App Data', 'code']) expect(keepsKeys(name, 'win32'), name).toBe(false)
    for (const platform of ['darwin', 'linux', undefined] as const) expect(keepsKeys('AppData', platform), platform).toBe(false)
    // The names of every system are known on Windows too.
    expect(keepsKeys('.aws', 'win32')).toBe(true)
  })
})
