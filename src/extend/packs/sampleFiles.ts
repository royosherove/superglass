/**
 * The files of a pack's samples as an answer hands them before the pack is installed: for each sample that the
 * card names, the text of its shape's file and of its picture. The server lays them into the answer within
 * these bounds. The page reads each file again with its own readers: of a sample it keeps what it is called and
 * the kind and the colour of its shape, and the text of its picture only until that picture is read.
 */
import type { Color, ShapeKind } from '../../model/types'
import { SET_RULES } from '../../art/check'
import { PACK_LIMITS } from './manifest'
import type { PackSetFiles } from './manifest'
import { SET_BYTES_MOST } from './packPath'

export const SAMPLE_LIMITS = {
  /** Bytes of one picture: a larger one is not handed. */
  pictureBytes: 60_000,
  /** Bytes that the samples of one answer take in it, the files of shapes and the pictures together. */
  answerBytes: 2_000_000,
} as const

/** Pictures of the samples of one answer that the page reads: those of twelve packs, the most that one look reads, each with the most samples that a pack names. */
export const SAMPLE_PICTURES_MOST = 12 * PACK_LIMITS.samples

/** One sample: its id as the card says it, the text of its shape's file and the text of its picture, each only where it is handed. */
export interface SampleFile {
  id: string
  shape?: string
  picture?: string
}

/** What the page keeps of one sample: what it is called (the name that its shape's file says, or its id where it has no such file) and the kind and the colour of that shape, each null where no file says one. */
export interface Sample {
  name: string
  kind: ShapeKind | null
  fill: Color | null
}

/** The text of the picture of a sample while it waits to be read. */
export interface SamplePicture {
  of: Sample
  text: string
}

/**
 * What an answer hands of the icon sets of its packs before a pack is installed, at the most. Each text is one
 * that the check of a set wrote out. A set is handed whole within these bounds or not at all.
 */
export const SET_SHOWN_LIMITS = {
  /** Pictures of one set: the concepts that the list draws in it. */
  pictures: 6,
  /** Bytes of one picture: the signs that the check of a set keeps of a picture at the most. */
  pictureBytes: SET_RULES.picture,
  /** Bytes of the grammar of one set: those of its file at the most. */
  grammarBytes: SET_BYTES_MOST.grammar,
  /** Bytes that the sets of one answer take in it, as the answer writes their texts. */
  answerBytes: 400_000,
} as const

/** What an answer hands of the icon set of the pack of this id, while it waits for the check of a set: its grammar and a few of its pictures. */
export interface SetShown {
  of: string
  files: PackSetFiles
}
