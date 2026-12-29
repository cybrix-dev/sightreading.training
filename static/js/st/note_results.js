// Remembers in the browser how well every note is going in every key, to be able to
// practice what's difficult

import {readConfig, writeConfig} from "st/config"

const CONFIG_NAME = "sight_reading:noteResults"

// only the last results of a note are kept, what was difficult a while ago might
// not be anymore
export const RESULT_COUNT = 20

let isObject = value => !!value && typeof value == "object" && !Array.isArray(value)

export default class NoteResults {
  constructor() {
    // by key, number of sharps or "chromatic" like in st/levels, and note. Every
    // character is a result, 1 for right and 0 for wrong, the last one is the newest:
    // { "-1": { "Bb5": "0111" } }
    this.keys = {}
    this.changed = false

    let saved = readConfig(CONFIG_NAME)
    if (!isObject(saved)) { return }

    for (let [key, notes] of Object.entries(saved)) {
      if (!isObject(notes)) { continue }
      this.keys[key] = Object.fromEntries(
        Object.entries(notes).filter(([, results]) => /^[01]+$/.test(results))
      )
    }
  }

  // correct: if the notes were played correctly on the first try
  add(key, notes, correct) {
    let results = this.keys[key] ||= {}

    for (let note of notes) {
      results[note] = ((results[note] || "") + (correct ? "1" : "0")).slice(-RESULT_COUNT)
    }

    this.changed = true
  }

  save() {
    if (!this.changed) { return }
    writeConfig(CONFIG_NAME, this.keys)
    this.changed = false
  }
}
