import { expect, it } from 'vitest'
import { TurnsByKey } from './turnsByKey'

/** A task that writes in `log` when it begins and when it ends, and that ends when it is let go. */
function heldTask(log: string[], name: string): { run: () => Promise<string>; letGo: () => void; fail: () => void } {
  let letGo = (): void => undefined
  let fail = (): void => undefined
  const held = new Promise<void>((resolve, reject) => {
    letGo = resolve
    fail = () => reject(new Error(name))
  })
  const run = async (): Promise<string> => {
    log.push(`${name} begins`)
    await held.finally(() => log.push(`${name} ends`))
    return name
  }
  return { run, letGo: () => letGo(), fail: () => fail() }
}

/** Every step that was ready to go has gone. */
const settled = (): Promise<void> => new Promise((resolve) => setImmediate(resolve))

it('runs the tasks of one key one after the other, in the order in which they came, and hands each its own answer', async () => {
  const turns = new TurnsByKey()
  const log: string[] = []
  const [first, second] = [heldTask(log, 'first'), heldTask(log, 'second')]
  const answers = [turns.take('a', first.run), turns.take('a', second.run)]
  second.letGo()
  await settled()
  expect(log).toEqual(['first begins'])
  first.letGo()
  expect(await Promise.all(answers)).toEqual(['first', 'second'])
  expect(log).toEqual(['first begins', 'first ends', 'second begins', 'second ends'])
})

it('goes on with the next task where one fails, and only the one that failed is told', async () => {
  const turns = new TurnsByKey()
  const [first, second] = [heldTask([], 'first'), heldTask([], 'second')]
  const answers = Promise.allSettled([turns.take('a', first.run), turns.take('a', second.run)])
  first.fail()
  second.letGo()
  expect(await answers).toEqual([{ status: 'rejected', reason: new Error('first') }, { status: 'fulfilled', value: 'second' }])
})

it('lets no key wait for another', async () => {
  const turns = new TurnsByKey()
  const log: string[] = []
  const [held, free] = [heldTask(log, 'held'), heldTask(log, 'free')]
  const waits = turns.take('a', held.run)
  free.letGo()
  expect(await turns.take('b', free.run)).toBe('free')
  expect(log).not.toContain('held ends')
  held.letGo()
  expect(await waits).toBe('held')
})

it('runs a task that comes to a key whose tasks have all ended', async () => {
  const turns = new TurnsByKey()
  expect(await turns.take('a', async () => 1)).toBe(1)
  await settled()
  expect(await turns.take('a', async () => 2)).toBe(2)
})
