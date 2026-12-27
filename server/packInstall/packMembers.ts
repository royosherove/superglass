import path from 'node:path'
import { MEMBER_LEFT } from '../../src/extend/packs/leftSays'
import { PACK_LIMITS } from '../../src/extend/packs/manifest'
import { packExtensions } from '../../src/extend/packs/packExtensions'
import type { PackMember } from '../../src/extend/packs/packExtensions'
import { EXTENSIONS } from '../../src/extend/packs/packPath'
import { sha256Of } from '../linkedCopies'
import { bytesOf, extensionFilesIn, kindFolder, textIn } from '../packs'

/**
 * The views and rules that a pack in a folder of this computer brings in its folder `extensions`, read for a
 * check of the pack and for the list before an install. Whoever asks has read the pack's small file, which
 * says that the pack brings extensions, and has registered the kinds and loaded their work (`workOf`).
 *
 * The files are a stranger's, so:
 * - THE FOLDER IS READ AS THE FOLDER OF A KIND IS (`kindFolder`): no link to a folder is followed, its names
 *   are listed and its files are opened through the folder as this process holds it, and where it did not stay
 *   the folder that was looked at, no member is taken.
 * - ONLY THE FILES THAT COUNT ARE OPENED (`extensionFilesIn`): plain files that bear the name of an extension's
 *   file, as many as a pack may bring and each within its bytes. No other name of the folder is opened, and
 *   nothing that the pack's small file says names a file.
 * - EACH IS OPENED ONCE, as the file that its listing saw (`bytesOf`): another file under its name, or one that
 *   was written since, is not read, and is said as a file that cannot be read.
 * - NOTHING IS WRITTEN, ADDED OR RUN: what a file says is asked of the one door of an extension
 *   (`packExtensions`), and a member is what the door made.
 */

/** A member with the SHA-256 of the bytes of its file that were read. */
export interface MemberRead {
  member: PackMember
  sha256: string
}

export interface MembersOfPack {
  members: MemberRead[]
  /** What is said of the folder and of its files that are left: a sentence each, the folder's first. */
  left: string[]
  /**
   * How many names of the folder are a link, and how many are no plain file otherwise (a folder, a pipe, a
   * socket), as its one listing counted them: none of them is asked or opened. Not there where every name is
   * a plain file, or the folder was not listed whole or did not stay.
   */
  notFiles?: { links: number; others: number }
}

/**
 * The members of the pack in `folder`. A pack with no folder of extensions of its own, or with one that holds
 * no file that counts, gets one sentence that says so; where the folder holds a file past its bytes or more
 * names than are looked at, the reader of the pack has said that, and nothing is said again.
 */
export function membersOfPack(folder: string, bytesAt: typeof bytesOf = bytesOf): MembersOfPack {
  const left: string[] = []
  const read = kindFolder(path.join(folder, EXTENSIONS), EXTENSIONS, MEMBER_LEFT.holds, left, ({ entries, cut }, through): MembersOfPack => {
    if (cut) return { members: [], left: [] }
    const { files, left: passed } = extensionFilesIn(through, entries)
    const { links = 0, unknown: others = 0 } = passed
    const notFiles = links + others > 0 ? { notFiles: { links, others } } : {}
    if (files.length === 0) return { members: [], left: passed['heavy-extensions'] === undefined ? [MEMBER_LEFT.none] : [], ...notFiles }
    const opened = files.map(({ name, seen }) => ({ name, bytes: bytesAt(path.join(through, name), PACK_LIMITS.extensionBytes, seen) }))
    const judged = packExtensions(opened.map(({ name, bytes }) => ({ name, text: bytes === null ? null : textIn(bytes) })))
    const members = judged.flatMap((one, at) => ('member' in one ? [{ member: one.member, sha256: sha256Of(opened[at].bytes!) }] : []))
    return { members, left: judged.flatMap((one) => ('left' in one ? [one.left] : [])), ...notFiles }
  })
  return { members: read?.members ?? [], left: [...left, ...(read?.left ?? [])], ...(read?.notFiles && { notFiles: read.notFiles }) }
}
