import { mkdirSync } from 'node:fs'
import path from 'node:path'
import { folderHeld } from './keptFolder'
import type { HeldFolder } from './keptFolder'

/**
 * The folders that one step of the shelf stands on, each inside the one before it: the shelf's own, that of the
 * history and that of the states of one id. Each that is there is opened when the step begins, and one that the
 * step makes when it is made; all are held to the end of the step (`folderHeld` of ./keptFolder.ts, which says how
 * far each system lets a folder be held). So what a step reads, keeps, writes and takes out lies in the same
 * folders, whatever comes to stand under their names meanwhile.
 */
export class StepFolders {
  /** Where the first folder lies, then the name of each other one inside the one before it. */
  private readonly names: readonly string[]
  /** The folders that are held, from the first on: none for one that was not there. */
  private readonly held: HeldFolder[] = []

  /** Opens what is there. Throws where something that is no folder of its own stands in the place of one, or the first cannot be opened. */
  constructor(...names: readonly string[]) {
    this.names = names
    try {
      while (this.held.length < names.length && this.open()) continue
    } catch (error) {
      this.letGo()
      throw error
    }
  }

  /** The way to a folder that is held; null where it was not there, or may not be read. */
  at(depth: number): string | null {
    return this.held[depth]?.at ?? null
  }

  /** The way to a folder, which is made where it is not held, with the ones around it. Throws where one cannot be. */
  made(depth: number): string {
    if (this.held.length === 0) mkdirSync(path.dirname(this.names[0]), { recursive: true })
    while (this.held.length <= depth) {
      this.mustStand()
      madeInside(this.next())
      this.held.push(folderHeld(this.next()))
    }
    return this.held[depth].at
  }

  /** Whether each folder that is held still stands under its name. */
  stand(): boolean {
    return this.held.every(({ stands }) => stands())
  }

  /** Throws where one of them stands no more under its name. */
  mustStand(): void {
    if (!this.stand()) throw new Error('Something else stands in the place of a folder of this shelf.')
  }

  /** Lets the folders go, from `depth` on. */
  letGo(depth = 0): void {
    for (const folder of this.held.splice(depth)) folder.letGo()
  }

  /** The way to the first folder that is not held. */
  private next(): string {
    const around = this.held.at(-1)
    const name = this.names[this.held.length]
    return around ? path.join(around.at, name) : name
  }

  /** Opens the next folder; false where it is not there, and of a folder inside another also where it may not be read: nothing is read of it, and nothing can be kept in it. */
  private open(): boolean {
    try {
      this.held.push(folderHeld(this.next()))
      return true
    } catch (error) {
      const code = (error as { code?: unknown } | null)?.code
      if (code === 'ENOENT' || (this.held.length > 0 && (code === 'EACCES' || code === 'EPERM'))) return false
      throw error
    }
  }
}

/** Makes a folder inside one that is there; one that is there already is as good. */
function madeInside(folder: string): void {
  try {
    mkdirSync(folder)
  } catch (error) {
    if ((error as { code?: unknown } | null)?.code !== 'EEXIST') throw error
  }
}
