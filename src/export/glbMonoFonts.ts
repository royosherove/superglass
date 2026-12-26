/**
 * What the writer of a 3D model file asks for before it paints words in the monospace font: the two cuts of that
 * font for a canvas. It is a part of its own that the writer asks for late, when a file is saved: a page that
 * takes the writer for the bodies of a drawing alone takes no font of the flat files with it.
 */
export { loadMonoCanvasFonts } from './flat/raster'
