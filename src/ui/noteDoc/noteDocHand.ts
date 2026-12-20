import { charactersOf, pictureRoomLeft } from '../../model/drawingPictureRoom'
import { EXPLAIN_LIMITS } from '../../model/explanationRead'
import { readsAsMarkdown } from '../../model/noteDoc'
import { picturesNamed } from '../../model/noteDocBlocks'
import { PICTURE_GONE } from '../../model/noteDocPictures'
import type { ArchDocument, ID } from '../../model/types'

/*
 * THE HAND OF A STICKY NOTE'S DIALOG (./NoteDocBody.tsx): the pictures of the note as the dialog opened and
 * those that came in since. The n-th is "picture n" of the note's lines; one that is gone keeps its place, so
 * that no line comes to name another picture. Megabytes never stand in the field: the field names a picture
 * and the hand holds it.
 */

/** The kinds of file that the dialog hands to the door of pictures: the four that a note keeps. */
export const PICTURE_TYPES: readonly string[] = ['image/png', 'image/jpeg', 'image/gif', 'image/webp']

/** The pictures of a note as its dialog takes them in hand: none of a shape that keeps none. */
export function handOf(doc: ArchDocument, id: ID | null): readonly string[] {
  const note = id === null ? undefined : doc.nodes[id]
  return note !== undefined && readsAsMarkdown(note) ? (note.pictures ?? []) : []
}

/**
 * The place that a new picture takes in the hand: the first that no line of the text names, else one more;
 * null where the note has as many pictures as it keeps and each has its line.
 */
export function placeForPicture(text: string, hand: readonly string[]): number | null {
  const named = picturesNamed(text, hand.length)
  const free = hand.findIndex((_, place) => !named.has(place + 1))
  if (free >= 0) return free
  return hand.length < EXPLAIN_LIMITS.pictures ? hand.length : null
}

/**
 * The characters that one more picture may take at a place of the hand: what the one allowance of the drawing
 * leaves (model/drawingPictureRoom.ts), with the pictures of this note counted as the hand holds them and not
 * as the drawing does, and the picture that stood at that place counted out.
 */
export function roomForPicture(doc: ArchDocument, id: ID | null, hand: readonly string[], at: number): number {
  return pictureRoomLeft(doc) + charactersOf(handOf(doc, id)) - charactersOf(hand.filter((_, place) => place !== at))
}

/**
 * The hand as the note keeps it: a picture that no line of the kept text names is gone, every other keeps its
 * place, and the list ends with a picture that has a line.
 */
export function picturesKept(label: string, hand: readonly string[]): string[] {
  const named = picturesNamed(label, hand.length)
  const kept = hand.map((picture, place) => (named.has(place + 1) ? picture : PICTURE_GONE))
  return kept.slice(0, Math.max(0, ...named))
}
