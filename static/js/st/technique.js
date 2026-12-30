// Curated 14-step piano technique curriculum for self-taught learners:
//   Stage 1: Single-hand five-finger fundamentals (RH & LH, C position)
//   Stage 2: Both hands together on a grand staff (contrary, parallel, thirds)
//   Stage 3: Thumb-under preparation for scales (RH & LH)
//   Stage 4: Classic dexterity — Hanon No. 1, No. 2, and No. 5 (1873, public domain)
//
// Each exercise is four measures in 4/4 time with explicit fingerings (1-5).
// Uses the same tick grid as st/rhythms (BEAT = 12 ticks per quarter note).

import {readConfig, writeConfig} from "st/config"
import {parseNote} from "st/music"
import {BEAT, MIN_BPM, MAX_BPM} from "st/rhythms"
import {t} from "st/i18n"

export const TECHNIQUE_BEATS = 4
export const TECHNIQUE_MEASURES = 4
export const DEFAULT_TECHNIQUE_BPM = 60
// three clean, even runs in a row to advance to the next exercise
export const TECHNIQUE_LEVEL_UP_COUNT = 3

const CONFIG_NAME = "technique:settings"

export const TECHNIQUE_STAGES = [
  "five-finger",
  "both-hands",
  "thumb-under",
  "hanon",
]

// Tokens are written as "<note>:<finger>" (default quarter note) or "<note>:<finger>/<value>",
// e.g. "C5:1/8" for an eighth note or "C5:1/2" for a half note.
const TOKEN = /^([A-G][#b]?\d):([1-5])(?:\/(1|2|4|8))?$/

function parseHandVoice(text, hand, clef) {
  let start = 0
  let measureLength = TECHNIQUE_BEATS * BEAT
  let measures = text.split(" | ")

  if (measures.length != TECHNIQUE_MEASURES) {
    throw new Error(`expected ${TECHNIQUE_MEASURES} measures, got ${measures.length}: ${text}`)
  }

  let events = measures.flatMap((measure, idx) => {
    let items = measure.trim().split(/\s+/).map(token => {
      let match = TOKEN.exec(token)
      if (!match) {
        throw new Error(`invalid technique note token: ${token}`)
      }

      let [, note, finger, rawValue] = match
      let value = rawValue ? +rawValue : 4
      let duration = 4 * BEAT / value
      let event = {
        start,
        duration,
        value,
        dotted: false,
        triplet: false,
        rest: false,
        note,
        finger: +finger,
        hand,
        clef,
      }
      start += duration
      return event
    })

    if (start != (idx + 1) * measureLength) {
      throw new Error(`measure ${idx + 1} does not have ${TECHNIQUE_BEATS} beats: ${measure}`)
    }

    return items
  })

  return events
}

function buildExercise({id, stage, right, left}) {
  let hands = []
  let events = []

  if (right) {
    hands.push("right")
    events.push(...parseHandVoice(right, "right", "treble"))
  }

  if (left) {
    hands.push("left")
    events.push(...parseHandVoice(left, "left", "bass"))
  }

  // sort chronologically, right hand before left hand when simultaneous
  events.sort((a, b) => a.start - b.start || (a.hand == b.hand ? 0 : a.hand == "right" ? -1 : 1))

  let hand = hands.length == 2 ? "both" : hands[0]
  let staff = hand == "both" ? "grand" : hand == "right" ? "treble" : "bass"
  let clef = hand == "both" ? null : staff
  let length = TECHNIQUE_MEASURES * TECHNIQUE_BEATS * BEAT
  let shortest = Math.min(...events.map(event => event.duration))

  return {
    id,
    stage,
    hand,
    staff,
    clef,
    beats: TECHNIQUE_BEATS,
    length,
    shortest,
    events,
  }
}

// Ids are stored in localStorage (technique:settings and technique:results); keep them stable.
export const TECHNIQUE_EXERCISES = [
  // Stage 1: Single hands, five-finger fundamentals in C position
  buildExercise({
    id: "rh-five-finger",
    stage: "five-finger",
    right: [
      "C5:1 D5:2 E5:3 F5:4",
      "G5:5 F5:4 E5:3 D5:2",
      "C5:1 D5:2 E5:3 F5:4",
      "G5:5 F5:4 E5:3 C5:1",
    ].join(" | "),
  }),
  buildExercise({
    id: "lh-five-finger",
    stage: "five-finger",
    left: [
      "C4:5 D4:4 E4:3 F4:2",
      "G4:1 F4:2 E4:3 D4:4",
      "C4:5 D4:4 E4:3 F4:2",
      "G4:1 F4:2 E4:3 C4:5",
    ].join(" | "),
  }),
  buildExercise({
    id: "rh-thirds",
    stage: "five-finger",
    right: [
      "C5:1 E5:3 D5:2 F5:4",
      "E5:3 G5:5 F5:4 D5:2",
      "C5:1 E5:3 G5:5 E5:3",
      "F5:4 D5:2 E5:3 C5:1",
    ].join(" | "),
  }),
  buildExercise({
    id: "lh-thirds",
    stage: "five-finger",
    left: [
      "C4:5 E4:3 D4:4 F4:2",
      "E4:3 G4:1 F4:2 D4:4",
      "C4:5 E4:3 G4:1 E4:3",
      "F4:2 D4:4 E4:3 C4:5",
    ].join(" | "),
  }),
  buildExercise({
    id: "rh-weak-fingers",
    stage: "five-finger",
    right: [
      "E5:3/8 F5:4/8 G5:5/8 F5:4/8 E5:3/8 F5:4/8 G5:5/8 F5:4/8",
      "E5:3/8 G5:5/8 F5:4/8 G5:5/8 E5:3/4 D5:2/4",
      "E5:3/8 F5:4/8 G5:5/8 F5:4/8 G5:5/8 F5:4/8 E5:3/8 F5:4/8",
      "G5:5/8 F5:4/8 E5:3/8 D5:2/8 C5:1/2",
    ].join(" | "),
  }),
  buildExercise({
    id: "lh-weak-fingers",
    stage: "five-finger",
    left: [
      "E4:3/8 D4:4/8 C4:5/8 D4:4/8 E4:3/8 D4:4/8 C4:5/8 D4:4/8",
      "E4:3/8 C4:5/8 D4:4/8 C4:5/8 E4:3/4 F4:2/4",
      "E4:3/8 D4:4/8 C4:5/8 D4:4/8 C4:5/8 D4:4/8 E4:3/8 D4:4/8",
      "C4:5/8 D4:4/8 E4:3/8 D4:4/8 C4:5/2",
    ].join(" | "),
  }),

  // Stage 2: Both hands together on a grand staff
  buildExercise({
    id: "both-contrary",
    stage: "both-hands",
    right: [
      "C5:1 D5:2 E5:3 F5:4",
      "G5:5 F5:4 E5:3 D5:2",
      "C5:1 D5:2 E5:3 F5:4",
      "G5:5 F5:4 E5:3 C5:1",
    ].join(" | "),
    left: [
      "G4:1 F4:2 E4:3 D4:4",
      "C4:5 D4:4 E4:3 F4:2",
      "G4:1 F4:2 E4:3 D4:4",
      "C4:5 D4:4 E4:3 G4:1",
    ].join(" | "),
  }),
  buildExercise({
    id: "both-parallel",
    stage: "both-hands",
    right: [
      "C5:1 D5:2 E5:3 F5:4",
      "G5:5 F5:4 E5:3 D5:2",
      "C5:1 D5:2 E5:3 F5:4",
      "G5:5 F5:4 E5:3 C5:1",
    ].join(" | "),
    left: [
      "C4:5 D4:4 E4:3 F4:2",
      "G4:1 F4:2 E4:3 D4:4",
      "C4:5 D4:4 E4:3 F4:2",
      "G4:1 F4:2 E4:3 C4:5",
    ].join(" | "),
  }),
  buildExercise({
    id: "both-thirds",
    stage: "both-hands",
    right: [
      "C5:1/8 E5:3/8 D5:2/8 F5:4/8 E5:3/8 G5:5/8 F5:4/8 D5:2/8",
      "C5:1/8 E5:3/8 G5:5/8 E5:3/8 F5:4/4 D5:2/4",
      "C5:1/8 E5:3/8 D5:2/8 F5:4/8 E5:3/8 G5:5/8 F5:4/8 D5:2/8",
      "E5:3/8 G5:5/8 F5:4/8 D5:2/8 C5:1/2",
    ].join(" | "),
    left: [
      "C4:5/8 E4:3/8 D4:4/8 F4:2/8 E4:3/8 G4:1/8 F4:2/8 D4:4/8",
      "C4:5/8 E4:3/8 G4:1/8 E4:3/8 F4:2/4 D4:4/4",
      "C4:5/8 E4:3/8 D4:4/8 F4:2/8 E4:3/8 G4:1/8 F4:2/8 D4:4/8",
      "E4:3/8 G4:1/8 F4:2/8 D4:4/8 C4:5/2",
    ].join(" | "),
  }),

  // Stage 3: Thumb-under (scale preparation)
  buildExercise({
    id: "rh-thumb-under",
    stage: "thumb-under",
    right: [
      "C5:1/8 D5:2/8 E5:3/8 F5:1/8 G5:2/8 F5:1/8 E5:3/8 D5:2/8",
      "C5:1/8 D5:2/8 E5:3/8 F5:1/8 G5:2/8 F5:1/8 E5:3/8 D5:2/8",
      "C5:1/8 D5:2/8 E5:3/8 F5:1/8 G5:2/8 A5:3/8 B5:4/8 C6:5/8",
      "B5:4/8 A5:3/8 G5:2/8 F5:1/8 E5:3/8 D5:2/8 C5:1/4",
    ].join(" | "),
  }),
  buildExercise({
    id: "lh-thumb-under",
    stage: "thumb-under",
    left: [
      "C5:1/8 B4:2/8 A4:3/8 G4:1/8 F4:2/8 G4:1/8 A4:3/8 B4:2/8",
      "C5:1/8 B4:2/8 A4:3/8 G4:1/8 F4:2/8 G4:1/8 A4:3/8 B4:2/8",
      "C5:1/8 B4:2/8 A4:3/8 G4:1/8 F4:2/8 E4:3/8 D4:4/8 C4:5/8",
      "D4:4/8 E4:3/8 F4:2/8 G4:1/8 A4:3/8 B4:2/8 C5:1/4",
    ].join(" | "),
  }),

  // Stage 4: Classic dexterity — Hanon (1873, public domain), compact 4-bar up-and-down sequences
  buildExercise({
    id: "hanon-1",
    stage: "hanon",
    right: [
      "C5:1/8 E5:2/8 F5:3/8 G5:4/8 A5:5/8 G5:4/8 F5:3/8 E5:2/8",
      "D5:1/8 F5:2/8 G5:3/8 A5:4/8 B5:5/8 A5:4/8 G5:3/8 F5:2/8",
      "B5:5/8 G5:4/8 F5:3/8 E5:2/8 D5:1/8 E5:2/8 F5:3/8 G5:4/8",
      "A5:5/8 F5:4/8 E5:3/8 D5:2/8 C5:1/2",
    ].join(" | "),
    left: [
      "C4:5/8 E4:4/8 F4:3/8 G4:2/8 A4:1/8 G4:2/8 F4:3/8 E4:4/8",
      "D4:5/8 F4:4/8 G4:3/8 A4:2/8 B4:1/8 A4:2/8 G4:3/8 F4:4/8",
      "B4:1/8 G4:2/8 F4:3/8 E4:4/8 D4:5/8 E4:4/8 F4:3/8 G4:2/8",
      "A4:1/8 F4:2/8 E4:3/8 D4:4/8 C4:5/2",
    ].join(" | "),
  }),
  buildExercise({
    id: "hanon-2",
    stage: "hanon",
    right: [
      "C5:1/8 E5:2/8 A5:5/8 G5:4/8 F5:3/8 G5:4/8 E5:2/8 F5:3/8",
      "D5:1/8 F5:2/8 B5:5/8 A5:4/8 G5:3/8 A5:4/8 F5:2/8 G5:3/8",
      "B5:5/8 G5:4/8 D5:1/8 E5:2/8 F5:3/8 E5:2/8 G5:4/8 F5:3/8",
      "A5:5/8 F5:4/8 C5:1/8 D5:2/8 E5:3/8 D5:2/8 C5:1/4",
    ].join(" | "),
    left: [
      "C4:5/8 E4:4/8 A4:1/8 G4:2/8 F4:3/8 G4:2/8 E4:4/8 F4:3/8",
      "D4:5/8 F4:4/8 B4:1/8 A4:2/8 G4:3/8 A4:2/8 F4:4/8 G4:3/8",
      "B4:1/8 G4:2/8 D4:5/8 E4:4/8 F4:3/8 E4:4/8 G4:2/8 F4:3/8",
      "A4:1/8 F4:2/8 C4:5/8 D4:4/8 E4:3/8 D4:4/8 C4:5/4",
    ].join(" | "),
  }),
  buildExercise({
    id: "hanon-5",
    stage: "hanon",
    right: [
      "C5:1/8 A5:5/8 G5:4/8 A5:5/8 F5:3/8 G5:4/8 E5:2/8 F5:3/8",
      "D5:1/8 B5:5/8 A5:4/8 B5:5/8 G5:3/8 A5:4/8 F5:2/8 G5:3/8",
      "B5:5/8 D5:1/8 E5:2/8 D5:1/8 F5:3/8 E5:2/8 G5:4/8 F5:3/8",
      "A5:5/8 C5:1/8 D5:2/8 C5:1/8 E5:3/8 D5:2/8 C5:1/4",
    ].join(" | "),
    left: [
      "C4:5/8 A4:1/8 G4:2/8 A4:1/8 F4:3/8 G4:2/8 E4:4/8 F4:3/8",
      "D4:5/8 B4:1/8 A4:2/8 B4:1/8 G4:3/8 A4:2/8 F4:4/8 G4:3/8",
      "B4:1/8 D4:5/8 E4:4/8 D4:5/8 F4:3/8 E4:4/8 G4:2/8 F4:3/8",
      "A4:1/8 C4:5/8 D4:4/8 C4:5/8 E4:3/8 D4:4/8 C4:5/4",
    ].join(" | "),
  }),
]

export function techniqueExerciseName(exercise) {
  return t(`technique_exercise.${exercise.id}`)
}

export function techniqueFocusText(exercise) {
  return t(`technique_focus.${exercise.id}`)
}

export function techniqueStageName(stage) {
  return t(`technique_stage.${stage}`)
}

// On-screen keyboard range that always includes every note of the exercise cleanly
export function keyboardRangeForExercise(exercise) {
  let pitches = exercise.events.map(({note}) => parseNote(note))
  let minPitch = Math.min(...pitches)
  let maxPitch = Math.max(...pitches)

  if (exercise.hand == "right") {
    return { lower: "C5", upper: "B6", computerKeysRoot: "C5" }
  }

  let lower = minPitch < parseNote("C4") ? "C3" : "C4"
  let upper = maxPitch > parseNote("B5") ? "C6" : "B5"
  return { lower, upper, computerKeysRoot: lower }
}

export function loadTechniqueSettings() {
  let {exercise, bpm, showCursor, showFingers} = readConfig(CONFIG_NAME) || {}

  return {
    exercise: TECHNIQUE_EXERCISES.find(({id}) => id == exercise) || TECHNIQUE_EXERCISES[0],
    bpm: typeof bpm == "number" ? Math.min(MAX_BPM, Math.max(MIN_BPM, bpm)) : DEFAULT_TECHNIQUE_BPM,
    showCursor: showCursor !== false,
    showFingers: showFingers !== false,
  }
}

export function saveTechniqueSettings({exercise, bpm, showCursor, showFingers}) {
  writeConfig(CONFIG_NAME, {
    exercise: exercise.id,
    bpm,
    showCursor,
    showFingers,
  })
}
