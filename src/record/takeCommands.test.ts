import { describe, expect, it } from 'vitest'
import type { At, Take, TakeCommand } from './take'
import { commandAt, noteCommands, TAKE_COMMANDS_MOST, typesASign } from './takeCommands'
import { readTake, writeTake } from './takeWritten'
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
  it('holds no command whose id its file cannot hold: such a command is not noted, and nothing else of its look stands for it', () => {
    const noted = noteCommands()
    noted.chosen(10, { id: 'k'.repeat(81), byKey: false })
    noted.chosen(12, tidy)
    noted.looked()
    noted.chosen(20, { id: String.fromCodePoint(107, 32, 110), byKey: true })
    noted.looked()
    noted.chosen(30, undo)
    expect(noted.track).toEqual([{ ms: 30, is: undo }])
    const kept = writeTake(withCommands(stillTake(), noted.track), { made: 1_700_000_000_000 })
    expect(kept.ok && kept.text.endsWith(',"commands":[[30,"edit.undo",1]]}')).toBe(true)
  })

  it('writes the commands as they were noted, and they are read back so', () => {
    const noted = noteCommands()
    noted.chosen(100.7, tidy)
    noted.looked()
    noted.chosen(300, undo)
    const kept = writeTake(withCommands(richTake(), noted.track), { made: 1_700_000_000_000 })
    const back = kept.ok ? readTake(kept.text) : kept
    expect(back.ok && back.take.commands).toEqual([
      { ms: 100, is: tidy },
      { ms: 300, is: undo },
    ])
  })
})

describe('a chord that types a sign', () => {
  it.each(['V', 'Shift+L', '7', 'Shift+7', '/', 'Shift+/', '`', 'Space', 'Shift+Space', String.fromCodePoint(0x416)])('is %s: one key that types a letter, a digit, a mark or the blank, with Shift or without', (chord) => {
    expect(typesASign(chord)).toBe(true)
  })

  it.each(['Mod+K', 'Ctrl+V', 'Alt+V', 'Alt+Shift+7', 'Shift+Mod+Z', 'Mod+Space', 'Alt+Space', 'Mod+/'])('is not %s: Ctrl, Cmd or Alt is held with the key', (chord) => {
    expect(typesASign(chord)).toBe(false)
  })

  it.each(['Escape', 'Enter', 'Tab', 'Shift+Tab', 'ArrowLeft', 'Shift+ArrowUp', 'Delete', 'Backspace', 'Home', 'PageDown', 'F2', 'Shift+F8'])('is not %s: the key types no sign', (chord) => {
    expect(typesASign(chord)).toBe(false)
  })
})
