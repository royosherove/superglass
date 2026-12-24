import { describe, expect, it } from 'vitest'
import type { At, Take, TakeCommand } from './take'
import { commandAt, noteCommands, TAKE_COMMANDS_MOST } from './takeCommands'
import { writeTake } from './takeWritten'
import { richTake, stillTake } from './takeWrittenTestkit'

const tidy: TakeCommand = { id: 'arrange.tidy', byKey: false }
const undo: TakeCommand = { id: 'edit.undo', byKey: true }
const withCommands = (take: Take, commands: ReadonlyArray<At<TakeCommand>>): Take => ({ ...take, commands })

describe('the commands that a take notes', () => {
  it('holds each with its time in whole milliseconds, in the order they were chosen', () => {
    const noted = noteCommands()
    noted.chosen(120.9, tidy)
    noted.looked()
    noted.chosen(121.2, undo)
    expect(noted.track).toEqual([
      { ms: 120, is: tidy },
      { ms: 121, is: undo },
    ])
  })

  it('holds the first alone of several that are chosen between two looks', () => {
    const noted = noteCommands()
    noted.chosen(10, tidy)
    noted.chosen(11, undo)
    noted.chosen(12, undo)
    noted.looked()
    noted.looked()
    noted.chosen(40, undo)
    noted.chosen(41, tidy)
    expect(noted.track).toEqual([
      { ms: 10, is: tidy },
      { ms: 40, is: undo },
    ])
  })

  it('holds 6,000 at the most: ten for each second of the longest take', () => {
    expect(TAKE_COMMANDS_MOST).toBe(6_000)
    const noted = noteCommands()
    for (let at = 0; at < TAKE_COMMANDS_MOST + 3; at += 1) {
      noted.chosen(at, tidy)
      noted.looked()
    }
    expect(noted.track).toHaveLength(TAKE_COMMANDS_MOST)
    expect(noted.track.at(-1)?.ms).toBe(TAKE_COMMANDS_MOST - 1)
  })
})

describe('the command of a take at a time', () => {
  const take = withCommands(stillTake(), [
    { ms: 200, is: tidy },
    { ms: 450, is: undo },
  ])

  it('is none before the first, then the one that was chosen last, with the time it was chosen at', () => {
    expect(commandAt(take, 199)).toBeUndefined()
    expect(commandAt(take, 200)).toEqual({ ms: 200, is: tidy })
    expect(commandAt(take, 449)).toEqual({ ms: 200, is: tidy })
    expect(commandAt(take, 450)).toEqual({ ms: 450, is: undo })
    expect(commandAt(take, 1000)).toEqual({ ms: 450, is: undo })
  })

  it('is none in a take that holds no commands', () => {
    expect(commandAt(stillTake(), 500)).toBeUndefined()
  })

  it('is found by halving: a track at its bound is read fourteen times at the most', () => {
    const full = withCommands(
      stillTake(),
      Array.from({ length: TAKE_COMMANDS_MOST }, (_, at) => ({ ms: at * 100, is: tidy })),
    )
    let read = 0
    expect(commandAt(full, 123_456, () => void (read += 1))?.ms).toBe(123_400)
    expect(read).toBeLessThanOrEqual(14)
  })
})

describe('a take that is kept', () => {
  it('is written byte for byte as a take that holds no commands: nothing of them reaches the text', () => {
    const beside = { made: 1_700_000_000_000 }
    const take = richTake()
    const plain = writeTake(take, beside)
    const heard = writeTake(
      withCommands(take, [
        { ms: 100, is: tidy },
        { ms: 300, is: undo },
      ]),
      beside,
    )
    expect(plain.ok).toBe(true)
    expect(heard).toEqual(plain)
    expect(JSON.stringify(heard)).not.toMatch(/arrange\.tidy|edit\.undo|commands/)
  })
})
