import { markPath, markViewBox } from '../vendor/orca/mark.js'

// Original 24-unit strokes. Only static paths enter the SVG, never host data.
// Larger artwork shares the same green channel and uses alpha for hierarchy.
function vector(width, height, shapes, viewBox = '0 0 ' + width + ' ' + height) {
  const source = '<svg xmlns="http://www.w3.org/2000/svg" width="' + width + '" height="' + height +
    '" viewBox="' + viewBox + '" fill="none" stroke="#00ff00" stroke-linecap="round" stroke-linejoin="round">' +
    shapes + '</svg>'
  return 'data:image/svg+xml,' + encodeURIComponent(source)
}

const paths = {
  desktop: 'M4 4H20Q22 4 22 6V15Q22 17 20 17H4Q2 17 2 15V6Q2 4 4 4ZM12 17V21M8 21H16',
  status: 'M2 12H7L10 4L14 20L17 12H22',
  scan: 'M3 9V5Q3 3 5 3H9M15 3H19Q21 3 21 5V9M21 15V19Q21 21 19 21H15M9 21H5Q3 21 3 19V15M3 12H21',
  code: 'M3 3H9V9H3ZM15 3H21V9H15ZM3 15H9V21H3ZM15 15H18V18H21M21 14V15M14 20V21M18 21H21',
  bot: 'M12 3V6M9 3H12M7 6H17Q21 6 21 10V16Q21 20 17 20H7Q3 20 3 16V10Q3 6 7 6M9 12V14M15 12V14M1 12V14M23 12V14',
  person: 'M8 8a4 4 0 1 0 8 0a4 4 0 1 0-8 0M4 21C4 13 20 13 20 21',
  chat: 'M3 7Q3 4 6 4H18Q21 4 21 7V15Q21 18 18 18H10L4 21V17Q3 16 3 15Z',
  chats: 'M3 6Q3 3 6 3H15Q18 3 18 6V12Q18 15 15 15H9L4 18V15Q3 15 3 13ZM9 19H15L20 22V18Q22 17 22 15V8',
  alert: 'M22 12A10 10 0 1 1 2 12A10 10 0 1 1 22 12M12 7V13M12 16.5V17',
  lock: 'M5 10H19V20H5ZM8 10V7A4 4 0 0 1 16 7V10M12 14V16',
  home: 'M2 11L12 3L22 11M5 10V21H10V15H14V21H19V10',
  refresh: 'M20 9A8.5 8.5 0 1 0 20 15M20 3V9H14',
  power: 'M12 2V11M6 5A9 9 0 1 0 18 5',
  mic: 'M19 11V12A7 7 0 0 1 5 12V11M12 19V22M9 22H15M9 5A3 3 0 0 1 15 5V12A3 3 0 0 1 9 12Z',
  pencil: 'M4 15L16 3L21 8L9 20L3 21ZM13 6L18 11',
  trash: 'M3 6H21M9 6V3H15V6M5 6L6.5 21H17.5L19 6M10 10V17M14 10V17',
  wait: 'M12 2A10 10 0 1 1 11.99 2M12 6V12L16 14',
  stop: 'M6 6H18V18H6Z',
  close: 'M5 5L19 19M5 19L19 5',
  next: 'M5 12H19M13 6L19 12L13 18',
  more: 'M5 11V13M12 11V13M19 11V13',
  back: 'M9 5L3 11L9 17M4 11H15Q20 11 20 16V19',
  up: 'M5 14L12 7L19 14',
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

// The Orca mark uses the same aspect ratio as the native mobile header.
icons.orca = vector(126, 80, '<path fill="#00ff00" stroke="none" d="' + markPath + '"/>', markViewBox)
icons.reticle = vector(128, 128, '<path stroke-width="4" d="M3 36V21Q3 3 21 3H36M92 3H107Q125 3 125 21V36M125 92V107Q125 125 107 125H92M36 125H21Q3 125 3 107V92"/>')
icons.beam = vector(108, 8, '<path stroke-width="2.5" d="M2 4H106"/>')
const corners = 'M4 36V20Q4 4 20 4H36M148 4H164Q180 4 180 20V36M180 148V164Q180 180 164 180H148M36 180H20Q4 180 4 164V148'
icons.finder = vector(184, 184, '<path stroke="#000000" stroke-width="8" d="' + corners +
  '"/><path stroke-width="4" d="' + corners + '"/>')
icons.focus = vector(444, 52, '<rect x="1" y="1" width="442" height="50" rx="12" fill="#00ff00" fill-opacity=".15" stroke-width="2" stroke-opacity=".82"/>')

// Cut the up arrow and check out of filled circles, even on a tint-only display.
function roundAction(path) {
  return vector(96, 96, '<path fill="#00ff00" fill-rule="evenodd" stroke="none" d="M23 12A11 11 0 1 1 1 12A11 11 0 1 1 23 12Z' + path + '"/>', '0 0 24 24')
}
icons.send = roundAction('M11 18V10L7.5 13.5L6 12L12 6L18 12L16.5 13.5L13 10V18Z')
icons.check = roundAction('M5.5 12L7 10.5L10.5 14L17 7.5L18.5 9L10.5 17Z')
icons.spinner = vector(80, 80, Array.from({ length: 8 }, (_, i) =>
  '<path transform="rotate(' + (-45 * i) + ' 40 40)" stroke-width="7" opacity="' + (1 - i * 0.11) + '" d="M40 5V20"/>'
).join(''))

// Nine animated dots echo Orca's dictation control. No raw audio or meter
// readings are available through Ink SpeechRecognition.
export const dots = Array.from('abcdcbdab', (speed, id) => ({ id, speed }))
