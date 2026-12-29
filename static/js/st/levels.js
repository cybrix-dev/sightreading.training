// Practice levels, and saving what's configured on the sight reading page.
//
// Both use a "setup", a plain object that can be stored as JSON:
//
//   staff, generator: names from st/data
//   key: number of sharps, negative for flats, or "chromatic"
//   settings: generator settings, the generator's defaults are used for the rest
//   mode: "wait" or "scroll"
//   speed: scroll speed, has no effect in wait mode

import {STAVES, GENERATORS} from "st/data"
import {generatorDefaultSettings, fixGeneratorSettings} from "st/generators"
import {KeySignature, ChromaticKeySignature, parseNote} from "st/music"
import {readConfig, writeConfig} from "st/config"
import NoteList from "st/note_list"
import ChordList from "st/chord_list"

export const MIN_SPEED = 50
export const MAX_SPEED = 300

const CONFIG_NAME = "sight_reading:setup"

let range = (min, max) => [parseNote(min), parseNote(max)]

// What's practiced in the levels, a setup without a key. The names are part of
// the level ids that are stored in the browser, don't change them.
// Middle C is C5
const EXERCISES = {
  "right-hand-five-notes": {
    name: "Right hand, five notes",
    staff: "treble", generator: "random", mode: "wait",
    settings: { notes: 1, noteRange: range("C5", "G5") },
  },
  "left-hand-five-notes": {
    name: "Left hand, five notes",
    staff: "bass", generator: "random", mode: "wait",
    settings: { notes: 1, noteRange: range("C4", "G4") },
  },
  "both-staves": {
    name: "Both staves",
    staff: "grand", generator: "random", mode: "wait",
    settings: { notes: 1, noteRange: range("C4", "C6") },
  },
  "wider-range": {
    name: "Wider range",
    staff: "grand", generator: "random", mode: "wait",
    settings: { notes: 1, noteRange: range("F3", "G6") },
  },
  "one-note-per-hand": {
    name: "One note per hand",
    staff: "grand", generator: "random", mode: "wait",
    settings: { notes: 2, noteRange: range("C4", "C6") },
  },
  "right-hand-triads": {
    name: "Right hand triads",
    staff: "treble", generator: "triads", mode: "wait",
    settings: {},
  },
  "left-hand-triads": {
    name: "Left hand triads",
    staff: "bass", generator: "triads", mode: "wait",
    settings: {},
  },
  "moving-notes": {
    name: "Moving notes",
    staff: "grand", generator: "random", mode: "scroll", speed: 50,
    settings: { notes: 1, noteRange: range("F3", "G6") },
  },
  "three-notes": {
    name: "Three notes at once",
    staff: "grand", generator: "random", mode: "wait",
    settings: { notes: 3, noteRange: range("F3", "G6") },
  },
  "four-note-chords": {
    name: "Four note chords",
    staff: "grand", generator: "random", mode: "wait",
    settings: { notes: 4, musical: true, noteRange: range("F3", "G6") },
  },
  "moving-chords": {
    name: "Moving chords",
    staff: "grand", generator: "random", mode: "scroll", speed: 50,
    settings: { notes: 4, musical: true, noteRange: range("F3", "G6") },
  },
}

// An exercise and the number of sharps or flats, ordered from easy to hard.
//
// Every level adds a single new thing. A new exercise always starts in C, and
// sharps and flats are only added to an exercise that's already known
export const LEVELS = [
  ["right-hand-five-notes", 0],
  ["left-hand-five-notes", 0],
  ["both-staves", 0],
  ["both-staves", 1],
  ["wider-range", 0],
  ["wider-range", 1],
  ["one-note-per-hand", 0],
  ["one-note-per-hand", 1],
  ["right-hand-triads", 0],
  ["right-hand-triads", 1],
  ["left-hand-triads", 0],
  ["left-hand-triads", 1],
  ["one-note-per-hand", 2],
  ["moving-notes", 0],
  ["moving-notes", 1],
  ["three-notes", 0],
  ["three-notes", 1],
  ["three-notes", 3],
  ["four-note-chords", 0],
  ["four-note-chords", 1],
  ["moving-chords", 0],
  ["moving-chords", 1],
].map(([exercise, count]) => ({
  ...EXERCISES[exercise],
  id: `${exercise}-${count}`,

  // one key with sharps and one with flats, see startLevel
  keys: count ? [count, -count] : [0],
}))

// levels are numbered by their position, starting with 1
export function levelNumber(level) {
  return LEVELS.indexOf(level) + 1
}

// the name including the sharps and flats, for telling levels apart in a list
export function levelLabel(level) {
  let count = Math.abs(level.keys[0])
  return count ? `${level.name}, ${count}♯ or ${count}♭` : level.name
}

// Creates the setup for a level in one of its keys. Levels with two keys
// alternate between them, lastKey is the one the level was last played in
export function startLevel(level, lastKey) {
  let {id, name, keys, ...setup} = level
  return {
    ...setup,
    key: keys.find(key => key != lastKey) ?? keys[0],
  }
}

// Finds the objects a setup refers to and removes settings that don't make
// sense. Returns null if it can't be used
export function resolveSetup(setup) {
  let staff = STAVES.find(s => s.name == setup.staff)
  let generator = staff && GENERATORS.find(g =>
    g.name == setup.generator && g.mode == staff.mode && !g.debug
  )
  let keySignature = setup.key == "chromatic" ?
    new ChromaticKeySignature() : KeySignature.forCount(setup.key)

  if (!staff || !generator || !keySignature) {
    return null
  }

  return {
    staff,
    generator,
    keySignature,
    settings: fixGeneratorSettings(generator, setup.settings || {}),
    mode: setup.mode == "scroll" ? "scroll" : "wait",
    speed: typeof setup.speed == "number" ?
      Math.min(MAX_SPEED, Math.max(MIN_SPEED, setup.speed)) : undefined,
  }
}

// the opposite of resolveSetup
export function createSetup({staff, generator, keySignature, settings, mode, speed}) {
  return {
    staff: staff.name,
    generator: generator.name,
    key: keySignature.isChromatic() ? "chromatic" : keySignature.count,
    settings,
    mode,
    speed,
  }
}

export function generateNotes({staff, generator, keySignature, settings}, count) {
  let instance = generator.create(staff, keySignature, {
    ...generatorDefaultSettings(generator, staff),
    ...settings
  })

  let notes

  switch (generator.mode) {
    case "notes":
      notes = new NoteList([], { generator: instance })
      break
    case "chords":
      notes = new ChordList([], { generator: instance })
      break
    default:
      throw new Error(`unknown generator mode: ${generator.mode}`)
  }

  notes.fillBuffer(count)
  return notes
}

// the level that has the same effect as the setup, undefined if there is none
export function findLevel(setup) {
  // everything but the key
  let describe = s => {
    let staff = STAVES.find(staff => staff.name == s.staff)
    let generator = GENERATORS.find(g => g.name == s.generator && g.mode == staff.mode)
    let settings = {...generatorDefaultSettings(generator, staff), ...s.settings}

    return JSON.stringify([
      s.staff, s.generator, s.mode, s.mode == "scroll" ? s.speed : null,
      (generator.inputs || []).map(input => settings[input.name])
    ])
  }

  let description = describe(setup)
  return LEVELS.find(level =>
    level.keys.includes(setup.key) && describe(level) == description
  )
}

// Some settings can't generate any notes, eg. a note range that has no notes of
// the key in it
function isPlayable(setup) {
  try {
    let resolved = resolveSetup(setup)
    let notes = generateNotes(resolved, 10)

    return resolved.generator.mode == "chords" || notes.every(column => {
      let pitches = [].concat(column).map(parseNote)
      return pitches.length > 0
    })
  } catch (e) {
    return false
  }
}

// converts what was stored by saveSetup into a setup that's safe to use, starts
// with the first level if there is nothing usable
export function restoreSetup(saved) {
  if (saved && typeof saved == "object") {
    // start the level again instead of using what was saved, to get a new key
    // and because the level could have been changed since
    let level = LEVELS.find(l => l.id === saved.level)
    let setup = level ? {speed: saved.speed, ...startLevel(level, saved.key)} : saved

    if (isPlayable(setup)) {
      return setup
    }
  }

  return startLevel(LEVELS[0])
}

export function loadSetup() {
  return restoreSetup(readConfig(CONFIG_NAME))
}

// the key every level was last played in, by level id
export function loadLevelKeys() {
  let saved = readConfig(CONFIG_NAME)
  return {...(saved && saved.levelKeys)}
}

export function saveSetup(setup) {
  let level = findLevel(setup)
  let levelKeys = loadLevelKeys()

  if (level) {
    levelKeys[level.id] = setup.key
  }

  writeConfig(CONFIG_NAME, {...setup, level: level && level.id, levelKeys})
}
