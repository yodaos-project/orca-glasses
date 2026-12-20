// Original 24-unit strokes. Only static paths enter the SVG, never host data.
// Larger artwork shares the same green channel and uses alpha for hierarchy.
function vector(width, height, shapes, viewBox = '0 0 ' + width + ' ' + height) {
  const source = '<svg xmlns="http://www.w3.org/2000/svg" width="' + width + '" height="' + height +
    '" viewBox="' + viewBox + '" fill="none" stroke="#00ff00" stroke-linecap="round" stroke-linejoin="round">' +
    shapes + '</svg>'
  return 'data:image/svg+xml,' + encodeURIComponent(source)
}

const paths = {
  fin: 'M2 17C7 16 9 6 18 4C15 7 15 13 22 15C14 15 14 21 3 20M4 17C9 17 11 13 15 13',
  scan: 'M3 9V5Q3 3 5 3H9M15 3H19Q21 3 21 5V9M21 15V19Q21 21 19 21H15M9 21H5Q3 21 3 19V15M3 12H21',
  code: 'M3 3H9V9H3ZM15 3H21V9H15ZM3 15H9V21H3ZM15 15H18V18H21M21 14V15M14 20V21M18 21H21',
  bot: 'M12 3V6M10 3H14M7 6H17L21 10V17L18 20H6L3 17V10ZM8 12V14M16 12V14',
  person: 'M8 8a4 4 0 1 0 8 0a4 4 0 1 0-8 0M4 21C4 13 20 13 20 21',
  chat: 'M3 7L6 4H21V15L18 18H10L5 21V18H3ZM8 9H16M8 13H13',
  chats: 'M7 15H4V6L7 3H21V13L19 15H12L7 18ZM12 20H19L22 17',
  attention: 'M3 15H21L19 12V9A7 7 0 0 0 5 9V12ZM9 19Q12 23 15 19',
  alert: 'M8 2H16L22 8V16L16 22H8L2 16V8ZM12 7V13M12 16.5V17',
  shield: 'M12 2L20 5V11Q20 18 12 22Q4 18 4 11V5ZM8.5 11.5L11 14L16 9',
  lock: 'M5 10H19V20H5ZM8 10V7A4 4 0 0 1 16 7V10M12 14V16',
  home: 'M2 11L12 3L22 11M5 10V21H10V15H14V21H19V10',
  pause: 'M8 5V19M16 5V19',
  refresh: 'M20 9A8.5 8.5 0 1 0 20 15M20 3V9H14',
  power: 'M12 2V11M6 5A9 9 0 1 0 18 5',
  mic: 'M19 11V12A7 7 0 0 1 5 12V11M12 19V22M9 22H15M9 5A3 3 0 0 1 15 5V12A3 3 0 0 1 9 12Z',
  send: 'M2.5 10L21 3L14 21.5L10.5 13.5ZM10.5 13.5L21 3',
  pencil: 'M4 15L16 3L21 8L9 20L3 21ZM13 6L18 11',
  trash: 'M3 6H21M9 6V3H15V6M5 6L6.5 21H17.5L19 6M10 10V17M14 10V17',
  check: 'M4 12L9.5 17.5L20.5 6.5',
  wait: 'M12 2A10 10 0 1 1 11.99 2M12 6V12L16 14',
  stop: 'M6 6H18V18H6Z',
  close: 'M5 5L19 19M5 19L19 5',
  next: 'M5 12H19M13 6L19 12L13 18',
  more: 'M5 11V13M12 11V13M19 11V13',
  back: 'M9 5L3 11L9 17M4 11H15Q20 11 20 16V19',
  up: 'M5 14L12 7L19 14',
  down: 'M5 10L12 17L19 10',
  swipe: 'M7 8L12 3L17 8M7 16L12 21L17 16',
  enter: 'M8 5L15 12L8 19',
  tap: 'M4 12A8 8 0 1 0 20 12A8 8 0 1 0 4 12M10 12A2 2 0 1 0 14 12A2 2 0 1 0 10 12',
  double: 'M1 12A4.5 4.5 0 1 0 10 12A4.5 4.5 0 1 0 1 12M14 12A4.5 4.5 0 1 0 23 12A4.5 4.5 0 1 0 14 12'
}

export const icons = {}
for (const [name, path] of Object.entries(paths)) {
  icons[name] = vector(72, 72, '<path stroke-width="' + (name === 'more' ? 3 : 1.8) +
    '" d="' + path + '"/>', '0 0 24 24')
}

// Major and minor ticks around the central status symbol.
let ticks = ''
for (let i = 0; i < 48; i++) {
  ticks += '<path transform="rotate(' + (i * 7.5) + ' 72 72)" d="M72 4V' + (i % 6 ? 7 : 11) + '"/>'
}
icons.dial = vector(144, 144, '<g opacity=".55" stroke-width="1.5">' + ticks + '</g>' +
  '<circle cx="72" cy="72" r="56" opacity=".3"/><circle cx="72" cy="72" r="45" opacity=".16"/>')
icons.orbit = vector(144, 144, '<path stroke-width="2.5" d="M19 53A56 56 0 0 1 73 16M125 91A56 56 0 0 1 71 128"/>' +
  '<path opacity=".6" stroke-width="2" d="M16 84A57 57 0 0 1 16 68M128 60A57 57 0 0 1 128 76"/>')
icons.reticle = vector(144, 144, '<path stroke-width="2.5" d="M22 43V31L31 22H43M101 22H113L122 31V43M122 101V113L113 122H101M43 122H31L22 113V101"/>' +
  '<path opacity=".4" d="M35 48V35H48M96 35H109V48M109 96V109H96M48 109H35V96M2 72H31M113 72H142M72 2V20M72 124V142"/>')
icons.focus = vector(444, 50, '<path fill="#00ff00" fill-opacity=".105" stroke-opacity=".38" d="M1 10L10 1H443V40L434 49H1Z"/>' +
  '<path stroke-width="2" d="M1 22V10L10 1H34M410 49H434L443 40V28"/>')
icons.beam = vector(126, 12, '<path stroke-width="2" d="M4 6H122"/><path opacity=".32" stroke-width="6" d="M14 6H112"/>' +
  '<path opacity=".12" stroke-width="11" d="M28 6H98"/>')

// A fixed listening indicator. No samples or levels leave Ink's recognizer.
const heights = [6, 13, 22, 14, 38, 58, 27, 48, 68, 30, 44, 18]
export const bars = [...heights, 0, ...heights.slice().reverse()].map((h, id) => ({
  id, h, speed: h ? 'abcd'[id % 4] : 'space'
}))
