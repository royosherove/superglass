import { everyContent } from './factory'
import { readsAsMarkdown } from './noteDoc'
import { PICTURE_GONE } from './noteDocPictures'
import type { ArchDocument } from './types'
import { LIMITS } from './validate'

/*
 * The room that the pictures of a drawing take while it is open, counted as the reader of a file counts it
 * (./validate.ts): the pictures of its explanations and of its sticky notes share ONE allowance
 * (`LIMITS.explanationPictures`), and a picture past it is turned into one that is gone when the file is next
 * read. Whoever lays a picture into an open drawing asks here first, and says so where it has no room.
 */

/** The characters of these pictures together; one that is gone, or not there, takes none. */
export const charactersOf = (pictures: ReadonlyArray<string | undefined> | undefined): number => (pictures ?? []).reduce((sum, picture) => sum + (picture?.length ?? 0), 0)

/** The characters of every picture that shares the allowance: those of the explanations, and those of the sticky notes that read as Markdown in every diagram. */
export function pictureCharacters(doc: ArchDocument): number {
  const explained = Object.values(doc.explanations ?? {}).map(({ blocks }) => charactersOf(blocks.map((block) => (block.block === 'picture' ? block.src : undefined))))
  const noted = everyContent(doc).flatMap((content) => Object.values(content.nodes).map((node) => (readsAsMarkdown(node) ? charactersOf(node.pictures) : 0)))
  return [...explained, ...noted].reduce((sum, characters) => sum + characters, 0)
}

/** The characters that one more picture of the drawing may take; under nought where the drawing is past its allowance already. */
export const pictureRoomLeft = (doc: ArchDocument): number => LIMITS.explanationPictures - pictureCharacters(doc)

/** What is left of a drawing's allowance while pictures are laid into it one after another. */
export interface RoomLeft {
  characters: number
}

/**
 * Lays a list of pictures into a drawing with so much room left: each picture takes its room, and one that
 * finds none is gone in its place, so that the next smaller one may still fit. Answers how many found none.
 */
export function takeRoom(pictures: string[], room: RoomLeft): number {
  let past = 0
  pictures.forEach((picture, place) => {
    if (picture === PICTURE_GONE) return
    if (picture.length <= room.characters) room.characters -= picture.length
    else {
      pictures[place] = PICTURE_GONE
      past += 1
    }
  })
  return past
}
