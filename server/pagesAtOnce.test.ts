import { describe, expect, it } from 'vitest'
import { PageLine, PAGES_AT_MOST, pagesIn, roomOfProcess } from './pagesAtOnce'

const GB = 1024 ** 3

/** Work that ends when the row says so, and the names of the works in the order in which they began and ended. */
function works() {
  const log: string[] = []
  const ends = new Map<string, { well: () => void; badly: () => void }>()
  const work = (name: string) => (): Promise<string> => {
    log.push(`${name} begins`)
    return new Promise((resolve, reject) => {
      ends.set(name, { well: () => resolve(name), badly: () => reject(new Error(name)) })
    }).finally(() => log.push(`${name} ends`)) as Promise<string>
  }
  return { log, work, end: (name: string) => ends.get(name)!.well(), fail: (name: string) => ends.get(name)!.badly() }
}

/** Lets everything that is ready to go on go on. */
const settled = (): Promise<void> => new Promise((resolve) => setImmediate(resolve))

describe('how many pictures are made at a time', () => {
  it.each([
    ['a large computer', 64, 240, 4],
    ['eight processors', 8, 16, 4],
    ['three', 3, 16, 3],
    ['a container of two processors on a large computer', 2, 240, 2],
    ['one processor', 1, 16, 1],
    ['a container of 3 GB on a large computer', 64, 3, 3],
    ['less than one page takes', 1, 0.5, 1],
  ])('%s', (_case, processors, gigabytes, pages) => {
    expect(pagesIn({ processors, memory: gigabytes * GB })).toBe(pages)
    expect(pages).toBeLessThanOrEqual(PAGES_AT_MOST)
  })

  it('reads the room of this process as a number of processors and of bytes that are there', () => {
    const { processors, memory } = roomOfProcess()
    expect(Number.isInteger(processors) && processors >= 1).toBe(true)
    expect(Number.isFinite(memory) && memory > 0).toBe(true)
  })
})

describe('the line of the exports that a browser makes', () => {
  it('begins as many pictures as there is room for, in the order asked, and the next as one of them ends', async () => {
    const { log, work, end } = works()
    const line = new PageLine(() => 2)
    const made = ['a', 'b', 'c', 'd'].map((name) => line.run(true, work(name)))
    await settled()
    expect(log).toEqual(['a begins', 'b begins'])
    end('b')
    await settled()
    expect(log).toEqual(['a begins', 'b begins', 'b ends', 'c begins'])
    for (const name of ['c', 'a']) end(name)
    await settled()
    end('d')
    expect(await Promise.all(made)).toEqual(['a', 'b', 'c', 'd'])
  })

  it('answers each with its own end: one that fails takes no other with it and gives its place to the next', async () => {
    const { log, work, end, fail } = works()
    const line = new PageLine(() => 2)
    const ended = Promise.allSettled(['a', 'b', 'c'].map((name) => line.run(true, work(name))))
    await settled()
    fail('a')
    await settled()
    expect(log).toEqual(['a begins', 'b begins', 'a ends', 'c begins'])
    for (const name of ['b', 'c']) end(name)
    expect((await ended).map(({ status }) => status)).toEqual(['rejected', 'fulfilled', 'fulfilled'])
  })

  it('gives a film the browser to itself: it waits for the pictures before it, and those after it wait for it', async () => {
    const { log, work, end } = works()
    const line = new PageLine(() => 4)
    const made = [line.run(true, work('a')), line.run(false, work('film')), line.run(true, work('b')), line.run(true, work('c'))]
    await settled()
    expect(log).toEqual(['a begins'])
    end('a')
    await settled()
    expect(log).toEqual(['a begins', 'a ends', 'film begins'])
    end('film')
    await settled()
    expect(log.slice(3)).toEqual(['film ends', 'b begins', 'c begins'])
    for (const name of ['b', 'c']) end(name)
    await Promise.all(made)
  })

  it('lets one that waits give its place up, with its reason, and those behind it come up; one that is being made is not touched', async () => {
    const { log, work, end } = works()
    const line = new PageLine(() => 1)
    const [first, film, gone] = [new AbortController(), new AbortController(), new AbortController()]
    gone.abort('gone')
    const made = [line.run(true, work('a'), first.signal), line.run(false, work('film'), film.signal), line.run(true, work('b'), gone.signal), line.run(true, work('c'))]
    const ended = Promise.allSettled(made)
    await settled()
    expect(line.waits).toBe(2)
    first.abort('no matter')
    film.abort('left')
    expect(line.waits).toBe(1)
    end('a')
    await settled()
    end('c')
    expect(await ended).toMatchObject([{ status: 'fulfilled' }, { status: 'rejected', reason: 'left' }, { status: 'rejected', reason: 'gone' }, { status: 'fulfilled' }])
    expect(log).toEqual(['a begins', 'a ends', 'c begins', 'c ends'])
  })

  it('asks for the room as each could begin, and makes one where there is said to be none', async () => {
    const { log, work, end } = works()
    let room = 0
    const line = new PageLine(() => room)
    const made = ['a', 'b', 'c'].map((name) => line.run(true, work(name)))
    await settled()
    expect(log).toEqual(['a begins'])
    room = 2
    end('a')
    await settled()
    expect(log).toEqual(['a begins', 'a ends', 'b begins', 'c begins'])
    for (const name of ['b', 'c']) end(name)
    await Promise.all(made)
  })
})
