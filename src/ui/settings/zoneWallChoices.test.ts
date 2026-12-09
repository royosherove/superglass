import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { ZONE_WALL, zoneWallThick, zoneWallTop } from '../../geometry/zoneWall'
import { memoryStorage } from '../../store/testkit'
import { DEFAULT_WALLS, WALL_SIZES, wallsOf } from './zoneWallChoice'

/**
 * A person's choice of a zone's walls as this browser keeps it: one object under `superglass.zoneWalls`, read once a
 * page, kept while it differs from the defaults and removed when it does not; and what each size is to the
 * geometry.
 */

const KEY = 'superglass.zoneWalls'
const STORED_ZONE = { width: 440, depth: 300, height: 2 }

/** The module as a page that loads with `kept` in the browser's memory has it. */
async function pageWith(kept: string | null): Promise<typeof import('./zoneWallChoices')> {
  if (kept === null) localStorage.removeItem(KEY)
  else localStorage.setItem(KEY, kept)
  vi.resetModules()
  return import('./zoneWallChoices')
}

beforeEach(() => vi.stubGlobal('localStorage', memoryStorage()))
afterEach(() => vi.unstubAllGlobals())

describe('the sizes of a zone’s walls', () => {
  it('are four, smallest first: Small, Medium, Large and Extra large; Large is the usual', () => {
    expect(WALL_SIZES.map((size) => size.label)).toEqual(['Small', 'Medium', 'Large', 'Extra large'])
    expect(DEFAULT_WALLS).toEqual({ shown: 'always', size: 'large' })
  })

  it('Large is the usual wall, 16 high and 16 thick: twice Medium, the wall as it was first drawn; Extra large is three times Medium, Small half of it', () => {
    const drawn = WALL_SIZES.map((size) => {
      const walls = wallsOf({ shown: 'always', size: size.value })
      return [size.value, zoneWallTop(STORED_ZONE, walls), zoneWallThick(STORED_ZONE, walls)]
    })
    expect(drawn).toEqual([
      ['small', 4, 4],
      ['medium', 8, 8],
      ['large', ZONE_WALL.height, ZONE_WALL.thick],
      ['extraLarge', 24, 24],
    ])
    expect([ZONE_WALL.height, ZONE_WALL.thick]).toEqual([16, 16])
  })

  it('never shown, a zone has no wall whatever its size: its top is its own', () => {
    const walls = wallsOf({ shown: 'never', size: 'extraLarge' })
    expect(walls).toBe(0)
    expect(zoneWallTop(STORED_ZONE, walls)).toBe(STORED_ZONE.height)
  })
})

describe('the kept choice of a zone’s walls', () => {
  it('is the defaults in a browser that keeps nothing: the usual walls', async () => {
    const page = await pageWith(null)
    expect(page.zoneWalls()).toEqual(DEFAULT_WALLS)
    expect(page.zoneWallsInUse()).toBe(1)
  })

  it('is what the browser keeps under superglass.zoneWalls, field by field; what is no choice of a field is its default', async () => {
    expect((await pageWith('{"size":"medium"}')).zoneWalls()).toEqual({ shown: 'always', size: 'medium' })
    expect((await pageWith('{"shown":"sometimes","size":"huge","colour":"red"}')).zoneWalls()).toEqual(DEFAULT_WALLS)
    expect((await pageWith('not json')).zoneWalls()).toEqual(DEFAULT_WALLS)
  })

  it('a choice holds at once, is kept, and whoever draws by it is told; the same choice again tells nobody', async () => {
    const page = await pageWith(null)
    const told = vi.fn()
    const end = page.onZoneWallsChange(told)
    page.chooseZoneWalls('size', 'extraLarge')
    expect(page.zoneWallsInUse()).toBe(1.5)
    expect(JSON.parse(localStorage.getItem(KEY)!)).toEqual({ shown: 'always', size: 'extraLarge' })
    page.chooseZoneWalls('size', 'extraLarge')
    expect(told).toHaveBeenCalledTimes(1)
    end()
    page.chooseZoneWalls('shown', 'never')
    expect(told).toHaveBeenCalledTimes(1)
    expect(page.zoneWallsInUse()).toBe(0)
  })

  it('a second window follows a choice made in the first: told by the browser that the key changed, it reads what is kept anew and tells whoever draws by it', async () => {
    const thisWindow = new EventTarget()
    vi.stubGlobal('window', thisWindow)
    const page = await pageWith(null)
    const told = vi.fn()
    page.onZoneWallsChange(told)
    expect(page.zoneWallsInUse()).toBe(1)
    const changedElsewhere = (key: string | null) => thisWindow.dispatchEvent(Object.assign(new Event('storage'), { key }))

    localStorage.setItem(KEY, '{"size":"small"}')
    changedElsewhere('superglass.another')
    expect([told.mock.calls.length, page.zoneWallsInUse()]).toEqual([0, 1])
    changedElsewhere(KEY)
    expect([told.mock.calls.length, page.zoneWallsInUse()]).toEqual([1, 0.25])
    // Everything the browser kept was cleared in the other window: the usual walls again.
    localStorage.removeItem(KEY)
    changedElsewhere(null)
    expect([told.mock.calls.length, page.zoneWallsInUse()]).toEqual([2, 1])
  })

  it('back at the defaults nothing is kept in the browser any more', async () => {
    const page = await pageWith('{"shown":"never","size":"small"}')
    page.resetZoneWalls()
    expect(page.zoneWalls()).toEqual(DEFAULT_WALLS)
    expect(localStorage.getItem(KEY)).toBeNull()
  })
})
