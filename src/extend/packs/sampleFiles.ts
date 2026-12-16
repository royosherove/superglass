/**
 * The files of a pack's samples as an answer hands them before the pack is installed: for each sample that the
 * card names, the text of its shape's file and of its picture. The server lays them into the answer within
 * these bounds. The page reads each file again with its own readers: of a sample it keeps what it is called and
 * the kind and the colour of its shape, and the text of its picture only until that picture is read.
 */
import type { Color, ShapeKind } from '../../model/types'
import { PACK_LIMITS } from './manifest'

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
