/**
 * svg2pdf.js declares itself an ES module package but points its `main` at a UMD bundle, which Node (and so
 * the unit tests) cannot load as a module. Importing its ES build by path works in the browser bundle and in
 * Node alike; this gives that path the package's own types.
 */
declare module 'svg2pdf.js/dist/svg2pdf.es.min.js' {
  export { svg2pdf } from 'svg2pdf.js'
}
