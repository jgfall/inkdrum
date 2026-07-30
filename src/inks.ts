import { makeLayer, type StudioState } from './types'

// Real Risograph ink colors (Riso Kagaku standard + fluoro drums)
export interface Ink {
  id: string
  name: string
  hex: string
  fluoro?: boolean
}

export const INKS: Ink[] = [
  { id: 'black', name: 'BLACK', hex: '#1A1A1A' },
  { id: 'blue', name: 'BLUE', hex: '#0078BF' },
  { id: 'mediumblue', name: 'MEDIUM BLUE', hex: '#3255A4' },
  { id: 'federal', name: 'FEDERAL BLUE', hex: '#3D5588' },
  { id: 'cornflower', name: 'CORNFLOWER', hex: '#62A8E5' },
  { id: 'skyblue', name: 'SKY BLUE', hex: '#4982CF' },
  { id: 'aqua', name: 'AQUA', hex: '#5EC8E5' },
  { id: 'teal', name: 'TEAL', hex: '#00838A' },
  { id: 'turquoise', name: 'TURQUOISE', hex: '#00AA93' },
  { id: 'mint', name: 'MINT', hex: '#82D8D5' },
  { id: 'green', name: 'GREEN', hex: '#00A95C' },
  { id: 'kelly', name: 'KELLY GREEN', hex: '#67B346' },
  { id: 'hunter', name: 'HUNTER GREEN', hex: '#407060' },
  { id: 'fluogreen', name: 'FLUO GREEN', hex: '#44D62C', fluoro: true },
  { id: 'yellow', name: 'YELLOW', hex: '#FFE800' },
  { id: 'fluoyellow', name: 'FLUO YELLOW', hex: '#FFE900', fluoro: true },
  { id: 'sunflower', name: 'SUNFLOWER', hex: '#FFB511' },
  { id: 'flatgold', name: 'FLAT GOLD', hex: '#BB8B41' },
  { id: 'metgold', name: 'METALLIC GOLD', hex: '#AC936E' },
  { id: 'orange', name: 'ORANGE', hex: '#FF6C2F' },
  { id: 'fluoorange', name: 'FLUO ORANGE', hex: '#FF7477', fluoro: true },
  { id: 'paprika', name: 'PAPRIKA', hex: '#EE7F4B' },
  { id: 'brightred', name: 'BRIGHT RED', hex: '#F15060' },
  { id: 'red', name: 'RED', hex: '#FF665E' },
  { id: 'scarlet', name: 'SCARLET', hex: '#F65058' },
  { id: 'fluored', name: 'FLUO RED', hex: '#FF4C65', fluoro: true },
  { id: 'fluopink', name: 'FLUO PINK', hex: '#FF48B0', fluoro: true },
  { id: 'bubblegum', name: 'BUBBLE GUM', hex: '#F984CA' },
  { id: 'cranberry', name: 'CRANBERRY', hex: '#D1517A' },
  { id: 'burgundy', name: 'BURGUNDY', hex: '#914E72' },
  { id: 'maroon', name: 'MAROON', hex: '#9E4C6E' },
  { id: 'brown', name: 'BROWN', hex: '#925F52' },
  { id: 'purple', name: 'PURPLE', hex: '#765BA7' },
  { id: 'violet', name: 'VIOLET', hex: '#9D7AD2' },
  { id: 'orchid', name: 'ORCHID', hex: '#AA60BF' },
  { id: 'indigo', name: 'INDIGO', hex: '#484D7A' },
  { id: 'midnight', name: 'MIDNIGHT', hex: '#435060' },
  { id: 'charcoal', name: 'CHARCOAL', hex: '#70747C' },
  { id: 'lightgray', name: 'LIGHT GRAY', hex: '#88898A' },
  { id: 'granite', name: 'GRANITE', hex: '#A5AAA8' },
]

export const inkById = (id: string): Ink => INKS.find((i) => i.id === id) ?? INKS[0]

export interface Paper {
  id: string
  name: string
  hex: string
}

export const PAPERS: Paper[] = [
  { id: 'white', name: 'BRIGHT WHITE', hex: '#FAFAF6' },
  { id: 'cream', name: 'CREAM', hex: '#F5EEDC' },
  { id: 'natural', name: 'NATURAL', hex: '#EFE5CB' },
  { id: 'newsprint', name: 'NEWSPRINT', hex: '#E3DFD1' },
  { id: 'gray', name: 'DOVE GRAY', hex: '#D6D4CC' },
  { id: 'kraft', name: 'KRAFT', hex: '#C29A64' },
  { id: 'blush', name: 'BLUSH', hex: '#F4DCD4' },
  { id: 'custom', name: 'CUSTOM', hex: '#FFFFFF' },
]

export const paperHex = (s: Pick<StudioState, 'paperId' | 'paperColor'>): string =>
  s.paperId === 'custom' ? s.paperColor : (PAPERS.find((p) => p.id === s.paperId)?.hex ?? '#F5EEDC')

export interface Preset {
  id: string
  name: string
  desc: string
  build: () => Partial<StudioState>
}

export const PRESETS: Preset[] = [
  {
    id: 'zine',
    name: 'ZINE CLASSIC',
    desc: 'Fluo pink + blue duotone',
    build: () => ({
      paperId: 'cream',
      paperTex: 0.45,
      bleed: 0.35,
      roller: 0.2,
      grain: 0.25,
      layers: [
        makeLayer('blue', { sep: 0, tex: 0, scale: 3.5, density: 1.05, contrast: 1.15, angle: 15, offX: 2, offY: -1.5, rot: 0.15 }),
        makeLayer('fluopink', { sep: 2, tex: 0, scale: 3.5, density: 1.25, contrast: 1.1, angle: 75, offX: -2.5, offY: 2, rot: -0.2 }),
      ],
    }),
  },
  {
    id: 'process',
    name: 'FULL PROCESS',
    desc: '4-drum CMYK halftone',
    build: () => ({
      paperId: 'white',
      paperTex: 0.3,
      bleed: 0.3,
      roller: 0.15,
      grain: 0.15,
      layers: [
        makeLayer('yellow', { sep: 3, tex: 3, scale: 5, angle: 0, density: 1.1, offX: 1.5, offY: 1 }),
        makeLayer('fluopink', { sep: 2, tex: 3, scale: 5, angle: 75, density: 1.0, offX: -2, offY: 1.5, rot: 0.15 }),
        makeLayer('blue', { sep: 1, tex: 3, scale: 5, angle: 15, density: 1.0, offX: 2, offY: -2, rot: -0.1 }),
        makeLayer('black', { sep: 4, tex: 3, scale: 5, angle: 45, density: 0.95, offX: -1, offY: -1 }),
      ],
    }),
  },
  {
    id: 'neon',
    name: 'NEON DUSK',
    desc: 'Fluo orange + purple + teal',
    build: () => ({
      paperId: 'white',
      paperTex: 0.35,
      bleed: 0.4,
      roller: 0.25,
      grain: 0.3,
      layers: [
        makeLayer('fluoorange', { sep: 10, tex: 1, scale: 6, density: 1.35, contrast: 1.2, angle: 30, offX: 3, offY: -2, rot: 0.25 }),
        makeLayer('purple', { sep: 0, tex: 0, scale: 4, density: 1.1, contrast: 1.25, angle: 70, offX: -2, offY: 2 }),
        makeLayer('teal', { sep: 9, tex: 1, scale: 5, density: 0.9, angle: 10, offX: 1, offY: 3, rot: -0.2 }),
      ],
    }),
  },
  {
    id: 'newsprint',
    name: 'DAILY BULLETIN',
    desc: 'Coarse black halftone on newsprint',
    build: () => ({
      paperId: 'newsprint',
      paperTex: 0.6,
      bleed: 0.45,
      roller: 0.3,
      grain: 0.35,
      layers: [
        makeLayer('black', { sep: 0, tex: 3, scale: 9, angle: 45, density: 1.05, contrast: 1.2, offX: 1, offY: 1 }),
        makeLayer('brightred', { sep: 5, tex: 3, scale: 9, angle: 75, density: 1.3, offX: -3, offY: 2, rot: 0.3 }),
      ],
    }),
  },
  {
    id: 'forest',
    name: 'FIELD NOTES',
    desc: 'Hunter green + gold on kraft',
    build: () => ({
      paperId: 'kraft',
      paperTex: 0.7,
      bleed: 0.4,
      roller: 0.3,
      grain: 0.3,
      layers: [
        makeLayer('hunter', { sep: 0, tex: 2, scale: 5, density: 1.15, contrast: 1.2, angle: 45, offX: 2, offY: -1 }),
        makeLayer('flatgold', { sep: 10, tex: 1, scale: 6, density: 1.4, angle: 15, offX: -2, offY: 2, rot: 0.25 }),
      ],
    }),
  },
  {
    id: 'blueprint',
    name: 'BLUEPRINT',
    desc: 'Single-drum medium blue',
    build: () => ({
      paperId: 'white',
      paperTex: 0.35,
      bleed: 0.3,
      roller: 0.2,
      grain: 0.2,
      layers: [
        makeLayer('mediumblue', { sep: 0, tex: 5, scale: 4, density: 1.2, contrast: 1.35, angle: 45 }),
      ],
    }),
  },
  {
    id: 'sunburn',
    name: 'SUNBURN',
    desc: 'Red + yellow line screens',
    build: () => ({
      paperId: 'natural',
      paperTex: 0.5,
      bleed: 0.5,
      roller: 0.25,
      grain: 0.3,
      layers: [
        makeLayer('yellow', { sep: 10, tex: 6, density: 1.5, angle: 0 }),
        makeLayer('brightred', { sep: 0, tex: 4, scale: 5, density: 1.1, contrast: 1.2, angle: 23, offX: -2.5, offY: 1.5, rot: 0.3 }),
      ],
    }),
  },
]

export function defaultState(): StudioState {
  const preset = PRESETS[0].build()
  const base: StudioState = {
    layers: [],
    selectedId: null,
    paperId: 'cream',
    paperColor: '#F5EEDC',
    paperTex: 0.45,
    bleed: 0.35,
    roller: 0.2,
    grain: 0.25,
    bright: 0,
    contrast: 1,
    sat: 1,
    marks: true,
  }
  const merged = { ...base, ...preset }
  merged.selectedId = merged.layers[0]?.id ?? null
  return merged
}
