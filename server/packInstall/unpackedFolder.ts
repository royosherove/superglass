import { randomBytes } from 'node:crypto'
import { writeFileSync } from 'node:fs'
import path from 'node:path'
import { folderHeld, ownFolderAt } from '../keptFolder'
import type { HeldFolder } from '../keptFolder'
import { FOLDERS_MOVED, letEachGo, madeHeld, Stopped, takeAway } from './foldersHeld'

/** The word for the folder of a pack itself beside the folders in it, as `path.dirname` says it of a file that lies in none of them. */
const ITSELF = '.'

/**
 * The new folder that one pack is unpacked into, and the folder in it for each kind of file. Each is held open from
 * the moment it is made: a file is written, and taken away again, beneath the folder that holds it.
 */
export class Unpacked {
  /** Its path beneath the held `packs/`. */
  readonly folder: string
  /** Which folder of the disk it is, whatever name it bears later; null where the disk does not say. */
  private readonly which: string | null
  /** The folders that are held, by their word in the pack, the folder itself first; and which folder of the disk each one is. */
  private readonly held = new Map<string, HeldFolder & { which: string | null }>()
  /** The files that were written, as the pack names them. */
  private readonly files: string[] = []

  constructor(packs: string) {
    this.folder = path.join(packs, `.incoming-${randomBytes(6).toString('hex')}`)
    this.which = this.hold(ITSELF, madeHeld(this.folder)).which
  }

  write(as: string, bytes: Buffer): void {
    const kind = path.dirname(as)
    const folder = this.held.get(kind) ?? this.hold(kind, madeHeld(this.pathOf(kind)))
    // Noted before it is written: a write that the system refuses in the middle has made the file.
    this.files.push(as)
    try {
      writeFileSync(path.join(folder.at, path.basename(as)), bytes, { flag: 'wx', mode: 0o600 })
    } catch (error) {
      // What stood under the name before is not this step's: it is not taken away.
      if ((error as NodeJS.ErrnoException).code === 'EEXIST') this.files.pop()
      throw error
    }
  }

  /** Whether each folder that is held still stands under its name. */
  stands(): boolean {
    return [...this.held.values()].every((folder) => folder.stands())
  }

  /**
   * Whether the folder that stands under this name is the one that was unpacked; true too where the disk did not say
   * which one that is. Some disks give a folder another number as it is renamed: where the system leads to the
   * folder that is held open, whatever its name, that one is asked again.
   */
  standsAs(name: string): boolean {
    const itself = this.held.get(ITSELF)
    const now = itself !== undefined && itself.at !== this.folder ? whichFolder(itself.at) : null
    return this.which === null || ownFolderAt(name) === (now ?? this.which)
  }

  /**
   * Moves the folder while none of its folders is open, for a system that moves no open folder. Where the move
   * fails they are opened again, so that what was written can be taken away beneath them.
   */
  moveLetGo(move: () => void): void {
    const were = [...this.held]
    this.letGo()
    try {
      move()
    } catch (error) {
      for (const [kind, { which }] of were) this.openAgain(kind, which)
      throw error
    }
  }

  /** Takes away what was written, and each folder that still stands under its name where it is empty then. A file whose folder is reached by its path alone stays where that path leads to another folder. */
  takeAway(): void {
    const folders = [...this.held].filter(([, folder]) => folder.stands()).map(([kind]) => this.pathOf(kind))
    const files = this.files.flatMap((as) => {
      const folder = this.held.get(path.dirname(as))
      return folder !== undefined && (folder.stands() || whichFolder(folder.at) === folder.which) ? [path.join(folder.at, path.basename(as))] : []
    })
    takeAway([...folders, ...files])
  }

  letGo(): void {
    const held = [...this.held.values()]
    this.held.clear()
    letEachGo(held)
  }

  /** The path of one of its folders, beneath the folder around it. */
  private pathOf(kind: string): string {
    const itself = this.held.get(ITSELF)
    return kind === ITSELF || itself === undefined ? this.folder : path.join(itself.at, kind)
  }

  /** Opens one of its folders again; throws where it is not the one that was held before. */
  private openAgain(kind: string, which: string | null): void {
    const folder = folderHeld(this.pathOf(kind))
    if (whichFolder(folder.at) !== which) {
      letEachGo([folder])
      throw new Stopped(FOLDERS_MOVED)
    }
    this.hold(kind, folder)
  }

  private hold(kind: string, opened: HeldFolder): HeldFolder & { which: string | null } {
    const folder = { ...opened, which: whichFolder(opened.at) }
    this.held.set(kind, folder)
    return folder
  }
}

/** Which folder a way into a held folder leads to: the way itself may be a link of the system's, so it is asked for what lies at its end. */
const whichFolder = (at: string): string | null => ownFolderAt(`${at}/.`)
