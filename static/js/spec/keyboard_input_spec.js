import {
  KEYBOARD_MAP, noteForKey, keysForNote, computerKeyLabel, loadKeyboardLayout
} from "st/keyboard_input"
import {LANGUAGES} from "st/i18n"
import {STAVES} from "st/data"
import {noteName, parseNote} from "st/music"

describe("keyboard input", function() {
  // the labels of all keys in the order of the notes they play
  let labels = (codes, ...args) => codes.map(code => computerKeyLabel(code, ...args)).join(" ")

  const BOTTOM_WHITE = ["KeyZ", "KeyX", "KeyC", "KeyV", "KeyB", "KeyN", "KeyM", "Comma", "Period", "Slash"]
  const TOP_WHITE = [
    "KeyQ", "KeyW", "KeyE", "KeyR", "KeyT", "KeyY", "KeyU", "KeyI", "KeyO", "KeyP",
    "BracketLeft", "BracketRight"
  ]

  it("plays the white keys with the letter rows", function() {
    expect(BOTTOM_WHITE.map(code => noteForKey("C5", code))).toEqual([
      "C5", "D5", "E5", "F5", "G5", "A5", "B5", "C6", "D6", "E6"
    ])

    expect(TOP_WHITE.map(code => noteForKey("C5", code))).toEqual([
      "C6", "D6", "E6", "F6", "G6", "A6", "B6", "C7", "D7", "E7", "F7", "G7"
    ])
  })

  it("plays the black keys with the rows above", function() {
    expect(["KeyS", "KeyD", "KeyG", "KeyH", "KeyJ", "KeyL", "Semicolon"].map(code => noteForKey("C5", code))).toEqual([
      "C#5", "D#5", "F#5", "G#5", "A#5", "C#6", "D#6"
    ])

    expect(["Digit2", "Digit3", "Digit5", "Digit6", "Digit7", "Digit9", "Digit0", "Equal"].map(code => noteForKey("C5", code))).toEqual([
      "C#6", "D#6", "F#6", "G#6", "A#6", "C#7", "D#7", "F#7"
    ])
  })

  it("ignores other keys", function() {
    for (let code of ["KeyA", "KeyF", "Digit1", "Space", "Escape", "", undefined]) {
      expect(noteForKey("C5", code)).toBe(undefined)
    }
  })

  it("finds the keys of a note", function() {
    expect(keysForNote("C5", "C5")).toEqual(["KeyZ"])
    expect(keysForNote("C5", "C6")).toEqual(["Comma", "KeyQ"])
    expect(keysForNote("C5", "G7")).toEqual(["BracketRight"])
    expect(keysForNote("C5", "B4")).toEqual([])
    expect(keysForNote("C5", "G#7")).toEqual([])
  })

  it("reaches every note of the bass staff", function() {
    let staff = STAVES.find(s => s.name == "bass")
    let [lower, upper] = staff.range.map(parseNote)

    for (let pitch = lower; pitch <= upper; pitch++) {
      expect(keysForNote(staff.computerKeysRoot, noteName(pitch)).length).withContext(noteName(pitch)).toBeGreaterThan(0)
    }
  })

  it("labels the keys like the keyboard of the language", function() {
    expect(labels(BOTTOM_WHITE, undefined, "en")).toEqual("Z X C V B N M , . /")
    expect(labels(BOTTOM_WHITE, undefined, "de")).toEqual("Y X C V B N M , . -")
    expect(labels(TOP_WHITE, undefined, "en")).toEqual("Q W E R T Y U I O P [ ]")
    expect(labels(TOP_WHITE, undefined, "de")).toEqual("Q W E R T Z U I O P Ü +")
    expect(labels(["Semicolon", "Digit2", "Equal"], undefined, "de")).toEqual("Ö 2 ´")
  })

  it("has a short label for every key in every language", function() {
    for (let {value: language} of LANGUAGES) {
      for (let code of Object.keys(KEYBOARD_MAP)) {
        expect(computerKeyLabel(code, undefined, language)).withContext(`${language} ${code}`).toMatch(/^.$/)
      }
    }
  })

  it("prefers the layout of the browser", function() {
    let layout = new Map([["KeyQ", "a"], ["Semicolon", "ö"]])
    expect(labels(["KeyQ", "Semicolon", "Slash"], layout, "en")).toEqual("A Ö /")
    expect(labels(["KeyY", "KeyZ"], new Map(), "de")).toEqual("Z Y")
  })

  it("works without a layout", async function() {
    // neither Node nor Firefox and Safari have navigator.keyboard
    if (!globalThis.navigator?.keyboard) {
      expect(await loadKeyboardLayout()).toBe(undefined)
    }
  })
})
