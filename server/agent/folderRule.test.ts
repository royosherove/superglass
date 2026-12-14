import { describe, expect, it } from 'vitest'
import { becomesProgram, checkedAsText, checkedFromText, keepsKeys, launcherEnvironment, NODE_OPTIONS_CARRIED, programEnvironment, refusedAs, refusedByAny, standsWhereChecked, SYSTEM_PLACES, veryFolder, withoutDataVolume } from './folderRule'
import type { FolderIs, NodeIs, RefusedPlaces } from './folderRule'

/**
 * Which folders no turn is started in (docs/agent.md, "The folder the agent works in"), asked of what the file
 * system said and with no file system here: every folder is handed in with its path, its device and its inode,
 * so the names a folder has beside its real path can be written down as they would be met.
 */

/** A folder on the one disk of these cases: every path its own inode unless a case says otherwise. */
const inodes = new Map<string, bigint>()
function at(path: string, more: Partial<FolderIs> = {}): FolderIs {
  if (!inodes.has(path)) inodes.set(path, BigInt(inodes.size + 100))
  return { path, dev: 1n, ino: inodes.get(path), ...more }
}
/** A folder first, then each folder above it up to the root, as the file system would say them. */
function chain(path: string, said: Record<string, Partial<FolderIs>> = {}): FolderIs[] {
  const parts = path.split('/').filter(Boolean)
  const paths = parts.map((_, index) => `/${parts.slice(0, parts.length - index).join('/')}`)
  return [...paths, '/'].map((each) => at(each, said[each]))
}

const HOME = '/Users/ada'
const PLACES: RefusedPlaces = {
  home: chain(HOME),
  keys: [at(`${HOME}/.ssh`), at(`${HOME}/.config`), at(`${HOME}/Library`)],
  system: SYSTEM_PLACES.map((path) => at(path)),
}

describe('which folders no turn is started in', () => {
  it('takes a project in the home folder, a project\'s own dot folder and a folder outside the home folder', () => {
    for (const folder of [`${HOME}/code/shop`, `${HOME}/code/shop/.github`, '/Volumes/work/shop', '/srv/checkout']) expect(refusedAs(chain(folder), PLACES), folder).toBeNull()
  })

  it('refuses the root, the home folder and every folder that holds it', () => {
    for (const folder of ['/', '/Users', HOME]) expect(refusedAs(chain(folder), PLACES), folder).toBe('holds-home')
  })

  it('refuses where programs keep their keys: a dot folder directly in the home folder, its Library, and what lies inside', () => {
    for (const folder of [`${HOME}/.ssh`, `${HOME}/.config/gh`]) expect(refusedAs(chain(folder), PLACES), folder).toBe('keys')
    // The Library is refused under a word of its own: cloud folders stand in it, and the sentence says so.
    for (const folder of [`${HOME}/Library`, `${HOME}/Library/Keychains/x`, `${HOME}/Library/Mobile Documents/com~apple~CloudDocs/shop`]) expect(refusedAs(chain(folder), PLACES), folder).toBe('library')
    // By its name too, where the home folder's list did not have it (a dot folder made since it was read).
    expect(refusedAs(chain(`${HOME}/.aws/sso`), PLACES)).toBe('keys')
    expect(keepsKeys('.aws')).toBe(true)
    expect(keepsKeys('Library')).toBe(true)
    expect(keepsKeys('code')).toBe(false)
  })

  it('refuses the system\'s own places and what lies inside: /proc, /sys, /dev, /run, /etc, /usr, /bin, /sbin, /lib, /boot', () => {
    expect(SYSTEM_PLACES).toEqual(['/proc', '/sys', '/dev', '/run', '/etc', '/private/etc', '/usr', '/bin', '/sbin', '/lib', '/boot', 'C:\\Windows', 'C:\\Program Files', '/var', '/private/var', '/var/www', '/opt', '/srv'])
    for (const folder of ['/proc', '/proc/4711', '/sys/kernel', '/dev', '/dev/shm', '/run', '/run/user/1000', '/run/media/ada/disk']) expect(refusedAs(chain(folder), PLACES), folder).toBe('system')
    for (const place of ['/etc', '/usr', '/bin', '/sbin', '/lib', '/boot']) {
      for (const folder of [place, `${place}/shop`, `${place}/local/src/shop`]) expect(refusedAs(chain(folder), PLACES), folder).toBe('system')
    }
    // A folder whose name only begins like one is a folder like any other.
    for (const folder of ['/runs/today', '/etcetera', '/usr2/x', '/optional', '/variable/x']) expect(refusedAs(chain(folder), PLACES), folder).toBeNull()
  })

  it('refuses /var, /var/www, /opt and /srv themselves, and takes a folder in them', () => {
    for (const folder of ['/var', '/var/www', '/opt', '/srv']) expect(refusedAs(chain(folder), PLACES), folder).toBe('system')
    for (const folder of ['/opt/shop', '/srv/site', '/var/www/site', '/var/tmp/x', '/var/lib/shop/code']) expect(refusedAs(chain(folder), PLACES), folder).toBeNull()
  })

  it('takes what is no place of the system: a temporary folder, a folder of a home, a disk, the work of a user whose home folder is /root', () => {
    for (const folder of ['/tmp/x', '/home/ada/work', `${HOME}/work`, '/mnt/disk/work', '/Volumes/work/shop']) expect(refusedAs(chain(folder), PLACES), folder).toBeNull()
    const ofRoot: RefusedPlaces = { home: chain('/root'), keys: [at('/root/.ssh')], system: PLACES.system }
    expect(refusedAs(chain('/root/work'), ofRoot)).toBeNull()
    expect(refusedAs(chain('/root'), ofRoot)).toBe('holds-home')
  })

  it('says a home folder that stands in /var or /opt by the rule of the home folder, and takes a project in it', () => {
    const inVar: RefusedPlaces = { home: chain('/var/lib/ada'), keys: [], system: PLACES.system }
    for (const folder of ['/var/lib/ada', '/var/lib', '/var']) expect(refusedAs(chain(folder), inVar), folder).toBe('holds-home')
    expect(refusedAs(chain('/var/lib/ada/shop'), inVar)).toBeNull()
    expect(refusedAs(chain('/opt'), { home: chain('/opt/ada'), keys: [], system: PLACES.system })).toBe('holds-home')
  })

  it('knows a place of the system under a second name that is no link: the same device and inode', () => {
    const twice = { '/mnt/again/etc': { ino: at('/etc').ino }, '/mnt/again/opt': { ino: at('/opt').ino } }
    for (const folder of ['/mnt/again/etc', '/mnt/again/etc/ssl', '/mnt/again/opt']) expect(refusedAs(chain(folder, twice), PLACES), folder).toBe('system')
    expect(refusedAs(chain('/mnt/again/opt/shop', twice), PLACES)).toBeNull()
  })

  it('on a Mac knows /private/etc and /private/var: by the device and inode of /etc and /var, which are links to them, and by their own names where the file system gave no inode', () => {
    // As a Mac says them: /etc and /var are asked through their links, so each is listed with the numbers of the folder under /private.
    const linked: RefusedPlaces = { ...PLACES, system: [at('/etc', { ino: at('/private/etc').ino }), at('/var', { ino: at('/private/var').ino })] }
    for (const folder of ['/private/etc', '/private/etc/ssh', '/private/var']) expect(refusedAs(chain(folder), linked), folder).toBe('system')
    expect(refusedAs(chain('/private/var/folders/zz/T/shop'), linked)).toBeNull()
    const named = (path: string): FolderIs[] => chain(path).map((part) => ({ path: part.path }))
    const unnumbered: RefusedPlaces = { ...PLACES, system: SYSTEM_PLACES.map((path) => ({ path })) }
    for (const folder of ['/private/etc', '/private/etc/ssh', '/private/var']) expect(refusedAs(named(folder), unnumbered), folder).toBe('system')
    expect(refusedAs(named('/private/var/folders/zz/T/shop'), unnumbered)).toBeNull()
    // /private itself holds both and is a folder like any other.
    expect(refusedAs(chain('/private/shop'), PLACES)).toBeNull()
  })

  it('holds for the launcher too: the places come back from its one argument as they went in, a place that is refused itself among them', () => {
    const handed = (folder: string): boolean => {
      const [is] = chain(folder)
      return standsWhereChecked(chain(folder), checkedFromText(checkedAsText({ folder: is, places: [PLACES] })))
    }
    expect(checkedFromText(checkedAsText({ folder: at('/opt/shop'), places: [PLACES] })).places).toEqual([PLACES])
    for (const folder of ['/opt/shop', '/srv/site', '/var/www/site', `${HOME}/code/shop`]) expect(handed(folder), folder).toBe(true)
    for (const folder of ['/opt', '/var', '/var/www', '/etc', '/etc/ssl', '/usr/bin', '/proc/1']) expect(handed(folder), folder).toBe(false)
  })

  it('knows the home folder under a second name that is no link: the same device and inode', () => {
    // A Mac's disk under /System/Volumes/Data, as another system would say it: other paths, the same folders.
    const second = '/System/Volumes/Data/Users/ada'
    const said = {
      [second]: { ino: at(HOME).ino },
      '/System/Volumes/Data/Users': { ino: at('/Users').ino },
      '/System/Volumes/Data': { ino: at('/').ino },
      [`${second}/.ssh`]: { ino: at(`${HOME}/.ssh`).ino },
    }
    expect(refusedAs(chain(second, said), PLACES)).toBe('holds-home')
    expect(refusedAs(chain('/System/Volumes/Data/Users', said), PLACES)).toBe('holds-home')
    expect(refusedAs(chain('/System/Volumes/Data', said), PLACES)).toBe('holds-home')
    expect(refusedAs(chain(`${second}/.ssh`, said), PLACES)).toBe('keys')
    expect(refusedAs(chain(`${second}/.ssh/keys`, said), PLACES)).toBe('keys')
    // A dot folder there that no list has is refused by its name: the folder above it IS the home folder.
    expect(refusedAs(chain(`${second}/.aws/sso`, said), PLACES)).toBe('keys')
    // A project there is the project it is under its first name.
    expect(refusedAs(chain(`${second}/code/shop`, said), PLACES)).toBeNull()
  })

  it('knows a key folder on a file system that ignores case: another spelling, the same device and inode', () => {
    const spelled = { '/Users/Ada': { ino: at(HOME).ino }, '/Users/Ada/.SSH': { ino: at(`${HOME}/.ssh`).ino }, '/Users/Ada/LIBRARY': { ino: at(`${HOME}/Library`).ino } }
    expect(refusedAs(chain('/Users/Ada', spelled), PLACES)).toBe('holds-home')
    expect(refusedAs(chain('/Users/Ada/.SSH', spelled), PLACES)).toBe('keys')
    expect(refusedAs(chain('/Users/Ada/LIBRARY/Keychains', spelled), PLACES)).toBe('library')
  })

  it('knows a folder that is mounted twice: the folder above the home folder under another path', () => {
    const twice = { '/mnt/people': { ino: at('/Users').ino }, '/mnt/people/ada': { ino: at(HOME).ino }, '/mnt/people/ada/.config': { ino: at(`${HOME}/.config`).ino } }
    expect(refusedAs(chain('/mnt/people', twice), PLACES)).toBe('holds-home')
    expect(refusedAs(chain('/mnt/people/ada', twice), PLACES)).toBe('holds-home')
    expect(refusedAs(chain('/mnt/people/ada/.config/gh', twice), PLACES)).toBe('keys')
    expect(refusedAs(chain('/mnt/people/ada/code', twice), PLACES)).toBeNull()
    // And a key folder that is a link out of the home folder: what it leads to is that key folder.
    const linked: RefusedPlaces = { ...PLACES, keys: [...PLACES.keys, { path: `${HOME}/.kube`, dev: 7n, ino: 5n }] }
    expect(refusedAs(chain('/data/kube/prod', { '/data/kube': { dev: 7n, ino: 5n } }), linked)).toBe('keys')
  })

  it('takes the same inode on another device for another folder, and a folder the file system gave no inode for by its path alone', () => {
    expect(refusedAs(chain('/Volumes/work', { '/Volumes/work': { dev: 2n, ino: at(HOME).ino } }), PLACES)).toBeNull()
    const unknown: RefusedPlaces = { ...PLACES, keys: [{ path: `${HOME}/.gone` }] }
    expect(refusedAs([{ path: '/srv/a' }, { path: '/srv' }, { path: '/' }], unknown)).toBeNull()
    expect(refusedAs(chain('/srv/a', { '/srv/a': { ino: 0n } }), { ...PLACES, keys: [{ path: `${HOME}/.zero`, dev: 1n, ino: 0n }] })).toBeNull()
  })

  it('guards every home folder a user has: what HOME says and the system\'s own record of the user, where they differ', () => {
    // A server started with HOME set elsewhere: the places of that home alone do not know the user's own.
    const said: RefusedPlaces = { home: chain('/srv/scratch/home'), keys: [at('/srv/scratch/home/.config')], system: PLACES.system }
    expect(refusedAs(chain(`${HOME}/.ssh`), said)).toBeNull()
    expect(refusedAs(chain(HOME), said)).toBeNull()
    expect(refusedByAny(chain(`${HOME}/.ssh`), [said, PLACES])).toBe('keys')
    expect(refusedByAny(chain(HOME), [said, PLACES])).toBe('holds-home')
    expect(refusedByAny(chain('/srv/scratch/home/.config/gh'), [said, PLACES])).toBe('keys')
    expect(refusedByAny(chain('/srv/scratch/home'), [said, PLACES])).toBe('holds-home')
    expect(refusedByAny(chain('/srv/scratch'), [said, PLACES])).toBe('holds-home')
    expect(refusedByAny(chain('/proc/1'), [said, PLACES])).toBe('system')
    for (const folder of [`${HOME}/code/shop`, '/srv/scratch/home/code', '/srv/checkout']) expect(refusedByAny(chain(folder), [said, PLACES]), folder).toBeNull()
    expect(refusedByAny(chain(`${HOME}/.ssh`), [])).toBeNull()
  })

  it('on a Mac takes the second name of the disk off the front of a path, and nowhere else', () => {
    expect(withoutDataVolume('/System/Volumes/Data/Users/ada/.ssh', 'darwin')).toBe('/Users/ada/.ssh')
    expect(withoutDataVolume('/System/Volumes/Data', 'darwin')).toBe('/')
    expect(withoutDataVolume('/System/Volumes/Database/x', 'darwin')).toBe('/System/Volumes/Database/x')
    expect(withoutDataVolume('/Users/ada/code', 'darwin')).toBe('/Users/ada/code')
    expect(withoutDataVolume('/System/Volumes/Data/Users/ada/.ssh', 'linux')).toBe('/System/Volumes/Data/Users/ada/.ssh')
    // So the Mac's second name is refused by its text alone, whatever the file system says of its inodes.
    const named = (path: string): FolderIs[] => chain(path).map((part) => ({ path: withoutDataVolume(part.path, 'darwin') }))
    expect(refusedAs(named('/System/Volumes/Data/Users/ada/.ssh'), PLACES)).toBe('keys')
    expect(refusedAs(named('/System/Volumes/Data/Users/ada'), PLACES)).toBe('holds-home')
    expect(refusedAs(named('/System/Volumes/Data'), PLACES)).toBe('holds-home')
    expect(refusedAs(named('/System/Volumes/Data/Users/ada/code/shop'), PLACES)).toBeNull()
  })
})

describe('the very folder an earlier look took', () => {
  const shop: FolderIs = { path: '/work/shop', dev: 66306n, ino: 10844793n }

  it('is known by its device and inode: under its own path and under another, and never by its path alone where both looks gave numbers', () => {
    expect(veryFolder(shop, { ...shop })).toBe(true)
    expect(veryFolder(shop, { ...shop, path: '/work/shop-moved' })).toBe(true)
    // Another folder at the same path (moved there, or where a link at the path leads): other numbers.
    expect(veryFolder(shop, { ...shop, ino: 10843881n })).toBe(false)
    expect(veryFolder(shop, { ...shop, dev: 66307n })).toBe(false)
  })

  it('is known by its path where the file system gave no numbers at either look, an inode of 0 being none; numbers at one look and none at the other are not one folder', () => {
    expect(veryFolder({ path: '/work/shop' }, { path: '/work/shop' })).toBe(true)
    expect(veryFolder({ path: '/work/shop', dev: 5n, ino: 0n }, { path: '/work/shop', dev: 5n, ino: 0n })).toBe(true)
    expect(veryFolder({ path: '/work/shop' }, { path: '/work/other' })).toBe(false)
    expect(veryFolder(shop, { path: '/work/shop' })).toBe(false)
    expect(veryFolder({ path: '/work/shop' }, shop)).toBe(false)
  })
})

describe('whether the launcher is used: on macOS and Linux, with a Node of which its own page says that a refused call answers', () => {
  const BUILT = '/opt/superglass/dist-server/startInFolder.js'
  const SOURCE = '/code/superglass/server/agent/startInFolder.ts'
  const execve = (): never => {
    throw new Error('never called here')
  }
  const node = (version: unknown, platform: NodeJS.Platform = 'linux'): NodeIs => ({ platform, execve, versions: { node: version }, features: { typescript: 'strip' } })

  it('it is on macOS and Linux with a Node from 26.1.0 on: the built launcher always, the source file where this Node runs a .ts file by itself', () => {
    for (const version of ['26.1.0', '26.13.1', '27.0.0']) {
      expect(becomesProgram(node(version, 'linux'), BUILT), version).toBe(true)
      expect(becomesProgram(node(version, 'darwin'), BUILT), version).toBe(true)
      expect(becomesProgram(node(version), SOURCE), version).toBe(true)
    }
    expect(becomesProgram({ ...node('26.1.0'), features: { typescript: false } }, BUILT)).toBe(true)
    expect(becomesProgram({ ...node('26.1.0', 'darwin'), features: {} }, BUILT)).toBe(true)
    expect(becomesProgram({ ...node('26.1.0', 'darwin'), features: { typescript: 'transform' } }, SOURCE)).toBe(true)
  })

  it('it is not with a Node older than 26.1.0, though it has process.execve: there a call with no environment gave the program none, or a refused call ended Node', () => {
    for (const version of ['22.12.0', '22.15.0', '22.21.1', '24.10.0', '25.0.0', '26.0.0']) {
      expect(becomesProgram(node(version, 'linux'), BUILT), version).toBe(false)
      expect(becomesProgram(node(version, 'darwin'), BUILT), version).toBe(false)
      expect(becomesProgram(node(version), SOURCE), version).toBe(false)
    }
  })

  it('it is not with a version that cannot be read: no text, text that is not three numbers, a nightly or a release candidate of a Node', () => {
    for (const version of [undefined, null, 26, '', 'v26.13.1', '26.1', '26', 'twenty-six', '26.13.1-nightly20261201', '27.0.0-rc.1', ' 26.13.1']) expect(becomesProgram(node(version), BUILT), String(version)).toBe(false)
  })

  it('it is not on Windows, on every Node', () => {
    for (const version of ['22.12.0', '22.15.0', '24.10.0', '26.0.0', '26.1.0', '26.13.1', '27.0.0']) expect(becomesProgram(node(version, 'win32'), BUILT), version).toBe(false)
  })

  it('it is not on any system but macOS and Linux, though the Node is 26.13.1 and has process.execve', () => {
    for (const platform of ['freebsd', 'openbsd', 'sunos', 'aix', 'android'] as const) expect(becomesProgram(node('26.13.1', platform), BUILT), platform).toBe(false)
    for (const platform of ['darwin', 'linux'] as const) expect(becomesProgram(node('26.13.1', platform), BUILT), platform).toBe(true)
  })

  it('it is not with a Node that has no process.execve, or from the sources with a Node that does not run a .ts file', () => {
    expect(becomesProgram({ platform: 'linux', versions: { node: '26.13.1' }, features: { typescript: 'strip' } }, BUILT)).toBe(false)
    expect(becomesProgram({ ...node('26.13.1'), execve: undefined }, SOURCE)).toBe(false)
    expect(becomesProgram({ ...node('26.13.1'), features: { typescript: false } }, SOURCE)).toBe(false)
    expect(becomesProgram({ ...node('26.13.1'), features: {} }, SOURCE)).toBe(false)
  })

  it('this very process is one it can be asked of', () => {
    expect(typeof becomesProgram(process, BUILT)).toBe('boolean')
  })
})

describe('the environment of the launcher and of the program it becomes', () => {
  const TURN = { PATH: '/usr/bin', SUPERGLASS_SERVER: 'http://127.0.0.1:5199', NODE_OPTIONS: '--require ./x.js' }

  it('the launcher is started without NODE_OPTIONS: its text goes under the carrying name, and nothing else changes', () => {
    expect(launcherEnvironment(TURN)).toEqual({ PATH: '/usr/bin', SUPERGLASS_SERVER: 'http://127.0.0.1:5199', [NODE_OPTIONS_CARRIED]: '--require ./x.js' })
    expect(NODE_OPTIONS_CARRIED).toBe('SUPERGLASS_LAUNCHER_NODE_OPTIONS')
    // What it was handed is not written in.
    expect(TURN.NODE_OPTIONS).toBe('--require ./x.js')
  })

  it('the program gets the turn\'s environment whole again: NODE_OPTIONS as it was, also where it was empty, and nothing under the carrying name', () => {
    expect(programEnvironment(launcherEnvironment(TURN))).toEqual(TURN)
    expect(programEnvironment(launcherEnvironment({ PATH: '/usr/bin', NODE_OPTIONS: '' }))).toEqual({ PATH: '/usr/bin', NODE_OPTIONS: '' })
    // Each variable where it stood: the order is the turn's own, in the launcher and in the program.
    const ordered = { FIRST: '1', NODE_OPTIONS: '--max-http-header-size=16384', LAST: '2' }
    expect(Object.keys(launcherEnvironment(ordered))).toEqual(['FIRST', NODE_OPTIONS_CARRIED, 'LAST'])
    expect(Object.keys(programEnvironment(launcherEnvironment(ordered)))).toEqual(['FIRST', 'NODE_OPTIONS', 'LAST'])
  })

  it('a turn with no NODE_OPTIONS hands nothing under the carrying name, and the program gets none', () => {
    expect(launcherEnvironment({ PATH: '/usr/bin' })).toEqual({ PATH: '/usr/bin' })
    expect(programEnvironment(launcherEnvironment({ PATH: '/usr/bin' }))).toEqual({ PATH: '/usr/bin' })
    // A variable of the carrying name in the server's own environment is not read as the turn's.
    expect(launcherEnvironment({ PATH: '/usr/bin', [NODE_OPTIONS_CARRIED]: '--require ./planted.js' })).toEqual({ PATH: '/usr/bin' })
  })
})
