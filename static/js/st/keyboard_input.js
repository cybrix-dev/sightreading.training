
import {noteName, parseNote} from "st/music"
import {readConfig, writeConfig} from "st/config"
import {getLanguage} from "st/i18n"

const CONFIG_NAME = "keyboard:showComputerKeys"

// based off mapping here
// http://tutorials.renoise.com/w//images/d/d6/2.8_renoisekeyboard.png


// physical key (event.code), and number of halfsteps from root. The codes are
// named after the US layout but stand for the position of the key, so the keys
// are arranged like a piano on every layout
export const KEYBOARD_MAP = {
  // octave 1
  "KeyZ": 0,
  "KeyS": 1,
  "KeyX": 2,
  "KeyD": 3,
  "KeyC": 4,
  "KeyV": 5,
  "KeyG": 6,
  "KeyB": 7,
  "KeyH": 8,
  "KeyN": 9,
  "KeyJ": 10,
  "KeyM": 11,


  // octave 2
  "Comma": 12 + 0,
  "KeyL": 12 + 1,
  "Period": 12 + 2,
  "Semicolon": 12 + 3,
  "Slash": 12 + 4,

  "KeyQ": 12 + 0,
  "Digit2": 12 + 1,
  "KeyW": 12 + 2,
  "Digit3": 12 + 3,
  "KeyE": 12 + 4,
  "KeyR": 12 + 5,
  "Digit5": 12 + 6,
  "KeyT": 12 + 7,
  "Digit6": 12 + 8,
  "KeyY": 12 + 9,
  "Digit7": 12 + 10,
  "KeyU": 12 + 11,

  // octave 3
  "KeyI": 12*2 + 0,
  "Digit9": 12*2 + 1,
  "KeyO": 12*2 + 2,
  "Digit0": 12*2 + 3,
  "KeyP": 12*2 + 4,
  "BracketLeft": 12*2 + 5,
  "Equal": 12*2 + 6,
  "BracketRight": 12*2 + 7,
}

// what's printed on the keys if the browser can't tell, letters and digits that
// aren't listed are the same as in their code
const KEY_LABELS = {
  en: {
    "Comma": ",",
    "Period": ".",
    "Semicolon": ";",
    "Slash": "/",
    "BracketLeft": "[",
    "BracketRight": "]",
    "Equal": "=",
  },
  // QWERTZ
  de: {
    "KeyY": "Z",
    "KeyZ": "Y",
    "Comma": ",",
    "Period": ".",
    "Semicolon": "Ö",
    "Slash": "-",
    "BracketLeft": "Ü",
    "BracketRight": "+",
    "Equal": "´",
  },
}

export const SYMBOL_MAP = {
  106: "*",
  107: "+",
  109: "-",
  110: ".",
  111: "/",
  186: ";",
  187: "=",
  188: ",",
  189: "-",
  190: ".",
  191: "/",
  192: "`",
  219: "[",
  220: "\\",
  221: "]",
  222: "'",

  37: "left",
  38: "up",
  39: "right",
  40: "down",
  27: "esc",
}

export const SYMBOL_MAP_INVERSE = {}

for (let key in SYMBOL_MAP) {
  SYMBOL_MAP_INVERSE[SYMBOL_MAP[key]] = key
}

export function keyCodeToChar(keyCode) {
  const symbol = SYMBOL_MAP[keyCode]

  if (symbol) {
    return symbol
  }

  if (keyCode >= 32 || keyCode < 127) {
    let chr = String.fromCharCode(keyCode).toLowerCase()

    if (SYMBOL_MAP_INVERSE[chr]) {
      return // invalid symbol
    }

    return chr
  }
}

// code: event.code of the key
export function noteForKey(root, code) {
  const offset = KEYBOARD_MAP[code]
  if (offset === undefined) {
    return
  }

  return noteName(parseNote(root) + offset)
}

// the codes of all keys that play the note
export function keysForNote(root, note) {
  const offset = parseNote(note) - parseNote(root)
  return Object.keys(KEYBOARD_MAP).filter(code => KEYBOARD_MAP[code] == offset)
}

// The keyboard layout of the computer as a map from code to character. Only
// Chrome and Edge know it, it's undefined or empty everywhere else
export async function loadKeyboardLayout() {
  try {
    return await navigator.keyboard.getLayoutMap()
  } catch (e) {
    return undefined
  }
}

export function computerKeyLabel(code, layout, language=getLanguage()) {
  const label = layout?.get(code) ||
    KEY_LABELS[language][code] ||
    code.replace(/^(Key|Digit)/, "")

  return label.toUpperCase()
}

export function loadShowComputerKeys() {
  return readConfig(CONFIG_NAME, true)
}

export function saveShowComputerKeys(show) {
  writeConfig(CONFIG_NAME, show)
}
