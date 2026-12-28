import { make, type Layer, type Doc } from '../src/model.ts'
const ink = '#111214',
  blue = '#334FFF'
const txt = (
  id: string,
  name: string,
  text: string,
  x: number,
  y: number,
  w: number,
  fontSize: number,
  weight = 500,
  tracking = 0,
  fill = ink,
): Layer =>
  make('text', {
    id,
    name,
    text,
    x,
    y,
    w,
    fontSize,
    weight,
    tracking,
    fill,
    h: Math.round(fontSize * text.split('\n').length * 1.16),
  })
const group = (
  id: string,
  name: string,
  x: number,
  y: number,
  w: number,
  h: number,
  children: Layer[],
) => make('group', { id, name, x, y, w, h, children })
const rule = (id: string, y: number) =>
  make('line', { id, name: 'Divider', x: 64, y, w: 1152, stroke: '#DEE0E4' })
function button(
  id: string,
  name: string,
  x: number,
  y: number,
  w: number,
  h: number,
  text: string,
  symbol: string,
  color: string,
) {
  return group(id, name, x, y, w, h, [
    make('rect', { id: id + '-bg', name: 'Background', radius: 40, w, h, fill: color }),
    txt(
      id + '-label',
      'Label',
      text,
      Math.round(h * 0.46),
      Math.round(h * 0.31),
      w - 50,
      Math.round(h * 0.37),
      550,
      -0.4,
      '#FFFFFF',
    ),
    txt(id + '-arrow', 'Arrow', symbol, w - h * 0.84, h * 0.24, 36, h * 0.44, 400, 0, '#FFFFFF'),
  ])
}
const header = group('header', 'Navigation', 64, 38, 1152, 52, [
  { ...txt('star', 'Symbol', '✳', 0, -1, 52, 56, 800), font: 'Arial' },
  txt('brand', 'Wordmark', 'Forma', 53, 6, 142, 40, 680, -2.2),
  txt('work', 'Work', 'Work', 433, 16, 80, 20, 500, -0.4),
  txt('about', 'About', 'About', 536, 16, 80, 20, 500, -0.4),
  txt('services', 'Services', 'Services', 649, 16, 110, 20, 500, -0.4),
  button('contact', 'Contact', 1000, 0, 152, 51, "Let's talk", '↗', ink),
])
const hero = group('hero', 'Hero content', 64, 210, 600, 442, [
  { ...txt('title', 'Headline', 'Shape the\nunseen.', 0, 0, 607, 116, 580, -8), leading: 0.98, h: 234 },
  {
    ...txt(
      'subtitle',
      'Description',
      'An independent design studio building bold\nidentities and digital experiences.',
      4,
      267,
      570,
      25,
      410,
      -0.6,
      '#53565D',
    ),
    leading: 1.45,
    h: 73,
  },
  button('cta', 'Primary button', 4, 387, 215, 59, 'Explore work', '↓', blue),
])
const footer = group('footer', 'Slider controls', 66, 785, 1148, 50, [
  txt('number', 'Current slide', '01', 0, 15, 36, 20, 600),
  make('line', { id: 'track', name: 'Track', x: 49, y: 25, w: 117, stroke: '#D7D8DC', strokeWidth: 3 }),
  make('line', { id: 'progress', name: 'Progress', x: 49, y: 25, w: 39, stroke: ink, strokeWidth: 3 }),
  txt('total', 'Total slides', '03', 185, 15, 40, 20, 500, 0, '#696E77'),
  ...[0, 1].map((i) =>
    group('btn' + i, i ? 'Next' : 'Previous', 1035 + i * 65, 0, 49, 49, [
      make('ellipse', {
        id: 'ring' + i,
        name: 'Outline',
        w: 49,
        h: 49,
        stroke: '#D5D6DC',
        fill: 'none',
        strokeWidth: 1.7,
      }),
      { ...txt('arrow' + i, 'Arrow', i ? '→' : '←', 0, 9, 49, 28, 400), align: 'center' },
    ]),
  ),
])
export function studio(): Doc {
  return {
    version: 1,
    name: 'Forma Studio',
    pages: [
      {
        id: 'home',
        name: '랜딩 페이지',
        children: [
          make('frame', {
            id: 'desktop',
            name: 'Desktop — 1',
            w: 1280,
            h: 874,
            children: [
              header,
              rule('rule-top', 125),
              hero,
              make('image', {
                id: 'artwork',
                name: 'Knot 3D',
                x: 620,
                y: 139,
                w: 604,
                h: 604,
                src: 'knot.png',
              }),
              rule('rule-bottom', 749),
              footer,
            ],
          }),
        ],
      },
    ],
  }
}
