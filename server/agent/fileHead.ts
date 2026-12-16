import { createHash } from 'node:crypto'
import { constants } from 'node:fs'
import { lstat, open } from 'node:fs/promises'
import { veryFolder } from './folderRule'
import type { FolderIs } from './folderRule'

/**
 * THE ONE PLACE of the server that opens a file of a chat's message (docs/agent.md, "The folder the agent works
 * in"). The beginning of the file is read once, so that it can be checked for a secret before an agent is told
 * of the file; whoever asks lets the bytes go with its answer.
 */

/** The first bytes of a file, and the size that the open file says: never less than the bytes that were read. */
export interface FileHead {
  head: Uint8Array
  size: number
}

/** Whether what the disk answers is a plain file and the very file that the check saw. */
const veryFile = (is: FolderIs, file: string, now: { dev: bigint; ino: bigint; isFile: () => boolean }): boolean => now.isFile() && veryFolder(is, { path: file, dev: now.dev, ino: now.ino })

/**
 * The first `most` bytes of the file at the real path `file`, or null where what stands there is not the plain
 * file that the check saw (`is`: its device and inode). The path is looked at without following a link, and
 * only that plain file is opened: for reading alone, following no link, never waiting, since a pipe would
 * never answer, and never as the terminal of the server. The open file is asked once more that it is that plain
 * file, is read once from its first byte, and is closed in every case.
 */
export async function fileHead(file: string, is: FolderIs, most: number): Promise<FileHead | null> {
  try {
    if (!veryFile(is, file, await lstat(file, { bigint: true }))) return null
    const handle = await open(file, constants.O_RDONLY | (constants.O_NOFOLLOW ?? 0) | (constants.O_NONBLOCK ?? 0) | (constants.O_NOCTTY ?? 0))
    try {
      const found = await handle.stat({ bigint: true })
      if (!veryFile(is, file, found)) return null
      const { bytesRead, buffer } = await handle.read(Buffer.alloc(most), 0, most, 0)
      return { head: buffer.subarray(0, bytesRead), size: Math.max(Number(found.size), bytesRead) }
    } finally {
      await handle.close()
    }
  } catch {
    return null
  }
}

/**
 * The mark of what was read of a file: SHA-256 over the name of the file as a chat keeps it, one zero byte and
 * the bytes, in small hexadecimal letters. It says which bytes were checked and nothing of what they hold.
 */
export const markOf = (name: string, head: Uint8Array): string => createHash('sha256').update(name).update(new Uint8Array(1)).update(head).digest('hex')
