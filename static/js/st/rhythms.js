// Rhythms to practice: note values, levels, and random lines for them.
//
// Times are in ticks. A beat has 12 of them, the smallest number that can be divided
// into sixteenth notes and into triplets

import MersenneTwister from "mersennetwister"

import {readConfig, writeConfig} from "st/config"
import {fiveFingerFingering} from "st/fingering"
import {pickWeighted} from "st/practice_weights"
import {t} from "st/i18n"

export const BEAT = 12 // a quarter note
export const MEASURE_COUNT = 4 // in a line

// beats per minute
export const MIN_BPM = 40
export const MAX_BPM = 120
export const DEFAULT_BPM = 60

const CONFIG_NAME = "rhythm:settings"

// how long a tick is, in milliseconds
export function tickDuration(bpm) {
  return 60000 / bpm / BEAT
}

// Rhythms are written like "4 4. 8 | 2 4r 8 8". The number is the note value, 4 for a
// quarter note. With . it's dotted, with t it's one of a triplet, with r it's a rest
const EVENT = /^(1|2|4|8|16)(\.?)(t?)(r?)$/

function parseEvent(text) {
  let [, value, dotted, triplet, rest] = EVENT.exec(text)

  let duration = 4 * BEAT / value
  if (dotted) { duration = duration * 3 / 2 }
  if (triplet) { duration = duration * 2 / 3 }

  return { name: text, value: +value, dotted: !!dotted, triplet: !!triplet, rest: !!rest, duration }
}

// A line is a plain object:
//   text: what it was created from
//   beats: how many a measure has
//   length: of all the measures together
//   shortest: the shortest duration to leave enough space for
//   events: the notes and rests, { start, duration, name, value, dotted, triplet, rest }. The
//     name is how it's written in the text
export function parseLine(beats, text) {
  let start = 0

  let events = text.split(" | ").flatMap((measure, idx) => {
    let events = measure.split(" ").map(name => {
      let event = { start, ...parseEvent(name) }
      start += event.duration
      return event
    })

    if (start != (idx + 1) * beats * BEAT) {
      throw new Error(`the measure doesn't have ${beats} beats: ${measure}`)
    }

    return events
  })

  return {
    text,
    beats,
    length: start,
    shortest: Math.min(...events.map(event => event.duration)),
    events,
  }
}

// Notes and rests that belong together, a line is made of them
function parsePattern(text) {
  let events = text.split(" ").map(parseEvent)

  return {
    text,
    names: events.map(event => event.name),
    beats: events.reduce((sum, event) => sum + event.duration, 0) / BEAT,
    shortest: Math.min(...events.map(event => event.duration)),
    startsWithRest: events[0].rest,
    endsWithRest: events[events.length - 1].rest,
  }
}

// once both are known, 4/4 comes up more often than 3/4
const ANY = [4, 4, 3]

export const RHYTHM_EXERCISES = ["rhythm", "notes"]

const HAND_NOTES = {
  right: { clef: "treble", notes: ["C5", "D5", "E5", "F5", "G5"] },
  left: { clef: "bass", notes: ["C4", "D4", "E4", "F4", "G4"] },
}

function buildLevels(definitions) {
  return definitions.map(([id, beats, texts], idx, all) => {
    let patterns = texts.map(parsePattern)
    let known = all.slice(0, idx).flatMap(([, , texts]) => texts).map(parsePattern)
    let shortest = Math.min(...known.concat(patterns).map(pattern => pattern.shortest))

    return { id, beats, patterns, known, shortest }
  })
}

// Every level adds a single new thing to the ones before. The ids are stored in the
// browser, don't change them. The texts for them are in st/locales
//
//   beats: how many a measure has, one of them is picked for every line
//   patterns: what's new
//   known: the patterns of the levels before
//   shortest: the shortest note, or rest, of the level
export const RHYTHM_LEVELS = buildLevels([
  ["quarter-notes", [4], ["4"]],
  ["half-notes", [4], ["2"]],
  ["whole-notes", [4], ["1"]],
  ["dotted-half-notes", [4], ["2."]],
  ["three-four", [3], []],
  ["quarter-rests", ANY, ["4r"]],
  // there are none in 3/4
  ["half-rests", [4], ["2r"]],
  ["whole-rests", [4], ["1r"]],
  ["eighth-notes", ANY, ["8 8"]],
  ["eighth-rests", ANY, ["8 8r", "8r 8"]],
  ["dotted-quarter-notes", ANY, ["4. 8"]],
  ["sixteenth-notes", ANY, ["16 16 16 16"]],
  ["eighths-and-sixteenths", ANY, ["8 16 16", "16 16 8"]],
  ["dotted-eighth-notes", ANY, ["8. 16"]],
  ["syncopation", ANY, ["8 4 8"]],
  ["triplets", ANY, ["8t 8t 8t"]],
])

// The same rhythms with five notes in C major, alternating between right and left hand
const NOTE_STAGES = buildLevels([
  ["quarter-notes", [4], ["4"]],
  ["half-whole", [4], ["2", "1"]],
  ["three-four", [3], ["2."]],
  ["rests", ANY, ["4r", "2r"]],
  ["eighth-notes", ANY, ["8 8"]],
  ["eighth-rests", ANY, ["8 8r", "8r 8"]],
  ["dotted-quarter-notes", ANY, ["4. 8"]],
])

export const RHYTHM_NOTE_LEVELS = NOTE_STAGES.flatMap(stage =>
  [["rh", "right"], ["lh", "left"]].map(([prefix, hand]) => ({
    ...stage,
    id: `${prefix}-${stage.id}`,
    hand,
    ...HAND_NOTES[hand],
  }))
)

// Attaches pitches and finger numbers to a line, notes: one for every non-rest event
export function withNotes(line, notes, hand) {
  let {clef, notes: range} = HAND_NOTES[hand]
  let fingers = fiveFingerFingering(hand)
  let idx = 0

  let events = line.events.map(event => {
    if (event.rest) { return event }

    let note = notes[idx++]
    let position = range.indexOf(note)
    return { ...event, note, finger: position >= 0 ? fingers[position] : undefined }
  })

  if (idx != notes.length) {
    throw new Error(`expected ${idx} notes, got ${notes.length}`)
  }

  return { ...line, clef, hand, events }
}

export function rhythmLevelName(level) {
  return t(`rhythm_level.${level.id}`)
}

// How many measures in a row have to be right for the next level, that's three lines. See
// st/level_progress
export const LEVEL_UP_COUNT = 12

// how often what's new is picked
const NEW_SHARE = 0.4

// How often known patterns come up compared to each other. The long ones leave little to
// play, and what's rare in music is rare here too
const WEIGHTS = {
  "4": 3, "2": 2, "2.": 1, "1": 0.4,
  "4r": 1, "2r": 0.5, "1r": 0.2,
  "8 8": 3, "8 8r": 0.5, "8r 8": 0.5, "4. 8": 1.5,
  "16 16 16 16": 1, "8 16 16": 1, "16 16 8": 1, "8. 16": 1, "8 4 8": 1,
}

// enough to always find a line that follows all rules, if there is one
const MAX_TRIES = 200

const generator = new MersenneTwister()

// if a pattern can start at a beat of the measure
function fits(pattern, beat, beats) {
  if (beat + pattern.beats > beats) {
    return false
  }

  // the middle of a 4/4 measure should be easy to see
  if (beats == 4 && pattern.beats == 2) {
    return beat != 1
  }

  // these are written as two quarter rests in 3/4
  return !(beats == 3 && pattern.text == "2r")
}

// returns the patterns of every measure
function randomMeasures(level, beats, random, eventWeight) {
  let measures = []
  // a pattern is as difficult as the most difficult part of it
  let difficulty = ({names}) => Math.max(...names.map(eventWeight))
  // a line starts with a note, and there's never a rest after another one. That would be
  // written as a longer one
  let afterRest = true

  for (let i = 0; i < MEASURE_COUNT; i++) {
    let measure = []

    for (let beat = 0; beat < beats; beat += measure[measure.length - 1].beats) {
      let isPossible = pattern => fits(pattern, beat, beats) &&
        !(afterRest && pattern.startsWithRest) &&
        // there has to be something to play at the end
        !(i == MEASURE_COUNT - 1 && pattern.text == "1r")

      let added = level.patterns.filter(isPossible)
      let known = level.known.filter(isPossible)

      let pattern = added.length && (!known.length || random() < NEW_SHARE) ?
        pickWeighted(added, difficulty, random) :
        pickWeighted(known, pattern => WEIGHTS[pattern.text] * difficulty(pattern), random)

      measure.push(pattern)
      afterRest = pattern.endsWithRest
    }

    measures.push(measure)
  }

  return measures
}

// Tonic triad tones are a bit more common as the first note
const START_WEIGHTS = [3, 1, 2, 1, 2]

function pickIndex(weights, random) {
  let rest = random() * weights.reduce((sum, weight) => sum + weight, 0)
  let idx = weights.findIndex(weight => (rest -= weight) < 0)
  return idx >= 0 ? idx : 0
}

// Mostly steps and small skips, so that a line plays like a short melody. Avoids large
// jumps on fast notes and repeating the same note more than twice
function randomMelody(line, notes, random) {
  let played = line.events.filter(event => !event.rest)
  let minDistinct = Math.min(4, played.length)
  let picked

  for (let tries = 0; tries < 20; tries++) {
    let indices = []

    played.forEach((event, idx) => {
      if (idx == 0) {
        indices.push(pickIndex(START_WEIGHTS, random))
        return
      }

      let prev = indices[idx - 1]
      let prevPrev = indices[idx - 2]
      let lastStep = prevPrev == null ? 0 : prev - prevPrev
      let isFast = event.value >= 8 || played[idx - 1].value >= 8

      let weights = notes.map((_, candidate) => {
        let step = candidate - prev
        let dist = Math.abs(step)

        if (dist == 0) { return prev == prevPrev ? 0 : 1.2 }
        if (dist == 1) {
          if (candidate == prevPrev) { return 2.5 }
          return Math.sign(step) == Math.sign(lastStep) ? 6.5 : 5
        }
        if (dist == 2) { return 2.2 }
        if (isFast) { return 0 }
        return dist == 3 ? 0.7 : 0.4
      })

      indices.push(pickIndex(weights, random))
    })

    picked = indices.map(idx => notes[idx])
    if (new Set(picked).size >= minDistinct) { break }
  }

  return picked
}

let lineNotes = line => line?.events.filter(event => !event.rest).map(({note}) => note).join(" ")

// A random line for a level, previous: the line before if there was one
// eventWeight: how often a kind of note or rest should come up compared to the others, by the
// name of the event
export function randomLine(level, previous, random=() => generator.random(), eventWeight=() => 1) {
  let beats = level.beats[Math.floor(random() * level.beats.length)]
  let hasNew = measure => measure.some(pattern => level.patterns.includes(pattern))
  let toText = measure => measure.map(({text}) => text).join(" ")

  // what's new comes up more than once, unless it takes an entire measure
  let newCount = level.patterns.length ? (level.patterns[0].beats < 4 ? 2 : 1) : 0
  let text

  for (let i = 0; i < MAX_TRIES; i++) {
    let measures = randomMeasures(level, beats, random, eventWeight)
    let texts = measures.map(toText)
    text = texts.join(" | ")

    if (measures.filter(hasNew).length >= newCount &&
      // no measure twice in a row. In the first level they are all the same
      texts.every((measure, idx) => measure != texts[idx - 1]) &&
      (level.hand || !(previous && previous.beats == beats && previous.text == text))
    ) {
      break
    }
  }

  // all lines of a level are drawn in the same size
  let line = { ...parseLine(beats, text), shortest: level.shortest }

  if (!level.hand) { return line }

  let notes
  for (let i = 0; i < 10; i++) {
    notes = randomMelody(line, level.notes, random)
    if (notes.join(" ") != lineNotes(previous)) { break }
  }

  return withNotes(line, notes, level.hand)
}

export function loadRhythmSettings() {
  let {exercise, level, notesLevel, bpm, showCounting, showCursor, showFingers, showDurationBars} = readConfig(CONFIG_NAME) || {}

  return {
    exercise: RHYTHM_EXERCISES.includes(exercise) ? exercise : RHYTHM_EXERCISES[0],
    level: RHYTHM_LEVELS.find(({id}) => id == level) || RHYTHM_LEVELS[0],
    notesLevel: RHYTHM_NOTE_LEVELS.find(({id}) => id == notesLevel) || RHYTHM_NOTE_LEVELS[0],
    bpm: typeof bpm == "number" ? Math.min(MAX_BPM, Math.max(MIN_BPM, bpm)) : DEFAULT_BPM,
    showCounting: showCounting !== false,
    showCursor: showCursor !== false, // the mark that moves along, only for playing
    showFingers: showFingers !== false,
    showDurationBars: showDurationBars === true,
  }
}

export function saveRhythmSettings({exercise, level, notesLevel, bpm, showCounting, showCursor, showFingers, showDurationBars}) {
  writeConfig(CONFIG_NAME, {
    exercise,
    level: level.id,
    notesLevel: notesLevel.id,
    bpm,
    showCounting,
    showCursor,
    showFingers,
    showDurationBars: Boolean(showDurationBars),
  })
}
