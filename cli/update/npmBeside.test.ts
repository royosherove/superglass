import { mkdirSync, realpathSync, symlinkSync, writeFileSync } from 'node:fs'
import { mkdtemp, rm } from 'node:fs/promises'
import { tmpdir } from 'node:os'
import path from 'node:path'
import { afterAll, beforeAll, describe, expect, it } from 'vitest'
import { nodeIn, npmIn } from './madeUp'
import { npmCliBeside, npmEnvironment } from './npmBeside'

/** npm beside a Node, on made-up folders: nothing here is a real Node or a real npm, and nothing is started. */

let folder: string

beforeAll(async () => {
  folder = realpathSync(await mkdtemp(path.join(tmpdir(), 'npm-beside-')))
})
afterAll(() => rm(folder, { recursive: true, force: true }))

const place = (name: string): string => path.join(folder, name)

describe('npm beside the Node that runs the app', () => {
  it('is found on Unix one folder up from the folder of Node, under lib/node_modules', () => {
    const node = nodeIn(place('unix'))
    const cli = npmIn(path.join(folder, 'unix', 'lib', 'node_modules'))
    expect(npmCliBeside(node, false)).toBe(cli)
    expect(npmCliBeside(node, true)).toBeNull()
  })

  it('is found on Windows under node_modules in the folder of Node', () => {
    const node = nodeIn(place('windows'), 'node.exe')
    const cli = npmIn(path.join(folder, 'windows', 'bin', 'node_modules'))
    expect(npmCliBeside(node, true)).toBe(cli)
    expect(npmCliBeside(node, false)).toBeNull()
  })

  it('is found beside the real Node and not beside a link that leads to it', () => {
    const node = nodeIn(place('linked'))
    const cli = npmIn(path.join(folder, 'linked', 'lib', 'node_modules'))
    mkdirSync(path.join(folder, 'elsewhere', 'bin'), { recursive: true })
    const link = path.join(folder, 'elsewhere', 'bin', 'node')
    symlinkSync(node, link)
    expect(npmCliBeside(link, false)).toBeNull()
    expect(npmCliBeside(realpathSync(link), false)).toBe(cli)
  })

  it('is not a folder npm whose package.json names another package, and not one without its command line', () => {
    npmIn(path.join(folder, 'named', 'lib', 'node_modules'), 'npm-like')
    expect(npmCliBeside(nodeIn(place('named')), false)).toBeNull()
    npmIn(path.join(folder, 'bare', 'lib', 'node_modules'), 'npm', false)
    expect(npmCliBeside(nodeIn(place('bare')), false)).toBeNull()
  })

  it('is not a file named npm or npm.cmd in the folder of Node, as the first folder of a PATH holds one', () => {
    const node = nodeIn(place('onpath'))
    for (const file of ['npm', 'npm.cmd']) writeFileSync(path.join(path.dirname(node), file), '')
    expect(npmCliBeside(node, false)).toBeNull()
    expect(npmCliBeside(node, true)).toBeNull()
  })
})

describe('the environment that npm is handed', () => {
  it('is the one it is given without the settings of npm, in any case of their letters, and without the keys: neither a name nor a value of them is in it', () => {
    const held = { npm_config_registry: 'http://held-back.example', NPM_CONFIG_PREFIX: '/held/prefix', Npm_Execpath: '/held/npm', npm_lifecycle_event: 'held-event', MADE_UP_API_KEY: 'held-secret' }
    const handed = npmEnvironment({ ...held, PATH: '/usr/bin', HOME: '/home/someone', NODE_OPTIONS: undefined })
    expect(handed).toEqual({ PATH: '/usr/bin', HOME: '/home/someone' })
    const said = JSON.stringify(handed).toLowerCase()
    for (const [name, value] of Object.entries(held)) {
      expect(said).not.toContain(name.toLowerCase())
      expect(said).not.toContain(value.toLowerCase())
    }
  })
})
