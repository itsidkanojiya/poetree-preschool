import type { PictureCertificateDesign } from '@poetree/shared';
import { HEADINGS } from './certificateHeadings.js';

/**
 * The picture certificates — rainbow, jungle, space, ocean, party — as shapes.
 *
 * Every coordinate is in the designer's artwork, 1280 by 905, which is A4 on
 * its side; the page is scaled to it once and nothing here thinks in points.
 * Unlike the older designs these keep their own colours, not the school's.
 */

export const SCENE_WIDTH = 1280;

export interface Shape {
  d: string;
  fill?: string;
  stroke?: string;
  /** Stroke width; ends and corners are always round. */
  w?: number;
  /** Turned this many degrees about a point. */
  turn?: [degrees: number, x: number, y: number];
}

export interface Scene {
  shapes: Shape[];
  heading: { d: string; colour: string };
  /** The words' ink, and the box each result is ticked in. */
  ink: string;
  boxes: [string, string, string, string, string];
  /** Where the logo and the school's name go: side by side, or stacked. */
  school: { y: number; stacked?: boolean; width: number };
  /** The room for the words under the heading. */
  words: { left: number; right: number; top: number; bottom: number; align: 'left' | 'center' };
}

// ---------------------------------------------------------------------------
// Pieces
// ---------------------------------------------------------------------------

const oval = (cx: number, cy: number, rx: number, ry: number): string =>
  `M${cx - rx} ${cy}A${rx} ${ry} 0 1 0 ${cx + rx} ${cy}A${rx} ${ry} 0 1 0 ${cx - rx} ${cy}Z`;
const dot = (cx: number, cy: number, r: number, fill: string): Shape => ({
  d: oval(cx, cy, r, r),
  fill,
});
const ellipse = (cx: number, cy: number, rx: number, ry: number, fill: string, deg = 0): Shape => ({
  d: oval(cx, cy, rx, ry),
  fill,
  turn: deg ? [deg, cx, cy] : undefined,
});
const line = (d: string, stroke: string, w: number): Shape => ({ d, stroke, w });
const box = (x: number, y: number, w: number, h: number, r: number, fill: string): Shape => ({
  d: `M${x + r} ${y}H${x + w - r}Q${x + w} ${y} ${x + w} ${y + r}V${y + h - r}Q${x + w} ${y + h} ${x + w - r} ${y + h}H${x + r}Q${x} ${y + h} ${x} ${y + h - r}V${y + r}Q${x} ${y} ${x + r} ${y}Z`,
  fill,
});
const page = (fill: string): Shape => ({ d: 'M0 0H1280V905H0Z', fill });

/** A star with soft points: its outline is stroked in its own colour. */
function star(cx: number, cy: number, r: number, fill: string, deg = 0): Shape {
  const points = Array.from({ length: 10 }, (_, i) => {
    const radius = (i % 2 === 0 ? r : r * 0.5) * 0.86;
    const angle = -Math.PI / 2 + (i * Math.PI) / 5;
    return `${(cx + radius * Math.cos(angle)).toFixed(1)} ${(cy + radius * Math.sin(angle)).toFixed(1)}`;
  });
  return { d: `M${points.join('L')}Z`, fill, stroke: fill, w: r * 0.24, turn: [deg, cx, cy] };
}

/** Two eyes with a glint, and a smile. */
function face(cx: number, cy: number, gap: number, r: number, ink: string, glint = true): Shape[] {
  const smile = gap * 0.6;
  return [
    dot(cx - gap, cy, r, ink),
    dot(cx + gap, cy, r, ink),
    ...(glint
      ? [
          dot(cx - gap + r * 0.35, cy - r * 0.35, r * 0.35, '#FFFFFF'),
          dot(cx + gap + r * 0.35, cy - r * 0.35, r * 0.35, '#FFFFFF'),
        ]
      : []),
    line(
      `M${cx - smile} ${cy + r * 3}Q${cx} ${cy + r * 3 + smile * 1.1} ${cx + smile} ${cy + r * 3}`,
      ink,
      r * 0.65,
    ),
  ];
}

// ---------------------------------------------------------------------------
// Rainbow
// ---------------------------------------------------------------------------

function flower(cx: number, cy: number, petal: string, heart: string): Shape[] {
  return [
    line(`M${cx} ${cy + 28}V${cy + 58}`, '#2E8038', 7),
    ...Array.from({ length: 5 }, (_, i) => {
      const angle = -Math.PI / 2 + (i * 2 * Math.PI) / 5;
      return dot(cx + 21 * Math.cos(angle), cy + 21 * Math.sin(angle), 14, petal);
    }),
    dot(cx, cy, 12.5, heart),
  ];
}

const rainbow: Shape[] = [
  page('#C0E6FA'),
  // The bands, each a circle over the last; the white one is the paper.
  ...(
    [
      [843, '#F0524F'],
      [813.5, '#FF9736'],
      [784, '#FFD84F'],
      [754, '#59BF6B'],
      [724.5, '#4A9AE8'],
      [695, '#FFFFFF'],
    ] as const
  ).map(([r, fill]) => dot(640, 866, r, fill)),
  ...Array.from({ length: 8 }, (_, i): Shape => {
    const angle = (i * Math.PI) / 4;
    const at = (r: number) =>
      `${(105 + r * Math.cos(angle)).toFixed(1)} ${(105 + r * Math.sin(angle)).toFixed(1)}`;
    return line(`M${at(73)}L${at(86)}`, '#FFC52E', 11.5);
  }),
  dot(105, 105, 59, '#FFD84F'),
  ...face(105, 98, 19.5, 5.8, '#6B4410', false),
  {
    d: 'M1096 171A38 38 0 0 1 1100 95A51 51 0 0 1 1197 80A47 47 0 1 1 1232 171Z',
    fill: '#FFFFFF',
    stroke: '#9FD5F0',
    w: 4.5,
  },
  ...face(1161, 121, 17, 5.2, '#1F3B6E', false),
  { d: 'M0 847Q190 797 390 847Q590 893 800 840Q1040 785 1280 832V905H0Z', fill: '#7CCD62' },
  { d: 'M0 880Q240 845 520 867Q800 905 1000 892Q1160 886 1280 866V905H0Z', fill: '#4FAF4B' },
  ...flower(59, 788, '#FF80AB', '#FFD84F'),
  ...flower(1219, 781, '#FF9736', '#FFF0B0'),
];

// ---------------------------------------------------------------------------
// Jungle
// ---------------------------------------------------------------------------

/** A leaf with its veins, growing from a point. */
function leaf(x: number, y: number, length: number, deg: number, dark: boolean): Shape[] {
  const [fill, vein] = dark ? ['#2E8B45', '#57B455'] : ['#57B455', '#2E8B45'];
  const half = length * 0.24;
  const turn: Shape['turn'] = [deg, x, y];
  const at = (f: number) => x + length * f;
  return [
    {
      d: `M${x} ${y}C${at(0.25)} ${y - half * 1.5} ${at(0.7)} ${y - half * 1.2} ${at(1)} ${y}C${at(0.7)} ${y + half * 1.2} ${at(0.25)} ${y + half * 1.5} ${x} ${y}Z`,
      fill,
      turn,
    },
    { d: `M${at(0.05)} ${y}H${at(0.82)}`, stroke: vein, w: 7, turn },
    ...[0.25, 0.42, 0.59].flatMap((f): Shape[] => [
      { d: `M${at(f)} ${y}L${at(f + 0.12)} ${y - half * 0.62}`, stroke: vein, w: 6, turn },
      { d: `M${at(f)} ${y}L${at(f + 0.12)} ${y + half * 0.62}`, stroke: vein, w: 6, turn },
    ]),
  ];
}

const jungle: Shape[] = [
  page('#D9F0B4'),
  ...leaf(-10, -20, 292, 8, true),
  ...leaf(-10, -20, 300, 58, true),
  ...leaf(-15, -25, 268, 33, false),
  ...leaf(-10, -20, 264, 80, false),
  ...leaf(1290, -20, 300, 146, true),
  ...leaf(1290, -20, 300, 101, true),
  ...leaf(1295, -25, 256, 168, false),
  ...leaf(1290, -20, 266, 124, false),
  ...leaf(-10, 925, 300, -83, true),
  ...leaf(-10, 925, 300, -48, true),
  ...leaf(-15, 930, 262, -10, false),
  ...leaf(-15, 930, 270, -62, false),
  ...leaf(1290, 925, 292, 188, true),
  ...leaf(1290, 925, 300, 236, true),
  ...leaf(1295, 930, 262, 263, false),
  ...leaf(1295, 930, 262, 214, false),
  // Elephant
  ellipse(303, 150, 70, 68, '#8FA8C5'),
  ellipse(463, 150, 70, 68, '#8FA8C5'),
  ellipse(303, 150, 45, 43, '#F7B7C8'),
  ellipse(463, 150, 45, 43, '#F7B7C8'),
  { d: 'M308 148A75 75 0 0 1 458 148V210H308Z', fill: '#AABFD9' },
  { d: 'M367 146A16 16 0 0 1 399 146V210H367Z', fill: '#8FA8C5' },
  dot(335, 155, 9, '#F7B7C8'),
  dot(431, 155, 9, '#F7B7C8'),
  ...face(383, 128, 31, 7, '#2E2019').slice(0, 4),
  // Lion
  ...Array.from({ length: 14 }, (_, i) => {
    const angle = (i * Math.PI) / 7 + Math.PI / 2;
    return dot(639.5 + 79 * Math.cos(angle), 140 + 79 * Math.sin(angle), 29, '#E87A1F');
  }),
  dot(639.5, 140, 82, '#E87A1F'),
  dot(639.5, 141, 61, '#FFC95A'),
  dot(598, 151, 9.5, '#FF9C70'),
  dot(681, 151, 9.5, '#FF9C70'),
  ...face(639.5, 128, 24, 7, '#2E2019').slice(0, 4),
  { d: 'M629 144H650L639.5 155Z', fill: '#7A4210' },
  line('M626 163Q639.5 175 653 163', '#2E2019', 4.5),
  // Monkey
  dot(787, 139, 25.5, '#8A5A3A'),
  dot(927, 139, 25.5, '#8A5A3A'),
  dot(787, 139, 14.5, '#F2CDA0'),
  dot(927, 139, 14.5, '#F2CDA0'),
  dot(857, 143, 67.5, '#8A5A3A'),
  {
    d: 'M857 111C835 88 806 102 807 135C807 172 830 192 857 192C884 192 907 172 907 135C908 102 879 88 857 111Z',
    fill: '#F2CDA0',
  },
  ...face(857, 132, 21.5, 7, '#2E2019').slice(0, 4),
  line('M839 157Q857 174 875 157', '#2E2019', 4.5),
  // The board they are holding
  box(98, 198, 1084, 671, 56, '#2E8B45'),
  box(107, 207, 1066, 653, 46, '#FFFFFF'),
  ...(
    [
      [303, '#8FA8C5'],
      [463, '#8FA8C5'],
      [581, '#FFC95A'],
      [697.5, '#FFC95A'],
      [811, '#8A5A3A'],
      [902.5, '#8A5A3A'],
    ] as const
  ).map(([x, fill]) => ellipse(x, 205, 24, 17, fill)),
];

// ---------------------------------------------------------------------------
// Space
// ---------------------------------------------------------------------------

const TILT: Shape['turn'] = [10, 166, 486];
const tilted = (shape: Shape): Shape => ({ ...shape, turn: TILT });

const space: Shape[] = [
  page('#F4F1FF'),
  { d: 'M0 0H325C290 160 288 300 316 450C346 610 342 760 308 905H0Z', fill: '#4A3FA8' },
  dot(120, 165, 50, '#FF8D5C'),
  line('M75 151H157', '#FFAC87', 10),
  line('M72 173.500H168', '#FFAC87', 10),
  { d: oval(120, 165, 87, 22), stroke: '#FFD43E', w: 8, turn: [-18, 120, 165] },
  dot(68, 879, 126, '#8FD8C5'),
  dot(46, 816, 16, '#6BBFAA'),
  dot(110, 841, 23, '#6BBFAA'),
  // Rocket, drawn upright and leaned over
  tilted({ d: 'M108 570L70 632L112 622Z', fill: '#F0524F' }),
  tilted({ d: 'M224 570L262 632L220 622Z', fill: '#F0524F' }),
  tilted({ d: 'M133 620C130 660 148 690 166 700C184 690 202 660 199 620Z', fill: '#FF9736' }),
  tilted({ d: 'M147 620C146 650 156 668 166 677C176 668 186 650 185 620Z', fill: '#FFE07A' }),
  tilted({ d: 'M108 420C90 500 98 580 116 636H216C234 580 242 500 224 420Z', fill: '#FFFFFF' }),
  tilted({ d: 'M108 424C118 380 140 342 166 320C192 342 214 380 224 424Z', fill: '#F0524F' }),
  tilted({ d: 'M113 572H219V590H113Z', fill: '#FFC21C' }),
  dot(166, 486, 41, '#2FA8D8'),
  dot(166, 486, 32, '#D3F3FF'),
  ...face(166, 480, 11.5, 5.4, '#2E2019').map((shape) => ({
    ...shape,
    turn: [10, 166, 486] as Shape['turn'],
  })),
  star(60, 69, 18, '#FFD84F', 8),
  star(256, 103, 24, '#FFD84F', -10),
  star(50, 342, 15, '#FF9EC4'),
  star(272, 377, 17, '#FFFFFF', 12),
  star(68, 639, 22, '#FFD84F', -6),
  star(257, 708, 15, '#FF9EC4', 8),
  star(1151, 46, 15, '#FF80AB'),
  star(1210, 80, 29, '#FFC21C', 12),
  star(1225, 844, 19.5, '#FFC21C', -8),
];

// ---------------------------------------------------------------------------
// Ocean
// ---------------------------------------------------------------------------

const bubble = (cx: number, cy: number, r: number): Shape[] => [
  { d: oval(cx, cy, r, r), fill: '#FFFFFF', stroke: '#7FCFDB', w: 4 },
  line(
    `M${cx - r * 0.5} ${cy - r * 0.15}Q${cx - r * 0.45} ${cy - r * 0.55} ${cx - r * 0.08} ${cy - r * 0.6}`,
    '#7FCFDB',
    4,
  ),
];

/** A fish looking right, or left when `way` is -1. */
function fish(x: number, y: number, size: number, way: 1 | -1, a: string, b: string): Shape[] {
  const at = (dx: number, dy: number) => `${(x + dx * size * way).toFixed(1)} ${y + dy * size}`;
  const across = (dx: number): Shape =>
    line(`M${at(dx, -0.62)}Q${at(dx + 0.22, 0)} ${at(dx, 0.62)}`, b, size * 0.16);
  return [
    { d: `M${at(-0.85, 0)}L${at(-1.6, -0.6)}V${y + size * 0.6}Z`, fill: b },
    ellipse(x, y, size, size * 0.69, a),
    across(-0.36),
    across(-0.02),
    dot(x + size * 0.5 * way, y - size * 0.18, size * 0.13, '#1D2B4A'),
    dot(x + size * 0.53 * way, y - size * 0.23, size * 0.045, '#FFFFFF'),
    line(`M${at(0.42, 0.2)}Q${at(0.6, 0.38)} ${at(0.8, 0.16)}`, '#1D2B4A', size * 0.07),
  ];
}

const coral = (x: number): Shape[] => [
  line(`M${x} 884V787`, '#FF7C6B', 17),
  line(`M${x} 850Q${x - 34} 846 ${x - 34} 804`, '#FF7C6B', 17),
  line(`M${x} 830Q${x + 34} 824 ${x + 34} 782`, '#FF7C6B', 17),
];
const weed = (x: number): Shape[] => [
  line(`M${x} 773Q${x + 26} 800 ${x} 825Q${x - 18} 850 ${x} 878`, '#1F7F5C', 10),
  line(`M${x + 28} 802Q${x + 6} 824 ${x + 26} 842Q${x + 44} 862 ${x + 28} 878`, '#1F7F5C', 10),
];

/** Water to the foot of the page, in eight waves. */
const sea = (y: number, swell: number, fill: string): Shape => ({
  d: `M0 ${y}${Array.from({ length: 8 }, (_, i) => `Q${i * 160 + 80} ${y + (i % 2 ? swell : -swell)} ${(i + 1) * 160} ${y}`).join('')}V905H0Z`,
  fill,
});

const ocean: Shape[] = [
  page('#E5F9FC'),
  ...bubble(80, 103, 39),
  ...bubble(148, 194, 21),
  ...bubble(71, 285, 25.5),
  ...bubble(114, 457, 16.5),
  ...bubble(85.5, 571, 27.5),
  ...bubble(1128, 69, 18.5),
  ...bubble(1196.5, 126, 32.5),
  ...bubble(1210, 262, 21),
  ...bubble(1179.5, 422, 27.5),
  ...bubble(1212.5, 571, 16.5),
  sea(685, 40, '#5CC3D7'),
  sea(736, 33, '#2E9EBF'),
  { d: 'M0 872Q320 836 640 866Q960 899 1280 860V905H0Z', fill: '#FFDD94' },
  ...weed(376),
  ...weed(866),
  ...weed(1094),
  ...coral(80),
  ...coral(1185),
  ...fish(234, 793, 54, -1, '#FFB43E', '#E87A1F'),
  ...fish(501, 815, 32, 1, '#FFE07A', '#E8A913'),
  ...fish(787, 812, 32, -1, '#B4F0A0', '#4FAF4B'),
  ...fish(991, 787, 54, 1, '#FF80AB', '#D94A7E'),
  // Octopus
  ...(
    [
      [592, 538],
      [607, 587],
      [631, 629],
      [648, 667],
      [672, 703],
      [687, 742],
    ] as const
  ).map(([from, to]) => line(`M${from} 805L${to} 867`, '#8E5CC0', 23)),
  dot(639.5, 757, 75, '#A571D8'),
  dot(594, 778, 9.5, '#F09CD0'),
  dot(685, 778, 9.5, '#F09CD0'),
  ...face(639.5, 755, 27, 9, '#2E2019').slice(0, 4),
  line('M625 776Q639.5 790 654 776', '#2E2019', 5),
];

// ---------------------------------------------------------------------------
// Party
// ---------------------------------------------------------------------------

const RED: [string, string] = ['#F0524F', '#C9332F'];
const ORANGE: [string, string] = ['#FF9736', '#DB7414'];
const YELLOW: [string, string] = ['#FFD035', '#DBA800'];
const GREEN: [string, string] = ['#59BF6B', '#37994A'];
const TEAL: [string, string] = ['#37AFC9', '#1C87A0'];
const BLUE: [string, string] = ['#4A7FE0', '#2C5CB8'];
const PURPLE: [string, string] = ['#9B61D0', '#7440A6'];
const PINK: [string, string] = ['#FF80AB', '#DB5480'];

const STRING = '#3A3150';

/** How far the bunting's string has sagged at `x`. */
const sag = (x: number) => 18 + 58 * (1 - ((x - 640) / 640) ** 2);

function balloon(cx: number, cy: number, [fill, dark]: [string, string], tail: string): Shape[] {
  return [
    line(tail, STRING, 2.8),
    { d: `M${cx} ${cy + 55}L${cx - 10} ${cy + 70}H${cx + 10}Z`, fill: dark },
    ellipse(cx, cy, 48, 59.5, fill),
    line(`M${cx - 27} ${cy - 14}Q${cx - 24} ${cy - 36} ${cx - 7} ${cy - 43}`, '#FFFFFF', 7),
  ];
}

function crayon(x: number, top: number, [fill, dark]: [string, string]): Shape[] {
  return [
    {
      d: `M${x + 7} ${top + 48}L${x + 18} ${top + 10}Q${x + 35.5} ${top - 10} ${x + 53} ${top + 10}L${x + 64} ${top + 48}Z`,
      fill: dark,
    },
    box(x, top + 47, 71, 260, 7, fill),
    { d: `M${x} ${top + 62}h71v6h-71ZM${x} ${top + 76}h71v6h-71Z`, fill: dark },
  ];
}

const party: Shape[] = [
  page('#FFFEF8'),
  ...[
    RED,
    GREEN,
    PURPLE,
    ORANGE,
    TEAL,
    PINK,
    YELLOW,
    BLUE,
    RED,
    GREEN,
    PURPLE,
    ORANGE,
    TEAL,
    PINK,
  ].map(([fill], i): Shape => {
    const x = 21 + i * 90;
    return {
      d: `M${x} ${sag(x)}L${x + 68} ${sag(x + 68)}L${x + 34} ${sag(x + 34) + 68}Z`,
      fill,
    };
  }),
  line('M-5 17Q640 134 1285 17', STRING, 4.5),
  ...balloon(93.5, 268, RED, 'M94 338C112 440 86 470 86 530Q87 560 94 574'),
  ...balloon(134.5, 377, YELLOW, 'M135 446C154 540 126 590 127 640Q128 668 135 682'),
  ...balloon(1186, 268, BLUE, 'M1186 338C1168 440 1194 470 1194 530Q1193 560 1186 574'),
  ...balloon(1145, 377, GREEN, 'M1145 446C1126 540 1154 590 1153 640Q1152 668 1145 682'),
  { d: 'M298 262H400V356H298L327 309Z', fill: '#C9332F' },
  { d: 'M981 262H879V356H981L952 309Z', fill: '#C9332F' },
  { d: 'M361 337H400V356ZM918 337H879V356Z', fill: '#8E1D1B' },
  box(361, 233, 556, 105, 10, '#DE423E'),
  ...[
    RED,
    ORANGE,
    YELLOW,
    GREEN,
    TEAL,
    BLUE,
    PURPLE,
    PINK,
    RED,
    ORANGE,
    YELLOW,
    GREEN,
    TEAL,
    BLUE,
    PURPLE,
    PINK,
  ].flatMap((colours, i) =>
    crayon(24 + i * 77.5, [749, 778, 735, 765, 749, 778, 735, 765][i % 8]!, colours),
  ),
];

// ---------------------------------------------------------------------------

export const SCENES: Record<PictureCertificateDesign, Scene> = {
  RAINBOW: {
    shapes: rainbow,
    heading: { d: HEADINGS.RAINBOW, colour: '#D93B38' },
    ink: '#1F3B6E',
    boxes: ['#D93B38', '#DB7414', '#D6A400', '#2F9444', '#2F7CC4'],
    school: { y: 226, stacked: true, width: 640 },
    words: { left: 215, right: 1065, top: 376, bottom: 806, align: 'center' },
  },
  JUNGLE: {
    shapes: jungle,
    heading: { d: HEADINGS.JUNGLE, colour: '#D9601B' },
    ink: '#1F4527',
    boxes: ['#D94A2E', '#DB7414', '#C79600', '#2E8B45', '#3476B4'],
    school: { y: 277, width: 800 },
    words: { left: 190, right: 1090, top: 418, bottom: 836, align: 'center' },
  },
  SPACE: {
    shapes: space,
    heading: { d: HEADINGS.SPACE, colour: '#4A3FA8' },
    ink: '#2C2470',
    boxes: ['#D93B38', '#DB7414', '#C79600', '#1F8F72', '#4A3FA8'],
    school: { y: 177, width: 720 },
    words: { left: 382, right: 1212, top: 334, bottom: 815, align: 'left' },
  },
  OCEAN: {
    shapes: ocean,
    heading: { d: HEADINGS.OCEAN, colour: '#0B7999' },
    ink: '#163E5C',
    boxes: ['#D93B38', '#DB7414', '#B88A00', '#1F7F5C', '#8E5CC0'],
    school: { y: 79, width: 800 },
    words: { left: 190, right: 1090, top: 228, bottom: 655, align: 'center' },
  },
  PARTY: {
    shapes: party,
    heading: { d: HEADINGS.PARTY, colour: '#FFFFFF' },
    ink: '#3A3150',
    boxes: ['#D93B38', '#DB7414', '#C79600', '#2F9444', '#4A7FE0'],
    school: { y: 192, width: 700 },
    words: { left: 208, right: 1072, top: 354, bottom: 733, align: 'center' },
  },
};
