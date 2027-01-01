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
import {t} from "st/i18n"
import NoteList from "st/note_list"
import ChordList from "st/chord_list"

export const MIN_SPEED = 50
export const MAX_SPEED = 300

const CONFIG_NAME = "sight_reading:setup"

let range = (min, max) => [parseNote(min), parseNote(max)]

// What's practiced in the levels, a setup without a key. The names are part of
// the level ids that are stored in the browser, don't change them. The texts for
// them are in st/locales.
// Middle C is C5
const EXERCISES = {
  "right-hand-five-notes": {
    staff: "treble", generator: "random", mode: "wait",
    settings: { notes: 1, noteRange: range("C5", "G5") },
  },
  "left-hand-five-notes": {
    staff: "bass", generator: "random", mode: "wait",
    settings: { notes: 1, noteRange: range("C4", "G4") },
  },
  "both-staves": {
    staff: "grand", generator: "random", mode: "wait",
    settings: { notes: 1, noteRange: range("C4", "C6") },
  },
  "wider-range": {
    staff: "grand", generator: "random", mode: "wait",
    settings: { notes: 1, noteRange: range("F3", "G6") },
  },
  "one-note-per-hand": {
    staff: "grand", generator: "random", mode: "wait",
    settings: { notes: 2, noteRange: range("C4", "C6") },
  },
  "right-hand-triads": {
    staff: "treble", generator: "triads", mode: "wait",
    settings: {},
  },
  "left-hand-triads": {
    staff: "bass", generator: "triads", mode: "wait",
    settings: {},
  },
  "moving-notes": {
    staff: "grand", generator: "random", mode: "scroll", speed: 50,
    settings: { notes: 1, noteRange: range("F3", "G6") },
  },
  "three-notes": {
    staff: "grand", generator: "random", mode: "wait",
    settings: { notes: 3, noteRange: range("F3", "G6") },
  },
  "four-note-chords": {
    staff: "grand", generator: "random", mode: "wait",
    settings: { notes: 4, musical: true, noteRange: range("F3", "G6") },
  },
  "moving-chords": {
    staff: "grand", generator: "random", mode: "scroll", speed: 50,
    settings: { notes: 4, musical: true, noteRange: range("F3", "G6") },
  },
}

// An exercise and its keys, ordered from easy to hard. Either C, or one key with
// sharps and one with the same number of flats, see startLevel.
//
// Every level adds a single new thing. A new exercise always starts in C, and
// sharps and flats are only added to an exercise that's already known
export const LEVELS = [
  ["right-hand-five-notes", 0],
  ["left-hand-five-notes", 0],
  // the notes from C to G include an F# in G major, but no Bb in F major. There
  // it's only about the key signature
  ["right-hand-five-notes", 1, -1],
  ["left-hand-five-notes", 1, -1],
  ["both-staves", 0],
  ["both-staves", 1, -1],
  ["wider-range", 0],
  ["wider-range", 1, -1],
  ["one-note-per-hand", 0],
  ["one-note-per-hand", 1, -1],
  ["right-hand-triads", 0],
  ["right-hand-triads", 1, -1],
  ["left-hand-triads", 0],
  ["left-hand-triads", 1, -1],
  ["one-note-per-hand", 2, -2],
  ["moving-notes", 0],
  ["moving-notes", 1, -1],
  ["three-notes", 0],
  ["three-notes", 1, -1],
  ["three-notes", 3, -3],
  ["four-note-chords", 0],
  ["four-note-chords", 1, -1],
  ["moving-chords", 0],
  ["moving-chords", 1, -1],
].map(([exercise, ...keys]) => ({
  ...EXERCISES[exercise],
  exercise,
  id: `${exercise}-${Math.abs(keys[0])}`,
  keys,
}))

// levels are numbered by their position, starting with 1
export function levelNumber(level) {
  return LEVELS.indexOf(level) + 1
}

// undefined for the last level
export function nextLevel(level) {
  return LEVELS[levelNumber(level)]
}

// undefined for the first level
export function previousLevel(level) {
  return LEVELS[levelNumber(level) - 2]
}

export function levelName(level) {
  return t(`level.${level.exercise}`)
}

// the name including the sharps and flats, for telling levels apart in a list
export function levelLabel(level) {
  let accidentals = level.keys
    .filter(key => key != 0)
    .map(key => `${Math.abs(key)}${key > 0 ? "♯" : "♭"}`)

  return [levelName(level), accidentals.join(` ${t("levels.or")} `)]
    .filter(part => part).join(", ")
}

// Creates the setup for a level in one of its keys. Levels with two keys
// alternate between them, lastKey is the one the level was last played in
export function startLevel(level, lastKey) {
  let {id, exercise, keys, ...setup} = level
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

// noteWeight: returns how often a note should come up compared to the others, if they aren't
// all the same. Only for generators with hasWeights
export function generateNotes({staff, generator, keySignature, settings}, count, noteWeight) {
  let instance = generator.create(staff, keySignature, {
    ...generatorDefaultSettings(generator, staff),
    ...settings,
    noteWeight,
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

// if the level changes by itself instead of suggesting it
// page: "sight_reading", "flash_cards" or "rhythm"
export function loadAutoLevel(page) {
  return readConfig(`${page}:autoLevel`) === true
}

export function saveAutoLevel(page, autoLevel) {
  writeConfig(`${page}:autoLevel`, autoLevel)
}
