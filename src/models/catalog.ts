export const outlineParts = {
  rectangle: 'Rectangle',
  circle: 'Circle',
  keycaps: 'Key rectangles',
  hull: 'Hull',
  polygon: 'Polygon',
  path: 'Segmented path',
  svg: 'SVG path',
  outline: 'Outline reference',
} as const

export const libraryOutlines = {
  alps: 'Alps',
  choc_hotswap_socket: 'Choc hotswap socket',
  choc_v1: 'Choc v1',
  choc_v2: 'Choc v2',
  debug: 'Point axes (debug)',
  ergogen_logo: 'Ergogen logo',
  jstph: 'JST PH',
  mx: 'MX',
  mx_hotswap_socket: 'MX hotswap socket',
  oled: 'OLED',
  promicro: 'Pro Micro',
  rgb: 'RGB LED',
  rotary: 'Rotary encoder',
  scrollwheel: 'Scrollwheel',
  trrs: 'TRRS',
} as const

const switchNets = { from: 'SWITCH_FROM', to: 'SWITCH_TO' }

export const stockFootprints = {
  alps: { label: 'Alps', params: switchNets },
  button: { label: 'Button', params: switchNets },
  choc: { label: 'Choc', params: switchNets },
  chocmini: { label: 'Choc Mini', params: switchNets },
  diode: { label: 'Diode', params: { from: 'DIODE_FROM', to: 'DIODE_TO' } },
  jstph: { label: 'JST PH', params: { pos: 'BAT_P', neg: 'GND' } },
  jumper: { label: 'Jumper', params: { from: 'JUMPER_FROM', to: 'JUMPER_TO' } },
  mx: { label: 'MX', params: switchNets },
  oled: { label: 'OLED', params: { SDA: 'SDA', SCL: 'SCL' } },
  omron: { label: 'Omron', params: switchNets },
  pad: { label: 'Pad', params: { net: 'PAD' } },
  promicro: { label: 'Pro Micro', params: {} },
  rgb: { label: 'RGB LED', params: { din: 'RGB_IN', dout: 'RGB_OUT' } },
  rotary: {
    label: 'Rotary encoder',
    params: { ...switchNets, A: 'ENC_A', B: 'ENC_B', C: 'GND' },
  },
  scrollwheel: {
    label: 'Scrollwheel',
    params: {
      ...switchNets,
      A: 'SCROLL_A',
      B: 'SCROLL_B',
      C: 'SCROLL_C',
      D: 'GND',
    },
  },
  slider: { label: 'Slider', params: switchNets },
  trrs: {
    label: 'TRRS',
    params: { A: 'TRRS_A', B: 'TRRS_B', C: 'TRRS_C', D: 'TRRS_D' },
  },
  via: { label: 'Via', params: { net: 'GND' } },
} as const

export const pcbTemplates = {
  kicad5: 'KiCad 5',
  kicad8: 'KiCad 8',
} as const

export const svgOutlineSettings = {
  origin: [0, 0],
  accuracy: 0.1,
  flip_horizontally: false,
  flip_vertically: false,
  resist: false,
}
