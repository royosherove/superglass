/**
 * The words of the command that fills the selected shapes with a picture (./pictureFillCommand.ts): its one id,
 * its title, the second line of its row, the words it is found by, and why it is greyed. This file imports
 * nothing, so that whatever shows the command by another door reads the same words.
 */

export const PICTURE_FILL_COMMAND = 'style.picture'
export const FILL_WITH_A_PICTURE = 'Fill with a picture…'
export const PICTURE_FILL_HINT = 'A picture from your computer, repeated on the top of each selected shape'
export const PICTURE_FILL_KEYWORDS = 'texture pattern tiled image photo repeat'
export const NO_SHAPE_FOR_A_PICTURE = 'Select a shape first'
export const NO_PICTURE_HERE = 'No selected shape takes a picture: a plain shape, such as a box or an ellipse, does'

/**
 * The words of the row "Picture" of the Design tab (src/ui/inspector/PictureFillRow.tsx): its label, what stands
 * where the shown shapes differ, and what a listener hears of its width and of its button.
 */
export const PICTURE_ROW = 'Picture'
export const PICTURES_DIFFER = 'Mixed'
export const SHAPE_TILE_SIZE = 'Tile size of the picture on the selected shapes'
export const REMOVE_SHAPE_PICTURE = 'Remove the picture from the selected shapes'

/** What the row says where `count` of the `of` shown shapes that name a picture are of a kind that draws none. */
export function showsItsColour(count: number, of: number): string {
  if (count < of) return count === 1 ? 'One of these shapes is of a kind that shows its colour, not the picture' : `${count} of these shapes are of a kind that shows its colour, not the picture`
  return of === 1 ? 'This kind of shape shows its colour, not the picture' : 'Shapes of these kinds show their colour, not the picture'
}
