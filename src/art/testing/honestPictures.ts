/**
 * Pictures as drawing tools write them, for the cases of what a picture paints (../paintCount.ts): each
 * is within every bound and is handed to a browser as it stands.
 */

import { jpegHead, photoAddress } from './madePhotos'
import { PNG_ADDRESS, svgAddress } from './madePictures'

const NS = 'xmlns="http://www.w3.org/2000/svg"'
const LINK = 'xmlns:xlink="http://www.w3.org/1999/xlink"'
const many = (count: number, one: (at: number) => string): string => Array.from({ length: count }, (_, at) => one(at)).join('')
const svg = (inside: string, more = ''): string => `<svg ${NS} ${more} viewBox="0 0 400 300">${inside}</svg>`

const at = (index: number, across: number, step: number): string => `x="${(index % across) * step}" y="${Math.floor(index / across) * step}"`

const INNER = svg('<rect width="40" height="40" rx="6" fill="#f08c00"/><path d="M8 20h24" stroke="#fff" stroke-width="4"/>')

export const HONEST_PICTURES: Record<string, string> = {
  'a logo with a clip path and a gradient, styled by classes': svg(
    `<defs><style>.st0{clip-path:url(#SVGID_2_);}.st1{fill:url(#SVGID_3_);}.st2{fill:#FFFFFF;}</style></defs>
    <g><defs><rect id="SVGID_1_" width="400" height="300"/></defs><clipPath id="SVGID_2_"><use xlink:href="#SVGID_1_" style="overflow:visible;"/></clipPath>
    <linearGradient id="SVGID_3_" gradientUnits="userSpaceOnUse" x1="0" y1="0" x2="400" y2="0"><stop offset="0" style="stop-color:#1c7ed6"/><stop offset="1" style="stop-color:#0b7285"/></linearGradient>
    <g class="st0"><circle class="st1" cx="200" cy="150" r="140"/><path class="st2" d="M120 150l60 60 110-120"/></g></g>`,
    `${LINK} version="1.1" id="Layer_1" x="0px" y="0px" style="enable-background:new 0 0 400 300;" xml:space="preserve"`,
  ),
  'a sheet of 200 icons, each a use of a symbol': svg(
    `<defs>${many(200, (at) => `<symbol id="icon-${at}" viewBox="0 0 24 24"><circle cx="12" cy="12" r="10"/><path d="M6 12h12"/><path d="M12 6v12"/><rect x="4" y="4" width="4" height="4"/><title>Icon ${at}</title></symbol>`)}</defs>
    ${many(200, (at) => `<use href="#icon-${at}" x="${(at % 20) * 20}" y="${Math.floor(at / 20) * 20}" width="16" height="16"/>`)}`,
  ),
  'a map of 300 regions filled with a hatch pattern': svg(
    `<defs><pattern id="hatch" width="6" height="6" patternUnits="userSpaceOnUse"><path d="M0 6L6 0"/><path d="M-1 1L1 -1"/><path d="M5 7L7 5"/></pattern></defs>
    ${many(300, (at) => `<path d="M${at} 0h20v20h-20z" fill="${at % 3 === 0 ? 'url(#hatch)' : '#d0ebff'}" stroke="#1864ab"/>`)}`,
  ),
  'a card with a drop shadow by a filter': svg(
    `<g filter="url(#filter0_d_1_2)"><rect x="20" y="20" width="360" height="260" rx="12" fill="white"/></g>
    <defs><filter id="filter0_d_1_2" x="0" y="0" width="400" height="300" filterUnits="userSpaceOnUse" color-interpolation-filters="sRGB"><feFlood flood-opacity="0" result="BackgroundImageFix"/><feColorMatrix in="SourceAlpha" type="matrix" values="0 0 0 0 0 0 0 0 0 0 0 0 0 0 0 0 0 0 127 0" result="hardAlpha"/><feOffset dy="4"/><feGaussianBlur stdDeviation="10"/><feComposite in2="hardAlpha" operator="out"/><feBlend mode="normal" in2="BackgroundImageFix" result="effect1_dropShadow_1_2"/><feBlend mode="normal" in="SourceGraphic" in2="effect1_dropShadow_1_2" result="shape"/></filter></defs>`,
    'fill="none"',
  ),
  'a chart of five lines with markers': svg(
    `<defs><marker id="dot" markerWidth="6" markerHeight="6" refX="3" refY="3"><circle cx="3" cy="3" r="2.5"/></marker><marker id="arrow" markerWidth="8" markerHeight="8" refX="7" refY="4" orient="auto"><path d="M0 0L8 4L0 8z"/></marker></defs>
    ${many(5, (line) => `<polyline fill="none" stroke="#1c7ed6" marker-start="url(#dot)" marker-mid="url(#dot)" marker-end="url(#arrow)" points="${many(40, (at) => `${at * 10},${150 + line * 20 + (at % 5) * 6} `)}"/>`)}
    <line x1="0" y1="290" x2="400" y2="290" stroke="#000" marker-end="url(#arrow)"/>`,
  ),
  'a picture that holds a PNG as an address': svg(`<image width="400" height="300" preserveAspectRatio="none" xlink:href="${PNG_ADDRESS}"/><rect width="400" height="300" fill="none" stroke="#000"/>`, LINK),
  'a drawing with gradients that inherit, and its styles in attributes': svg(
    `<sodipodi:namedview id="base" pagecolor="#ffffff" inkscape:zoom="1.4" inkscape:current-layer="layer1"/>
    <defs id="defs4"><linearGradient id="linearGradient3755"><stop style="stop-color:#ffffff;stop-opacity:1" offset="0" id="stop3757"/><stop style="stop-color:#1c7ed6;stop-opacity:1" offset="1" id="stop3759"/></linearGradient>
    <linearGradient inkscape:collect="always" xlink:href="#linearGradient3755" id="linearGradient3761" x1="0" y1="0" x2="400" y2="300" gradientUnits="userSpaceOnUse"/></defs>
    <g inkscape:label="Layer 1" inkscape:groupmode="layer" id="layer1" style="display:inline">${many(120, (at) => `<path style="fill:url(#linearGradient3761);fill-opacity:1;stroke:#000000;stroke-width:1px" d="m ${at * 3},10 20,0 0,20 z" id="path${at}" inkscape:connector-curvature="0"/>`)}</g>`,
    `${LINK} xmlns:sodipodi="http://sodipodi.sourceforge.net/DTD/sodipodi-0.dtd" xmlns:inkscape="http://www.inkscape.org/namespaces/inkscape" sodipodi:docname="drawing.svg" inkscape:export-filename="C:\\Users\\me\\drawing.png"`,
  ),
  'an older drawing whose DOCTYPE names its namespaces': `<?xml version="1.0" encoding="utf-8"?>
<!-- Generator: a drawing tool -->
<!DOCTYPE svg PUBLIC "-//W3C//DTD SVG 1.1//EN" "http://www.w3.org/Graphics/SVG/1.1/DTD/svg11.dtd" [
	<!ENTITY ns_extend "http://ns.adobe.com/Extensibility/1.0/">
	<!ENTITY ns_ai "http://ns.adobe.com/AdobeIllustrator/10.0/">
]>
${svg(`<switch><foreignObject requiredExtensions="&ns_ai;" x="0" y="0" width="1" height="1"><i:pgfRef xlink:href="#adobe_illustrator_pgf"></i:pgfRef></foreignObject><g i:extraneous="self"><path fill="#1c7ed6" d="M10 10h380v280h-380z"/><path fill="#fff" d="M60 60h280v180h-280z"/></g></switch>`, `${LINK} xmlns:x="&ns_extend;" xmlns:i="&ns_ai;" version="1.1" id="Layer_1"`)}`,
  'a frame with clipped groups and an alpha mask': svg(
    `<g clip-path="url(#clip0_12_34)"><rect width="400" height="300" fill="#F8F9FA"/><mask id="mask0_12_34" style="mask-type:alpha" maskUnits="userSpaceOnUse" x="0" y="0" width="400" height="300"><rect width="400" height="300" fill="#D9D9D9"/></mask>
    <g mask="url(#mask0_12_34)">${many(40, (at) => `<path d="M${at * 10} 0V300" stroke="#DEE2E6"/>`)}</g><g clip-path="url(#clip1_12_34)"><circle cx="200" cy="150" r="80" fill="url(#paint0_linear_12_34)"/></g></g>
    <defs><linearGradient id="paint0_linear_12_34" x1="120" y1="70" x2="280" y2="230" gradientUnits="userSpaceOnUse"><stop stop-color="#1C7ED6"/><stop offset="1" stop-color="#0B7285"/></linearGradient><clipPath id="clip0_12_34"><rect width="400" height="300" fill="white"/></clipPath><clipPath id="clip1_12_34"><rect width="160" height="160" fill="white" transform="translate(120 70)"/></clipPath></defs>`,
    'fill="none"',
  ),
  'a scatter plot of 2,000 points, each a clipped use of one marker': svg(
    `<defs><path id="m1f2e" d="M 0 3 C 0.8 3 1.6 2.7 2.1 2.1 C 2.7 1.6 3 0.8 3 0 z" style="stroke: #1f77b4"/><clipPath id="p8a1"><rect x="50" y="30" width="330" height="240"/></clipPath></defs>
    <g id="figure_1"><g id="axes_1"><g id="PathCollection_1">${many(2000, (at) => `<g clip-path="url(#p8a1)"><use xlink:href="#m1f2e" x="${50 + (at % 330)}" y="${30 + ((at * 7) % 240)}" style="fill: #1f77b4; stroke: #1f77b4"/></g>`)}</g></g></g>`,
    LINK,
  ),
  'a diagram whose labels are HTML in foreign objects': svg(
    `<defs/><g><rect x="20" y="20" width="120" height="60" fill="#ffffff" stroke="#000000" pointer-events="all"/>
    <g transform="translate(-0.5 -0.5)"><switch><foreignObject pointer-events="none" width="100%" height="100%" requiredFeatures="http://www.w3.org/TR/SVG11/feature#Extensibility" style="overflow: visible; text-align: left;"><div xmlns="http://www.w3.org/1999/xhtml" style="display: flex; align-items: unsafe center; justify-content: unsafe center; width: 118px; height: 1px; padding-top: 50px; margin-left: 21px;"><div data-drawio-colors="color: rgb(0, 0, 0); " style="box-sizing: border-box; font-size: 0px; text-align: center;"><div style="display: inline-block; font-size: 12px; font-family: Helvetica; color: rgb(0, 0, 0); line-height: 1.2; pointer-events: all; white-space: normal; overflow-wrap: normal;">Orders</div></div></div></foreignObject><text x="80" y="54" fill="rgb(0, 0, 0)" font-family="Helvetica" font-size="12px" text-anchor="middle">Orders</text></switch></g>
    <image x="200" y="20" width="48" height="48" xlink:href="${PNG_ADDRESS}" preserveAspectRatio="none"/></g>`,
    `${LINK} version="1.1"`,
  ),
  'a flowchart whose style sheet names its arrow heads by class': svg(
    `<style>#mermaid-1{font-family:"trebuchet ms",verdana,arial,sans-serif;font-size:16px;fill:#333;}#mermaid-1 .node rect,#mermaid-1 .node circle{fill:#ECECFF;stroke:#9370DB;stroke-width:1px;}#mermaid-1 .flowchart-link{stroke:#333333;fill:none;marker-end:url(#mermaid-1_flowchart-pointEnd);}#mermaid-1 .marker{fill:#333333;stroke:#333333;}@keyframes dash{to{stroke-dashoffset:0;}}</style>
    <g><marker id="mermaid-1_flowchart-pointEnd" class="marker flowchart" viewBox="0 0 10 10" refX="10" refY="5" markerUnits="userSpaceOnUse" markerWidth="12" markerHeight="12" orient="auto"><path d="M 0 0 L 10 5 L 0 10 z" class="arrowMarkerPath" style="stroke-width: 1; stroke-dasharray: 1, 0;"/></marker>
    <g class="root"><g class="edgePaths">${many(30, (at) => `<path d="M${at * 12},40L${at * 12},120" id="L-${at}" class="edge-thickness-normal edge-pattern-solid flowchart-link LS-A LE-B" marker-end="url(#mermaid-1_flowchart-pointEnd)"/>`)}</g>
    <g class="nodes">${many(31, (at) => `<g class="node default" id="flowchart-N${at}" transform="translate(${at * 12}, 20)"><rect class="basic label-container" x="-5" y="-10" width="10" height="20"/></g>`)}</g></g></g>`,
    'id="mermaid-1" role="graphics-document document" aria-roledescription="flowchart-v2"',
  ),
  'a graph whose every path wears an arrow that is itself a path': svg(
    `<style>path{fill:none;stroke:#555;marker-end:url(#arrow)}text{font:10px sans-serif}</style>
    <defs><marker id="arrow" viewBox="0 -5 10 10" refX="15" markerWidth="6" markerHeight="6" orient="auto"><path d="M0,-5L10,0L0,5"/></marker></defs>
    ${many(60, (at) => `<path d="M${at * 6},10A50,50 0 0,1 ${at * 6 + 40},200"/>`)}${many(20, (at) => `<text x="${at * 18}" y="290">n${at}</text>`)}`,
  ),
  'a shape that is used for its own mask': svg(
    `<title>Artboard</title><desc>Created with a drawing tool.</desc><defs><rect id="path-1" x="40" y="40" width="320" height="220" rx="8"/></defs>
    <g id="Page-1" stroke="none" stroke-width="1" fill="none" fill-rule="evenodd"><g id="Artboard"><mask id="mask-2" fill="white"><use xlink:href="#path-1"/></mask><use id="Rectangle" fill="#D8D8D8" xlink:href="#path-1"/><circle id="Oval" fill="#1C7ED6" mask="url(#mask-2)" cx="340" cy="60" r="60"/></g></g>`,
    `${LINK} version="1.1"`,
  ),
  'a sketch that carries the font of its words': svg(
    `<defs><style class="style-fonts">@font-face { font-family: "Virgil"; src: url(data:font/woff2;base64,d09GMgABAAAAAAZ4AA0AAAAAC8gAAAYjAAEAAAAAAAAAAAAAAAAAAAAAAAAAAAAA); }</style></defs><rect x="0" y="0" width="400" height="300" fill="#ffffff"/>
    ${many(80, (at) => `<g stroke-linecap="round" transform="translate(${at * 4} ${at * 3}) rotate(0 50 30)"><path d="M0 0 C30 -2, 70 2, 100 0 M100 0 C101 20, 99 40, 100 60" stroke="#1e1e1e" stroke-width="1" fill="none"/></g>`)}
    <g transform="translate(20 20)"><text x="0" y="14" font-family="Virgil, Segoe UI Emoji" font-size="16px" fill="#1e1e1e" text-anchor="start" style="white-space: pre;" direction="ltr">data: orders, users</text></g>`,
  ),
  'a diagram that holds one SVG picture as an address': svg(`<rect width="400" height="300" fill="#fff"/><image x="20" y="20" width="40" height="40" xlink:href="${svgAddress(INNER)}"/><image x="80" y="20" width="40" height="40" xlink:href="${svgAddress(INNER)}"/>`, LINK),
  'a title that runs along a curve': svg(`<defs><path id="curve" d="M40 200 Q200 20 360 200"/></defs><use href="#curve" fill="none" stroke="#adb5bd"/><text font-size="20"><textPath href="#curve" startOffset="50%" text-anchor="middle">Around <tspan font-weight="bold">the bend</tspan></textPath></text>`),
  'a spinner that turns': svg(
    `<circle cx="200" cy="150" r="40" fill="none" stroke="#1c7ed6" stroke-width="8" stroke-dasharray="188 64"><animateTransform attributeName="transform" type="rotate" from="0 200 150" to="360 200 150" dur="1s" repeatCount="indefinite"/></circle>
    <circle cx="200" cy="150" r="6" fill="#1c7ed6"><animate attributeName="opacity" values="0;1;0" dur="1s" repeatCount="indefinite"/><animate attributeName="fill" values="#1c7ed6;#0b7285;#1c7ed6" dur="2s" repeatCount="indefinite"/></circle>`,
  ),
  'a photograph cut round': svg(`<defs><clipPath id="round"><circle cx="200" cy="150" r="120"/></clipPath></defs><image width="400" height="300" href="${photoAddress(jpegHead(400, 300), 'image/jpeg')}" clip-path="url(#round)"/>`),
  'an icon in a link, with its styles in a CDATA section': svg(
    `<style type="text/css"><![CDATA[ .ring{fill:none;stroke:#1c7ed6;stroke-width:3} .dot{fill:#f03e3e} /* a > b */ ]]></style><!-- top & tail -->
    <a href="#top" target="_self"><g id="top"><circle class="ring" cx="200" cy="150" r="60"/><circle class="dot" cx="200" cy="150" r="12"/><text x="200" y="250" text-anchor="middle" aria-label="metadata: version 2, draft">v2 &amp; up &#8212; &lt;draft&gt;</text></g></a>`,
    'xml:space="preserve"',
  ),
  'a poster that holds a photo whose type is written "image/jpg"': svg(`<rect width="400" height="300" fill="#fff"/><image width="400" height="300" href="${photoAddress(jpegHead(400, 300), 'image/jpg')}"/>`),
  'a QR code of 10,000 squares': svg(`<rect width="400" height="300" fill="#fff"/>${many(10_000, (index) => `<rect ${at(index, 100, 3)} width="3" height="3"/>`)}`),
  'a sheet of 500 icons, each a symbol of four paths that is used once': svg(
    `<defs>${many(500, (index) => `<symbol id="glyph-${index}" viewBox="0 0 24 24"><path d="M4 4h16v16H4z"/><path d="M8 8h8"/><path d="M8 12h8"/><path d="M8 16h5"/></symbol>`)}</defs>
    ${many(500, (index) => `<use href="#glyph-${index}" ${at(index, 25, 16)} width="14" height="14"/>`)}`,
  ),
  'a flowchart of 600 arrows that each wear one arrow head': svg(
    `<defs><marker id="head" markerWidth="8" markerHeight="8" refX="7" refY="4" orient="auto"><path d="M0 0L8 4L0 8z"/></marker></defs>
    ${many(600, (index) => `<g><rect ${at(index, 30, 13)} width="10" height="8" rx="2" fill="#e7f5ff" stroke="#1864ab"/><text ${at(index, 30, 13)} font-size="4">Step ${index}</text><path d="M${(index % 30) * 13 + 10} ${Math.floor(index / 30) * 13 + 4}h3" stroke="#1864ab" marker-end="url(#head)"/></g>`)}`,
  ),
  'a board of 300 frames, each cut by a clip path of its own': svg(
    many(300, (index) => `<g clip-path="url(#clip${index})"><rect ${at(index, 20, 20)} width="18" height="13" fill="#f8f9fa"/><rect ${at(index, 20, 20)} width="18" height="3" fill="#1c7ed6"/><text ${at(index, 20, 20)} font-size="3">Frame ${index}</text></g>`) +
      `<defs>${many(300, (index) => `<clipPath id="clip${index}"><rect ${at(index, 20, 20)} width="18" height="13" rx="2"/></clipPath>`)}</defs>`,
    'fill="none"',
  ),
  'a group of 400 shapes under one drop shadow of five steps': svg(
    `<defs><filter id="shadow" x="-0.1" y="-0.1" width="1.2" height="1.2" color-interpolation-filters="sRGB"><feFlood flood-opacity="0.4" flood-color="#000"/><feComposite in2="SourceGraphic" operator="in"/><feGaussianBlur stdDeviation="2"/><feOffset dx="2" dy="2"/><feComposite in="SourceGraphic" operator="over"/></filter></defs>
    <g filter="url(#shadow)">${many(400, (index) => `<rect ${at(index, 25, 15)} width="12" height="12" fill="#74c0fc"/>`)}</g>`,
  ),
  'a chart of 5,000 points, each a use of one circle': svg(`<defs><circle id="point" r="1.5" fill="#1c7ed6"/></defs>${many(5_000, (index) => `<use href="#point" ${at(index, 100, 4)}/>`)}`),
  'a scatter plot of 5,000 points, each a clipped use of one marker': svg(
    `<defs><path id="m5k" d="M 0 3 C 0.8 3 1.6 2.7 2.1 2.1 C 2.7 1.6 3 0.8 3 0 z" style="stroke: #1f77b4"/><clipPath id="p5k"><rect x="50" y="30" width="330" height="240"/></clipPath></defs>
    <g id="figure_1"><g id="axes_1"><g id="PathCollection_1">${many(5_000, (index) => `<g clip-path="url(#p5k)"><use xlink:href="#m5k" x="${50 + (index % 330)}" y="${30 + ((index * 7) % 240)}" style="fill: #1f77b4; stroke: #1f77b4"/></g>`)}</g></g></g>`,
    LINK,
  ),
  'a map of 2,000 regions, each filled with a hatch of two lines': svg(
    `<defs><pattern id="hatch2" width="6" height="6" patternUnits="userSpaceOnUse"><path d="M0 6L6 0"/><path d="M0 0L6 6"/></pattern></defs>
    ${many(2_000, (index) => `<path d="M${(index % 50) * 8} ${Math.floor(index / 50) * 7}h7v6h-7z" fill="url(#hatch2)" stroke="#1864ab"/>`)}`,
  ),
  'a logo whose gradients inherit in a chain of twelve': svg(
    `<defs><linearGradient id="g0"><stop offset="0" stop-color="#1c7ed6"/><stop offset="1" stop-color="#0b7285"/></linearGradient>${many(12, (index) => `<linearGradient id="g${index + 1}" xlink:href="#g${index}" gradientTransform="rotate(${index * 15})"/>`)}</defs>
    ${many(12, (index) => `<circle cx="${30 + index * 30}" cy="150" r="14" fill="url(#g${index + 1})"/>`)}`,
    LINK,
  ),
  'a diagram for light and dark pages, whose own box and shapes say each colour for both': svg(
    `<defs/><g><rect x="40" y="40" width="120" height="60" rx="9" ry="9" fill="#ffffff" stroke="#000000" pointer-events="all" style="fill: light-dark(#ffffff, var(--ge-dark-color, #121212)); stroke: light-dark(rgb(0, 0, 0), rgb(255, 255, 255));"/>
    <g fill="#000000" font-family="Helvetica" text-anchor="middle" font-size="12px" style="fill: light-dark(rgb(0, 0, 0), rgb(255, 255, 255));"><text x="100" y="74">Orders</text></g>
    <path d="M 160 70 L 233.63 70" fill="none" stroke="#000000" stroke-miterlimit="10" pointer-events="stroke" style="stroke: light-dark(rgb(0, 0, 0), rgb(255, 255, 255));"/>
    <path d="M 238.88 70 L 231.88 73.5 L 233.63 70 L 231.88 66.5 Z" fill="#000000" stroke="#000000" stroke-miterlimit="10" pointer-events="all" style="fill: light-dark(rgb(0, 0, 0), rgb(255, 255, 255)); stroke: light-dark(rgb(0, 0, 0), rgb(255, 255, 255));"/>
    <rect x="240" y="40" width="120" height="60" fill="#dae8fc" stroke="#6c8ebf" pointer-events="all" style="fill: light-dark(rgb(218, 232, 252), rgb(29, 41, 59)); stroke: light-dark(rgb(108, 142, 191), rgb(92, 121, 163));"/>
    <g fill="#000000" font-family="Helvetica" text-anchor="middle" font-size="12px" style="fill: light-dark(rgb(0, 0, 0), rgb(255, 255, 255));"><text x="300" y="74">Billing</text></g></g>`,
    `${LINK} version="1.1" style="background: transparent; background-color: light-dark(#ffffff, var(--ge-dark-color, #121212)); color-scheme: light dark;"`,
  ),
}

/** The style sheet that Mermaid writes into a flowchart, whether or not an edge of it is dashed: its dash patterns, and the height of an icon in a label as one font size. */
const FLOWCHART_SHEET =
  '#m{font-family:"trebuchet ms",verdana,arial,sans-serif;font-size:16px;fill:#333;}@keyframes edge-animation-frame{from{stroke-dashoffset:0;}}@keyframes dash{to{stroke-dashoffset:0;}}#m .edge-animation-slow{stroke-dasharray:9,5!important;stroke-dashoffset:900;animation:dash 50s linear infinite;stroke-linecap:round;}#m .edge-thickness-normal{stroke-width:1px;}#m .edge-pattern-solid{stroke-dasharray:0;}#m .edge-pattern-dashed{stroke-dasharray:3;}#m .edge-pattern-dotted{stroke-dasharray:2;}#m .marker{fill:#333333;stroke:#333333;}#m .node rect{fill:#ECECFF;stroke:#9370DB;stroke-width:1px;}#m .flowchart-link{stroke:#333333;fill:none;}#m .edgeLabel{background-color:rgba(232,232,232, 0.8);text-align:center;}#m .label-icon{display:inline-block;height:1em;overflow:visible;vertical-align:-0.125em;}'

/** A flowchart of five nodes and four edges as Mermaid writes one, each edge in the pattern that `pattern` names for it. */
function flowchart(pattern: (edge: number) => string): string {
  const edges = many(4, (edge) => `<path marker-end="url(#m_pointEnd)" style="" class="edge-thickness-normal edge-pattern-${pattern(edge)} flowchart-link" id="L_${edge}" d="M${60 + edge * 55},62L${60 + edge * 55},66.167C${60 + edge * 55},70.333,${60 + edge * 55},78.667,${70 + edge * 55},86.333"/>`)
  const nodes = many(
    5,
    (node) =>
      `<g transform="translate(${60 + node * 50}, ${35 + (node % 3) * 80})" id="flowchart-N-${node}" class="node default"><rect height="54" width="92" y="-27" x="-46" style="" class="basic label-container"/><g transform="translate(-16, -12)" style="" class="label"><rect/><foreignObject height="24" width="32"><div style="display: table-cell; white-space: nowrap; line-height: 1.5; max-width: 200px; text-align: center;" xmlns="http://www.w3.org/1999/xhtml"><span class="nodeLabel"><p>Node ${node}</p></span></div></foreignObject></g></g>`,
  )
  return `<svg aria-roledescription="flowchart-v2" role="graphics-document document" viewBox="0 0 320 220" style="max-width: 320px;" class="flowchart" ${NS} width="100%" id="m"><style>${FLOWCHART_SHEET}</style><g><marker orient="auto" markerHeight="8" markerWidth="8" markerUnits="userSpaceOnUse" refY="5" refX="5" viewBox="0 0 10 10" class="marker flowchart-v2" id="m_pointEnd"><path style="stroke-width: 1; stroke-dasharray: 1, 0;" class="arrowMarkerPath" d="M 0 0 L 10 5 L 0 10 z"/></marker><g class="root"><g class="edgePaths">${edges}</g><g class="nodes">${nodes}</g></g></g></svg>`
}

/**
 * Seven pictures as everyday tools write them, each of which says a dash beside a thing that changes what a
 * dash is measured by: a size in a style, a side in font sizes, a stroke that keeps its width, an animation of
 * the pattern. Each is within every bound, and is handed to a browser as it stands.
 */
export const EVERYDAY_PICTURES: Record<string, string> = {
  'a Mermaid flowchart with dotted edges': flowchart((edge) => (edge % 2 === 1 ? 'dotted' : 'solid')),
  'a Mermaid flowchart with no dashed edge, whose style sheet says the dash patterns all the same': flowchart(() => 'solid'),
  'a Plotly chart with a dashed line, whose strokes keep their width': `<svg class="main-svg" ${NS} ${LINK} width="700" height="450" style="background: rgb(255, 255, 255);" viewBox="0 0 700 450"><g class="cartesianlayer"><g class="gridlayer">${many(6, (line) => `<path class="xgrid crisp" transform="translate(${80 + line * 100},0)" d="M0,100v270" style="stroke: rgb(238, 238, 238); stroke-opacity: 1; stroke-width: 1px;"/>`)}</g><g class="scatterlayer"><g class="trace scatter" style="stroke-miterlimit: 2; opacity: 1;"><g class="lines"><path class="js-line" d="M80,300L180,220L280,260L380,160L480,200L580,120" style="vector-effect: non-scaling-stroke; fill: none; stroke: rgb(31, 119, 180); stroke-opacity: 1; stroke-width: 2px; opacity: 1; stroke-dasharray: 9px, 9px;"/></g></g></g></g><g class="infolayer"><g class="g-gtitle"><text class="gtitle" x="350" y="50" text-anchor="middle" style="font-family: 'Open Sans', verdana, arial, sans-serif; font-size: 17px; fill: rgb(42, 63, 95); opacity: 1; white-space: pre;">Orders a week</text></g></g></svg>`,
  'a map with a dotted border, whose strokes keep their width': `<svg ${NS} viewBox="0 0 2000 1000"><g fill="#e0e0e0" stroke="#fff" vector-effect="non-scaling-stroke">${many(6, (land) => `<path vector-effect="non-scaling-stroke" d="M${160 + land * 300} 400${many(40, (corner) => `L${(100 + land * 300 + 60 * Math.cos(corner / 6.4)).toFixed(1)} ${(400 + 60 * Math.sin(corner / 6.4)).toFixed(1)}`)}Z"/>`)}</g><path fill="none" stroke="#888" stroke-width="1" stroke-dasharray="1 2" vector-effect="non-scaling-stroke" d="M0 500${many(50, (corner) => `L${corner * 40} ${500 + (corner % 2) * 12}`)}"/></svg>`,
  'a line icon of one font size a side, drawn by a moving start of its dash': `<svg ${NS} width="1em" height="1em" viewBox="0 0 24 24"><path fill="none" stroke="currentColor" stroke-dasharray="64" stroke-dashoffset="64" stroke-linecap="round" stroke-linejoin="round" stroke-width="2" d="M12 3c4.97 0 9 4.03 9 9c0 4.97 -4.03 9 -9 9c-4.97 0 -9 -4.03 -9 -9c0 -4.97 4.03 -9 9 -9Z"><animate fill="freeze" attributeName="stroke-dashoffset" dur="0.6s" values="64;0"/></path></svg>`,
  'a spinner whose dash an animation writes': `<svg ${NS} viewBox="0 0 50 50" width="50" height="50"><circle cx="25" cy="25" r="20" fill="none" stroke="#1c7ed6" stroke-width="5" stroke-linecap="round"><animate attributeName="stroke-dasharray" values="1 150;90 150;90 150" dur="1.5s" repeatCount="indefinite"/><animate attributeName="stroke-dashoffset" values="0;-35;-124" dur="1.5s" repeatCount="indefinite"/></circle></svg>`,
  'a spinner whose dash the keyframes of a style sheet write': `<svg ${NS} class="spinner" viewBox="0 0 50 50"><style>.spinner{animation:rotate 2s linear infinite}.path{stroke:#1c7ed6;stroke-linecap:round;animation:dash 1.5s ease-in-out infinite}@keyframes rotate{100%{transform:rotate(360deg)}}@keyframes dash{0%{stroke-dasharray:1,150;stroke-dashoffset:0}50%{stroke-dasharray:90,150;stroke-dashoffset:-35}100%{stroke-dasharray:90,150;stroke-dashoffset:-124}}</style><circle class="path" cx="25" cy="25" r="20" fill="none" stroke-width="5"/></svg>`,
}
