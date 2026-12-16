import { expect, test } from '@playwright/test'

/**
 * The stage puts each frame hook of the scene in its place as it mounts (src/scene/frameHooks.ts): the 3D
 * library's list of hooks is never sorted for one. Counted, not timed: the sorts of that list while an example
 * opens, and the list as it then stands.
 */

type Hook = { ref?: unknown; priority?: number; store?: unknown }
type Page = { hookSorts: number; __app?: { bridge: { root: { internal: { subscribers: Hook[] } } | null } } }

test('a drawing opens without one sort of the list of frame hooks', async ({ page }) => {
  await page.addInitScript(() => {
    const held = window as unknown as Page
    const sort = Array.prototype.sort
    held.hookSorts = 0
    Array.prototype.sort = function (this: unknown[], ...how: Parameters<typeof sort>) {
      const first = this[0] as Hook | null | undefined
      if (typeof first === 'object' && first !== null && 'ref' in first && 'priority' in first && 'store' in first) held.hookSorts++
      return sort.apply(this, how)
    }
  })
  await page.goto('/?app=basic&sample=dev-workflow')
  await page.waitForFunction(() => !!(window as unknown as Page).__app?.bridge.root)
  // The count stands still once every shape and connector of the example has mounted.
  const hooks = () => page.evaluate(() => (window as unknown as Page).__app?.bridge.root?.internal.subscribers.map((hook) => hook.priority ?? Number.NaN) ?? [])
  let before: number[] = []
  await expect
    .poll(async () => {
      const now = await hooks()
      const still = now.length > 0 && now.length === before.length
      before = now
      return still
    })
    .toBe(true)
  const priorities = await hooks()
  // A hook for the shapes and the connectors of the example and for the stage's own parts, lowest priority first.
  expect(priorities.length).toBeGreaterThan(40)
  expect(priorities).toEqual([...priorities].sort((a, b) => a - b))
  expect(new Set(priorities).size).toBeGreaterThan(3)
  expect(await page.evaluate(() => (window as unknown as Page).hookSorts)).toBe(0)
})
