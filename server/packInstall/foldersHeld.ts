import { mkdirSync, rmdirSync, unlinkSync } from 'node:fs'
import { folderHeld, ownFolderAt } from '../keptFolder'
import type { HeldFolder } from '../keptFolder'
import { PACKS_FOLDER, standingAt } from '../packs'

/**
 * What one step of an install or of a removal holds of the disk, from the moment it opens or makes it to its end:
 * the folders that it holds open (`Holding`), and what it made and takes away again (`takeAway`). How far each
 * system lets a folder be held: ../keptFolder.ts.
 */

/** What a step says where a folder of `packs/` is not the one that it was before. */
export const FOLDERS_MOVED = `${PACKS_FOLDER}/ changed after the list was shown. Run the command again.`

/** A step that cannot go on, with the sentence that says why. */
export class Stopped extends Error {}

/** What a step lets go at its end: one folder, or several as one. */
type Held = Pick<HeldFolder, 'letGo'>

/** Lets each go, the last first. An error of one is passed over: the answer of the step is what a person reads, and the others are let go all the same. */
export function letEachGo(held: readonly Held[]): void {
  for (const one of held.toReversed()) {
    try {
      one.letGo()
    } catch {
      // The step is done, whatever the system says of a folder that is closed.
    }
  }
}

/** The folders that one step holds open, all let go at its end. */
export class Holding {
  private readonly held: Held[] = []

  /** Lets this go too when the step ends. */
  keep<T extends Held>(opened: T): T {
    this.held.push(opened)
    return opened
  }

  /** Opens a folder of its own until the step ends; throws where none stands there or it may not be opened. */
  open(folder: string): HeldFolder {
    return this.keep(folderHeld(folder))
  }

  /** Makes a folder and holds it until the step ends (`madeHeld`). */
  make(folder: string): HeldFolder {
    return this.keep(madeHeld(folder))
  }

  letGo(): void {
    letEachGo(this.held.splice(0))
  }
}

/** Makes one folder and holds it open; fails where its name stands. One that cannot be opened is taken away again, and no other that came to stand there. */
export function madeHeld(folder: string): HeldFolder {
  mkdirSync(folder)
  const made = ownFolderAt(folder)
  try {
    return folderHeld(folder)
  } catch (error) {
    if (made !== null && ownFolderAt(folder) === made) takeAway([folder])
    throw error
  }
}

/** Takes away what one step made, the last first: a file by its name, a folder only where it is empty. */
export function takeAway(made: readonly string[]): void {
  for (const name of made.toReversed()) {
    try {
      if (standingAt(name)?.isDirectory()) rmdirSync(name)
      else unlinkSync(name)
    } catch {
      // What cannot be taken away stays under a name that no reader of packs looks at.
    }
  }
}
