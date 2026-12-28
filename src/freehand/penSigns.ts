/**
 * The letters of the pen: the inked signs of ASCII, and the signs beyond it that the label font has, as strokes
 * of the centre of a pen. They are our own drawing, in the widths of the label font: a sign stands in the
 * advance that the regular cut of the label font gives it, so the table says no width. The letters and the
 * digits are drawn as a hand prints them with a marker: they lean a little to the right, a bowl does not close
 * where it began, a bar runs past its stem, and a stroke may end a little beside the cell of its sign.
 *
 * A sign is one to four strokes, written as one text of M (a stroke begins), L (a straight line to a point) and
 * Q (a curve by one bending point to a point). Every number is whole and stands on a grid of ten, in thousandths
 * of the size of the text: x from the left edge of the cell, y from the base line and rising. Small letters
 * are about 500 high, capitals, digits and tall stems about 700, and a tail reaches about 200 under the line.
 * A dot is a short stroke of its own, so that it has a length. The space has no entry: it is its advance alone.
 *
 * A letter with a mark (an e with an acute accent) has no entry: it is its letter and its mark, each drawn once
 * (`PEN_MARKS`), and may so have more than four strokes. The signs are keyed by their number, so this file stays
 * plain ASCII.
 */

/** The numbers that the letters are drawn for. */
export const PEN_LETTERS = {
  /** The units of the table to one size of the text. */
  units: 1000,
  /** The grid that every number of the table stands on. */
  grid: 10,
  /** The most strokes of one sign. */
  strokes: 4,
  /** The most inked signs of one name that the pen lays: four full lines of fifty letters. */
  signs: 200,
  /** The width of the pen as a share of the size of the text, for a regular and for a bold name. */
  width: 0.095,
  widthBold: 0.138,
  /** How far a slanted name leans to the right for each unit over the base line: the same strokes, leaned. */
  lean: 0.2,
} as const

/** The four cuts of a name, named as the table of the widths of the label font names them. */
export type PenCut = 'regular' | 'bold' | 'italic' | 'boldItalic'

/** The strokes of every sign that is drawn whole, by the number of the sign. */
export const PEN_SIGNS: Readonly<Record<number, string>> = {
  33: 'M 150 700 L 150 220 M 140 20 L 160 20', // !
  34: 'M 80 720 L 80 520 M 210 720 L 210 520', // "
  35: 'M 260 700 L 180 0 M 450 700 L 370 0 M 70 470 L 560 470 M 70 230 L 560 230', // #
  36: 'M 420 540 Q 400 640 250 640 Q 70 640 70 500 Q 70 370 250 350 Q 420 330 420 210 Q 420 60 250 60 Q 70 60 70 170 M 250 760 L 250 -70', // $
  37: 'M 180 700 Q 70 700 70 550 Q 70 400 180 400 Q 290 400 290 550 Q 290 700 180 700 M 620 300 Q 510 300 510 150 Q 510 0 620 0 Q 730 0 730 150 Q 730 300 620 300 M 640 700 L 160 0', // %
  38: 'M 550 0 L 190 500 Q 120 700 250 700 Q 380 700 360 540 Q 340 410 170 300 Q 70 230 70 130 Q 70 0 240 0 Q 430 0 550 340', // &
  39: 'M 70 720 L 70 520', // the apostrophe
  40: 'M 210 770 Q 60 620 60 270 Q 60 -80 210 -230', // (
  41: 'M 60 770 Q 210 620 210 270 Q 210 -80 60 -230', // )
  42: 'M 190 680 L 190 360 M 80 600 L 300 440 M 80 440 L 300 600', // *
  43: 'M 70 300 L 400 300 M 240 470 L 240 130', // +
  44: 'M 130 40 L 90 -110', // ,
  45: 'M 70 270 L 290 270', // -
  46: 'M 110 20 L 130 20', // .
  47: 'M 60 -60 L 330 740', // /
  48: 'M 330 690 Q 130 720 100 350 Q 70 0 240 0 Q 400 0 420 350 Q 450 690 260 740 M 190 250 L 330 460', // 0
  49: 'M 80 540 L 240 710 L 180 0', // 1
  50: 'M 90 550 Q 120 720 270 710 Q 440 690 420 520 Q 410 360 40 0 L 410 10', // 2
  51: 'M 100 600 Q 180 730 300 700 Q 480 660 210 380 Q 410 380 400 190 Q 380 0 220 0 Q 70 0 50 120', // 3
  52: 'M 290 710 L 60 230 L 450 250 M 350 490 L 310 0', // 4
  53: 'M 140 690 L 90 400 Q 420 520 390 230 Q 380 0 220 0 Q 70 0 50 110 M 130 700 L 430 720', // 5
  54: 'M 400 710 Q 100 600 70 230 Q 50 0 220 0 Q 380 0 400 220 Q 410 440 250 440 Q 120 440 70 250', // 6
  55: 'M 90 690 L 400 710 Q 230 380 150 0', // 7
  56: 'M 400 590 Q 390 720 260 710 Q 120 690 120 550 Q 110 420 250 370 Q 410 310 400 180 Q 390 0 220 0 Q 50 0 60 190 Q 70 320 240 380 Q 390 440 420 640', // 8
  57: 'M 410 560 Q 390 720 250 710 Q 100 690 80 480 Q 70 280 220 270 Q 370 270 420 600 L 320 0', // 9
  58: 'M 140 20 L 160 20 M 140 400 L 160 400', // :
  59: 'M 120 400 L 140 400 M 140 40 L 100 -110', // ;
  60: 'M 400 540 L 70 300 L 400 60', // <
  61: 'M 70 380 L 400 380 M 70 220 L 400 220', // =
  62: 'M 70 540 L 400 300 L 70 60', // >
  63: 'M 70 540 Q 70 700 220 700 Q 370 700 370 540 Q 370 400 220 340 L 220 210 M 210 20 L 230 20', // ?
  64: 'M 530 -100 Q 70 -160 70 250 Q 70 620 400 620 Q 720 620 720 250 Q 720 60 600 60 M 390 410 Q 280 410 280 250 Q 280 90 390 90 Q 500 90 500 250 Q 500 410 390 410 M 500 430 L 500 150 Q 500 60 600 60', // @
  65: 'M 40 0 L 300 720 L 460 0 M 80 240 L 460 260', // A
  66: 'M 110 710 L 50 0 M 70 700 L 270 710 Q 470 700 450 550 Q 440 400 250 390 L 120 380 M 250 390 Q 480 380 460 190 Q 450 0 220 0 L 20 0', // B
  67: 'M 480 550 Q 470 720 310 710 Q 100 690 70 350 Q 50 0 260 0 Q 410 0 460 160', // C
  68: 'M 110 710 L 50 0 M 60 690 L 240 700 Q 510 700 480 350 Q 450 0 180 0 L 20 10', // D
  69: 'M 460 710 L 110 700 L 50 0 L 430 10 M 80 370 L 380 380', // E
  70: 'M 460 710 L 110 700 L 50 0 M 80 350 L 360 380', // F
  71: 'M 480 560 Q 470 720 310 710 Q 100 690 70 350 Q 50 0 260 0 Q 420 0 450 180 L 470 330 L 280 320', // G
  72: 'M 110 710 L 50 0 M 510 690 L 470 0 M 40 340 L 530 380', // H
  73: 'M 150 700 L 100 0 M 90 700 L 210 710 M 40 0 L 160 10', // I
  74: 'M 410 710 L 370 200 Q 360 0 200 0 Q 60 0 60 170', // J
  75: 'M 110 710 L 50 0 M 490 710 L 80 290 M 200 400 L 460 0', // K
  76: 'M 110 710 L 50 0 L 410 10', // L
  77: 'M 40 0 L 110 710 L 310 230 L 570 710 L 540 0', // M
  78: 'M 50 0 L 110 710 L 490 0 L 550 720', // N
  79: 'M 360 690 Q 100 730 70 350 Q 50 0 250 0 Q 450 0 480 350 Q 500 690 270 740', // O
  80: 'M 110 710 L 50 0 M 70 690 L 260 700 Q 480 700 470 510 Q 450 330 240 320 L 80 320', // P
  81: 'M 350 690 Q 100 730 70 350 Q 50 0 240 0 Q 430 0 460 350 Q 480 690 260 740 M 290 190 L 440 -60', // Q
  82: 'M 110 710 L 50 0 M 70 690 L 270 700 Q 480 700 470 510 Q 450 330 240 320 L 80 320 M 230 320 L 450 0', // R
  83: 'M 460 570 Q 440 720 290 710 Q 100 690 90 540 Q 90 390 270 360 Q 440 320 430 180 Q 420 0 240 0 Q 80 0 50 140', // S
  84: 'M 70 680 L 500 720 M 300 700 L 240 0', // T
  85: 'M 100 710 L 70 230 Q 60 0 260 0 Q 460 0 480 240 L 520 720', // U
  86: 'M 90 710 L 250 0 L 500 720', // V
  87: 'M 90 710 L 200 0 L 400 540 L 510 0 L 730 720', // W
  88: 'M 100 710 L 440 0 M 500 710 L 40 0', // X
  89: 'M 90 710 L 270 340 M 490 720 L 270 340 L 240 0', // Y
  90: 'M 90 690 L 440 710 L 40 0 L 410 10', // Z
  91: 'M 290 760 L 70 760 L 70 -220 L 290 -220', // [
  92: 'M 60 740 L 330 -60', // the backslash
  93: 'M 70 760 L 290 760 L 290 -220 L 70 -220', // ]
  94: 'M 70 400 L 220 700 L 360 400', // ^
  95: 'M 70 -110 L 380 -110', // _
  96: 'M 60 740 L 140 620', // the grave accent
  97: 'M 380 380 Q 350 500 220 480 Q 70 460 50 230 Q 40 0 170 0 Q 300 0 370 250 M 400 520 L 360 100 Q 350 0 420 30', // a
  98: 'M 110 730 L 50 0 M 70 280 Q 120 500 280 490 Q 440 480 430 240 Q 410 0 230 0 Q 130 0 80 70', // b
  99: 'M 400 380 Q 380 510 250 500 Q 80 480 60 240 Q 50 0 230 0 Q 340 0 400 140', // c
  100: 'M 420 380 Q 400 500 260 490 Q 80 470 60 230 Q 50 0 200 0 Q 340 0 420 240 M 470 720 L 400 0', // d
  101: 'M 70 220 L 400 320 Q 430 530 270 520 Q 80 510 60 240 Q 50 0 230 0 Q 350 0 420 130', // e
  102: 'M 330 640 Q 150 790 140 500 L 100 0 M 40 440 L 300 480', // f
  103: 'M 410 390 Q 390 510 250 500 Q 80 490 60 250 Q 50 10 210 10 Q 330 10 400 240 M 430 520 L 380 -60 Q 370 -210 210 -210 Q 110 -200 60 -140', // g
  104: 'M 110 740 L 50 0 M 70 290 Q 120 520 300 500 Q 430 480 420 280 L 420 0', // h
  105: 'M 120 480 L 100 70 Q 100 0 160 20 M 140 650 L 170 690', // i
  106: 'M 150 490 L 110 -70 Q 100 -200 0 -170 M 160 650 L 190 690', // j
  107: 'M 110 700 L 50 0 M 390 500 L 110 230 L 390 0', // k
  108: 'M 140 740 Q 100 400 80 80 Q 80 0 140 20', // l
  109: 'M 80 480 L 60 0 M 80 290 Q 110 500 240 480 Q 370 470 360 290 L 350 0 M 370 300 Q 410 520 550 510 Q 680 490 660 290 L 660 0', // m
  110: 'M 80 500 L 60 0 M 80 290 Q 120 520 300 500 Q 430 480 420 280 L 420 0', // n
  111: 'M 320 470 Q 80 530 60 240 Q 50 0 230 0 Q 410 0 430 260 Q 440 480 240 550', // o
  112: 'M 90 500 L 30 -210 M 70 290 Q 110 510 280 500 Q 450 490 430 240 Q 410 0 230 0 Q 130 0 80 60', // p
  113: 'M 410 390 Q 390 510 260 500 Q 80 490 60 250 Q 50 10 210 10 Q 340 10 410 240 M 430 510 L 370 -210', // q
  114: 'M 90 470 L 60 0 M 80 280 Q 120 510 320 450', // r
  115: 'M 370 420 Q 350 530 230 520 Q 80 510 90 380 Q 90 290 220 260 Q 360 220 350 120 Q 340 0 190 0 Q 80 0 40 120', // s
  116: 'M 160 650 L 110 100 Q 100 0 240 30 M 30 440 L 320 490', // t
  117: 'M 80 490 L 70 170 Q 60 0 220 0 Q 360 0 410 230 M 430 510 L 400 0', // u
  118: 'M 80 500 L 200 0 L 400 510', // v
  119: 'M 70 510 L 180 0 L 330 390 L 440 0 L 620 520', // w
  120: 'M 90 490 L 360 0 M 390 510 L 40 0', // x
  121: 'M 80 500 L 140 170 Q 160 70 230 100 M 400 500 L 90 -210', // y
  122: 'M 80 490 L 360 500 L 40 10 L 330 0', // z
  123: 'M 250 770 Q 160 770 160 640 L 160 380 Q 160 270 60 270 Q 160 270 160 160 L 160 -100 Q 160 -230 250 -230', // {
  124: 'M 90 780 L 90 -230', // |
  125: 'M 60 770 Q 160 770 160 640 L 160 380 Q 160 270 250 270 Q 160 270 160 160 L 160 -100 Q 160 -230 60 -230', // }
  126: 'M 70 250 Q 160 400 250 300 Q 330 200 420 350', // ~
  161: 'M 140 490 L 160 490 M 150 300 L 140 -190', // the exclamation mark turned over
  162: 'M 400 380 Q 380 510 250 500 Q 80 480 60 240 Q 50 0 230 0 Q 340 0 400 140 M 270 640 L 200 -130', // cent
  163: 'M 460 590 Q 430 720 310 710 Q 170 690 180 530 L 200 240 Q 200 60 70 10 L 470 10 M 70 330 L 370 350', // pound
  165: 'M 110 710 L 310 370 M 520 720 L 310 370 L 290 0 M 120 300 L 480 320 M 120 160 L 470 180', // yen
  166: 'M 90 760 L 90 360 M 90 190 L 90 -210', // the broken bar
  167: 'M 350 620 Q 330 720 210 710 Q 80 690 90 590 Q 100 510 230 460 Q 370 400 370 300 Q 360 210 250 210 M 190 480 Q 70 440 70 340 Q 80 260 200 210 Q 340 160 340 50 Q 330 -60 200 -60 Q 90 -60 60 40', // section
  168: 'M 70 690 L 90 710 M 250 690 L 270 710', // the two dots alone
  169: 'M 500 690 Q 80 730 80 350 Q 80 0 420 0 Q 760 0 760 350 Q 760 700 390 720 M 550 460 Q 520 540 420 530 Q 280 510 270 350 Q 270 170 420 170 Q 520 170 560 260', // copyright
  170: 'M 230 640 Q 210 710 140 700 Q 50 690 50 560 Q 50 430 120 430 Q 200 430 220 570 M 250 710 L 230 490 Q 230 430 270 450', // the small raised a
  171: 'M 230 440 L 80 250 L 230 60 M 420 440 L 270 250 L 420 60', // <<
  172: 'M 70 360 L 400 360 L 390 180', // not
  174: 'M 260 700 Q 50 710 50 520 Q 50 340 220 340 Q 390 340 390 520 Q 390 700 210 710 M 170 620 L 160 430 M 160 610 Q 290 640 280 560 Q 270 520 170 510 M 210 510 L 290 430', // registered
  175: 'M 70 700 L 290 710', // the bar above
  176: 'M 180 720 Q 70 720 70 610 Q 70 500 180 500 Q 290 500 290 610 Q 290 720 180 720', // degree
  177: 'M 70 370 L 400 370 M 240 530 L 240 210 M 70 50 L 400 50', // plus or minus
  178: 'M 60 620 Q 80 720 160 710 Q 250 700 240 610 Q 230 540 50 380 L 250 390', // the raised 2
  179: 'M 70 660 Q 120 730 180 710 Q 270 680 130 560 Q 250 550 240 470 Q 220 380 140 380 Q 70 380 50 440', // the raised 3
  180: 'M 70 620 L 150 740', // the acute accent alone
  181: 'M 90 490 L 40 -200 M 70 170 Q 80 0 220 0 Q 360 0 410 230 M 430 510 L 400 0', // micro
  182: 'M 290 700 Q 80 720 80 530 Q 80 340 290 350 M 300 700 L 290 -60 M 290 700 L 480 710 M 430 700 L 420 -60', // paragraph
  183: 'M 100 290 L 120 290', // the dot in the middle
  184: 'M 80 0 L 50 -70 Q 130 -60 110 -130 Q 90 -180 20 -160', // the cedilla alone
  185: 'M 40 620 L 120 710 L 90 380', // the raised 1
  186: 'M 190 690 Q 60 710 50 560 Q 50 430 150 430 Q 260 430 270 570 Q 270 690 140 710', // the small raised o
  187: 'M 80 440 L 230 250 L 80 60 M 270 440 L 420 250 L 270 60', // >>
  188: 'M 60 620 L 150 700 L 120 370 M 570 720 L 180 -10 M 590 340 L 450 120 L 680 130 M 620 210 L 590 -10', // 1/4
  189: 'M 60 620 L 150 700 L 120 370 M 560 720 L 170 -10 M 460 250 Q 480 340 560 330 Q 650 320 640 240 Q 620 170 440 0 L 660 10', // 1/2
  190: 'M 60 650 Q 120 730 180 700 Q 260 670 130 560 Q 250 550 240 460 Q 210 370 130 370 Q 70 370 50 430 M 660 720 L 270 -10 M 680 340 L 540 120 L 770 130 M 710 210 L 680 -10', // 3/4
  191: 'M 370 -40 Q 370 -200 220 -200 Q 70 -200 70 -40 Q 70 100 220 160 L 220 290 M 210 480 L 230 480', // the question mark turned over
  198: 'M 40 0 L 410 710 L 760 710 M 420 710 L 410 0 L 750 10 M 180 240 L 410 240 M 410 380 L 690 390', // AE
  208: 'M 130 710 L 80 0 M 90 690 L 270 700 Q 540 700 510 350 Q 480 0 210 0 L 50 10 M 20 360 L 290 370', // Eth
  215: 'M 80 450 L 330 160 M 340 450 L 70 150', // times
  216: 'M 380 690 Q 110 730 80 350 Q 60 0 270 0 Q 490 0 520 350 Q 540 690 290 740 M 500 740 L 90 -40', // O with a stroke
  222: 'M 110 710 L 50 0 M 100 560 L 270 560 Q 470 550 460 370 Q 440 190 250 180 L 80 180', // Thorn
  223: 'M 60 0 L 110 540 Q 130 730 270 720 Q 420 710 390 570 Q 370 460 270 410 Q 450 380 440 210 Q 420 0 220 10', // sharp s
  230: 'M 370 370 Q 330 500 210 480 Q 60 460 50 230 Q 40 0 170 0 Q 310 0 370 240 M 390 500 L 360 140 Q 380 0 510 0 Q 630 0 690 130 M 370 230 L 680 320 Q 700 530 560 510 Q 400 490 370 250', // ae
  240: 'M 420 330 Q 370 480 240 470 Q 70 450 60 230 Q 50 0 230 0 Q 430 0 420 330 Q 400 610 200 750 M 160 590 L 360 700', // eth
  247: 'M 70 300 L 400 300 M 230 480 L 250 480 M 230 120 L 250 120', // divided by
  248: 'M 320 470 Q 80 530 60 240 Q 50 0 230 0 Q 410 0 430 260 Q 440 480 240 550 M 410 560 L 70 -60', // o with a stroke
  254: 'M 110 730 L 30 -210 M 70 290 Q 110 510 280 500 Q 450 490 430 240 Q 410 0 230 0 Q 130 0 80 60', // thorn
  305: 'M 120 480 L 100 70 Q 100 0 160 20', // i without its dot
  338: 'M 400 690 Q 90 730 70 350 Q 50 0 290 0 Q 370 0 410 20 M 740 710 L 430 700 L 400 0 L 720 10 M 410 370 L 670 380', // OE
  339: 'M 310 480 Q 80 520 60 240 Q 50 0 210 0 Q 380 0 390 250 Q 390 480 240 530 M 390 220 L 700 310 Q 720 530 580 510 Q 420 500 390 250 Q 380 0 530 0 Q 650 0 710 130', // oe
  699: 'M 50 730 L 100 590', // the turned comma of a letter
  700: 'M 110 730 L 60 590', // the apostrophe of a letter
  710: 'M 40 640 L 140 740 L 230 640', // the circumflex alone
  730: 'M 140 760 Q 70 760 70 690 Q 70 620 140 620 Q 210 620 210 690 Q 210 760 140 760', // the ring alone
  732: 'M 50 670 Q 110 760 170 710 Q 230 660 290 740', // the tilde alone
  8211: 'M 50 270 L 360 280', // the short dash
  8212: 'M 50 270 L 580 280', // the long dash
  8216: 'M 50 730 L 100 590', // a quotation mark opens
  8217: 'M 110 730 L 60 590', // a quotation mark closes, the apostrophe of a text
  8220: 'M 60 730 L 110 590 M 180 730 L 230 590', // quotation marks open
  8221: 'M 110 730 L 60 590 M 230 730 L 180 590', // quotation marks close
  8222: 'M 110 40 L 60 -110 M 230 40 L 180 -110', // quotation marks open on the line
  8226: 'M 120 320 L 180 320 M 180 250 L 120 250', // bullet
  8230: 'M 110 20 L 130 20 M 350 20 L 370 20 M 590 20 L 610 20', // ellipsis
  8249: 'M 230 440 L 90 250 L 230 60', // <
  8250: 'M 90 440 L 240 250 L 90 60', // >
  8260: 'M -40 -20 L 260 710', // the stroke of a fraction
  8364: 'M 490 570 Q 460 720 330 710 Q 140 690 130 350 Q 120 0 320 0 Q 430 0 480 120 M 40 430 L 390 450 M 40 270 L 370 290', // euro
  8482: 'M 40 690 L 240 710 M 150 700 L 130 400 M 290 400 L 320 700 L 410 500 L 510 710 L 530 400', // trade mark
  8722: 'M 70 300 L 400 300', // minus
  8725: 'M 110 -20 L 390 710', // the stroke of a division
}

/**
 * The marks that a Latin letter wears, by the number of the mark as a sign that joins the letter before it. A
 * mark is drawn once, about the middle of its letter (x is nought there), and stands clear of a small letter.
 */
export const PEN_MARKS: Readonly<Record<number, string>> = {
  768: 'M -60 770 L 40 660', // grave
  769: 'M -30 660 L 70 770', // acute
  770: 'M -100 660 L 10 770 L 90 660', // circumflex
  771: 'M -120 680 Q -60 770 0 720 Q 60 670 120 750', // tilde
  776: 'M -110 690 L -90 710 M 90 690 L 110 710', // two dots, apart enough for the pen of a bold name
  778: 'M 0 780 Q -60 780 -60 720 Q -60 660 0 660 Q 60 660 60 720 Q 60 780 0 780', // ring
  807: 'M 10 0 L -20 -70 Q 70 -60 50 -130 Q 30 -180 -50 -160', // cedilla, under its letter
}

/** The number of the cedilla: the one mark under its letter, which moves nothing. */
const CEDILLA = 807

/** The letters that wear a mark, by their number, each with the x of its middle, where the mark stands. */
const MIDDLES: ReadonlyMap<number, number> = new Map([
  [65, 310], // A
  [67, 270], // C
  [69, 290], // E
  [73, 140], // I
  [78, 320], // N
  [79, 290], // O
  [85, 310], // U
  [89, 300], // Y
  [97, 250], // a
  [99, 230], // c
  [101, 260], // e
  [105, 120], // i
  [110, 260], // n
  [111, 260], // o
  [117, 260], // u
  [121, 260], // y
])

/** The i, which loses its dot under a mark, and the i without one. */
const [DOTTED_I, DOTLESS_I] = [105, 305]

/** A capital under a mark: how high it stands as a share of its height without one, and how much higher its mark stands than over a small letter. */
const UNDER_A_MARK = { capital: 0.88, up: 110 } as const

/** The letters of the Latin alphabets with a mark, from the capital A with a grave accent to the y with two dots: the numbers that are a letter of the table and a mark of the table in one. */
const MARKED = { first: 192, last: 255 } as const

/** A straight line to a point (x, y), or a curve by one bending point to a point (the bend's x and y, then x, y). */
export type PenStep = readonly [number, number] | readonly [number, number, number, number]

/** One stroke of a sign: where the pen is set down and the steps it then draws. */
export interface PenStroke {
  from: readonly [number, number]
  steps: readonly PenStep[]
}

/** How many numbers follow each letter of the text of a sign. */
const NUMBERS_AFTER: ReadonlyMap<string, number> = new Map([
  ['M', 2],
  ['L', 2],
  ['Q', 4],
])

/** A whole number on the grid, written the one way a number is written; null for anything else. */
function onGrid(word: string): number | null {
  if (!/^(?:0|-?[1-9][0-9]*)$/.test(word)) return null
  const value = Number(word)
  return value % PEN_LETTERS.grid === 0 ? value : null
}

/**
 * The strokes of the text of a sign as numbers; null for a text that is not one to four strokes of M, L and Q
 * with whole numbers on the grid, each stroke with a step at the least.
 */
export function penStrokesRead(text: string): PenStroke[] | null {
  const words = text.split(' ')
  const strokes: { from: readonly [number, number]; steps: PenStep[] }[] = []
  for (let at = 0; at < words.length; ) {
    const letter = words[at]
    const count = NUMBERS_AFTER.get(letter)
    if (count === undefined) return null
    const numbers: number[] = []
    for (const word of words.slice(at + 1, at + 1 + count)) {
      const value = onGrid(word)
      if (value === null) return null
      numbers.push(value)
    }
    if (numbers.length < count) return null
    at += 1 + count
    if (letter === 'M') strokes.push({ from: [numbers[0], numbers[1]], steps: [] })
    else if (strokes.length === 0) return null
    else if (letter === 'L') strokes[strokes.length - 1].steps.push([numbers[0], numbers[1]])
    else strokes[strokes.length - 1].steps.push([numbers[0], numbers[1], numbers[2], numbers[3]])
  }
  const whole = strokes.length >= 1 && strokes.length <= PEN_LETTERS.strokes && strokes.every((stroke) => stroke.steps.length > 0)
  return whole ? strokes : null
}

/** The strokes of every sign as numbers, by the number of the sign: read from the table at the first asking. */
let read: ReadonlyMap<number, PenStroke[]> | undefined

function signsRead(): ReadonlyMap<number, PenStroke[]> {
  if (read) return read
  const signs = new Map<number, PenStroke[]>()
  for (const [code, text] of Object.entries(PEN_SIGNS)) {
    const strokes = penStrokesRead(text)
    if (strokes) signs.set(Number(code), strokes)
  }
  for (let code = MARKED.first; code <= MARKED.last; code++) {
    const strokes = signs.has(code) ? null : markedStrokes(code, signs)
    if (strokes) signs.set(code, strokes)
  }
  return (read = signs)
}

/** Strokes with every point moved: across by `right`, and up by `up` after its height is taken by the share `tall`. */
function moved(strokes: readonly PenStroke[], right: number, up: number, tall: number): PenStroke[] {
  const x = (value: number): number => value + right
  const y = (value: number): number => value * tall + up
  return strokes.map(({ from, steps }) => ({
    from: [x(from[0]), y(from[1])],
    steps: steps.map((step) => (step.length === 2 ? [x(step[0]), y(step[1])] : [x(step[0]), y(step[1]), x(step[2]), y(step[3])])),
  }))
}

/** The strokes of a letter with a mark: those of the letter, then those of its mark; null for a sign that is no such pair of the tables. */
function markedStrokes(code: number, signs: ReadonlyMap<number, PenStroke[]>): PenStroke[] | null {
  const [letter, mark, more] = Array.from(String.fromCharCode(code).normalize('NFD'), (sign) => sign.charCodeAt(0))
  const middle = MIDDLES.get(letter)
  const strokes = signs.get(letter === DOTTED_I ? DOTLESS_I : letter)
  const above = penStrokesRead(PEN_MARKS[mark] ?? '')
  if (middle === undefined || !strokes || !above || more !== undefined) return null
  const raised = letter < 97 && mark !== CEDILLA
  return raised ? [...moved(strokes, 0, 0, UNDER_A_MARK.capital), ...moved(above, middle, UNDER_A_MARK.up, 1)] : [...strokes, ...moved(above, middle, 0, 1)]
}

/** The strokes of a sign by its number; null for a sign that the table lacks. */
export function penStrokes(code: number): PenStroke[] | null {
  return signsRead().get(code) ?? null
}

/** How many steps the strokes of a sign have, which is the cubics that the pen lays for it; none for a sign that the table lacks. */
export function penSteps(code: number): number {
  let steps = 0
  for (const stroke of penStrokes(code) ?? []) steps += stroke.steps.length
  return steps
}

/** From this number on a sign can be an accent that comes after its letter. */
const FIRST_ACCENT = 768

/**
 * The number of the one letter that a letter and the sign after it make: some programs write an accent as a sign
 * of its own after its letter. Nought where the two make no letter that the pen has.
 */
export function penPair(letter: number, after: number): number {
  if (!(after >= FIRST_ACCENT) || !Object.hasOwn(PEN_MARKS, after)) return 0
  const one = String.fromCharCode(letter, after).normalize('NFC')
  return one.length === 1 && signsRead().has(one.charCodeAt(0)) ? one.charCodeAt(0) : 0
}

/**
 * Words with each letter and its accent as one sign (`penPair`): the words as the pen reads them. The very words
 * where they hold no such pair, and where they are too long for the pen even with every two signs as one.
 */
export function penJoined(words: string): string {
  if (words.length > 2 * PEN_LETTERS.signs) return words
  let joined = ''
  let from = 0
  for (let at = 0; at + 1 < words.length; at++) {
    const one = penPair(words.charCodeAt(at), words.charCodeAt(at + 1))
    if (one === 0) continue
    joined += words.slice(from, at) + String.fromCharCode(one)
    from = at + 2
    at++
  }
  return from === 0 ? words : joined + words.slice(from)
}

/** The number of the space: it is its advance and no ink. */
const SPACE = 32

/**
 * How many inked signs the lines of a name hold; null for a name that the pen does not lay: one with a sign that
 * is neither a space nor a sign of the table, or with more inked signs than a name may have. It reads no sign
 * past the one that is too many.
 */
export function penInked(lines: readonly string[]): number | null {
  let inked = 0
  for (const line of lines) {
    for (let at = 0; at < line.length; at++) {
      const code = line.charCodeAt(at)
      if (code === SPACE) continue
      if (!signsRead().has(code) || ++inked > PEN_LETTERS.signs) return null
    }
  }
  return inked
}

/**
 * Where an x of the table stands in another cut: stretched by the advance of that cut over the advance of the
 * regular cut, which the table is drawn in.
 */
export function penStretch(x: number, regularAdvance: number, cutAdvance: number): number {
  return (x * cutAdvance) / regularAdvance
}

/** The width of the pen for a name of a size. */
export function penWidth(size: number, bold: boolean): number {
  return size * (bold ? PEN_LETTERS.widthBold : PEN_LETTERS.width)
}
