// Stage ladder and continuous measure generator for the adaptive Note Run mode.
// All generated measures are 4/4 (4 beats) and return SongNote instances plus
// explicit rest descriptors so StaffSongNotes / NotationNotes can render both.

import MersenneTwister from "mersennetwister"

import {SongNote} from "st/song_note_list"
import {parseNote, noteName, MIDDLE_C_PITCH} from "st/music"
import {t} from "st/i18n"

export const BEATS_PER_MEASURE = 4
export const NOTE_RUN_TRACKS = ["right", "left", "both"]
export const MAX_BASE_STAGE = 12
export const MAX_OVERDRIVE_BPM = 240
export const OVERDRIVE_BPM_STEP = 6

const defaultRng = new MersenneTwister()

const EVENT_RE = /^(1|2|4|8|16)(\.?)(r?)$/

function parsePatternEvent(token) {
  let match = EVENT_RE.exec(token)
  if (!match) {
    throw new Error(`Invalid note run rhythm token: ${token}`)
  }
  let value = Number(match[1])
  let dotted = Boolean(match[2])
  let rest = Boolean(match[3])
  let duration = 4 / value
  if (dotted) {
    duration *= 1.5
  }
  return { token, value, dotted, rest, duration }
}

function parsePattern(text, weight = 1) {
  let events = text.split(" ").map(parsePatternEvent)
  let beats = events.reduce((sum, e) => sum + e.duration, 0)
  return {
    text,
    weight,
    beats,
    events,
    startsWithRest: events[0].rest,
    endsWithRest: events[events.length - 1].rest,
    isFast: events.some(e => e.value >= 8 && !e.rest),
  }
}

const PATTERN_CATALOG = {
  "4": parsePattern("4", 3.0),
  "2": parsePattern("2", 2.0),
  "1": parsePattern("1", 0.5),
  "4r": parsePattern("4r", 1.1),
  "2r": parsePattern("2r", 0.55),
  "8 8": parsePattern("8 8", 2.6),
  "4. 8": parsePattern("4. 8", 1.5),
  "8 8r": parsePattern("8 8r", 0.85),
  "8r 8": parsePattern("8r 8", 0.85),
  "8 4 8": parsePattern("8 4 8", 1.15),
  "16 16 16 16": parsePattern("16 16 16 16", 1.0),
  "8 16 16": parsePattern("8 16 16", 1.05),
  "16 16 8": parsePattern("16 16 8", 1.05),
  "8. 16": parsePattern("8. 16", 0.9),
}

// White-key C-major note lists for clean diatonic reading
const WHITE_KEYS_DESC = {
  // Middle C is C5 (MIDI 60) in st/music
  rightFive: ["C5", "D5", "E5", "F5", "G5"],
  rightOctave: ["C5", "D5", "E5", "F5", "G5", "A5", "B5", "C6"],
  rightWideSolo: ["A4", "B4", "C5", "D5", "E5", "F5", "G5", "A5", "B5", "C6", "D6"],
  rightWideGrand: ["C5", "D5", "E5", "F5", "G5", "A5", "B5", "C6", "D6", "E6"],
  rightFullSolo: ["A4", "B4", "C5", "D5", "E5", "F5", "G5", "A5", "B5", "C6", "D6", "E6"],
  rightFullGrand: ["C5", "D5", "E5", "F5", "G5", "A5", "B5", "C6", "D6", "E6"],

  leftFive: ["C4", "D4", "E4", "F4", "G4"],
  leftOctave: ["G3", "A3", "B3", "C4", "D4", "E4", "F4", "G4", "A4"],
  leftWide: ["F3", "G3", "A3", "B3", "C4", "D4", "E4", "F4", "G4", "A4", "B4"],
  leftFull: ["E3", "F3", "G3", "A3", "B3", "C4", "D4", "E4", "F4", "G4", "A4", "B4"],
}

// Musical accidentals (semitone offsets from C) allowed at accidental-enabled stages
const MUSICAL_ACCIDENTALS = [
  { letter: "F", accidental: "#", semitone: 6 },
  { letter: "B", accidental: "b", semitone: 10 },
  { letter: "C", accidental: "#", semitone: 1 },
  { letter: "E", accidental: "b", semitone: 3 },
  { letter: "G", accidental: "#", semitone: 8 },
]

// 12 curated musical complexity stages. Notice the sawtooth tempo curve:
// when a new rhythmic or harmonic concept enters (e.g. stage 3 eighths, stage 5 dotted,
// stage 8 intervals, stage 10 sixteenths), baseBpm eases slightly so the new skill is fair.
export const NOTE_RUN_STAGES = [
  {
    stage: 1,
    id: "quarters-half",
    patterns: ["4", "2"],
    featured: ["4", "2"],
    range: "five",
    accidentalRate: 0,
    chordRate: 0,
    maxChordSize: 1,
    bothMode: "alternate",
    baseBpm: 60,
    maxBpm: 76,
    bpmStep: 8,
  },
  {
    stage: 2,
    id: "rests-whole",
    patterns: ["4", "2", "1", "4r", "2r"],
    featured: ["4r", "2r", "1"],
    range: "five",
    accidentalRate: 0,
    chordRate: 0,
    maxChordSize: 1,
    bothMode: "alternate",
    baseBpm: 64,
    maxBpm: 80,
    bpmStep: 8,
  },
  {
    stage: 3,
    id: "eighth-notes",
    patterns: ["4", "2", "4r", "8 8"],
    featured: ["8 8"],
    range: "five",
    accidentalRate: 0,
    chordRate: 0,
    maxChordSize: 1,
    bothMode: "accompany_simple",
    baseBpm: 60,
    maxBpm: 76,
    bpmStep: 8,
  },
  {
    stage: 4,
    id: "octave-range",
    patterns: ["4", "2", "4r", "2r", "8 8"],
    featured: ["8 8", "4"],
    range: "octave",
    accidentalRate: 0,
    chordRate: 0,
    maxChordSize: 1,
    bothMode: "accompany_simple",
    baseBpm: 66,
    maxBpm: 82,
    bpmStep: 8,
  },
  {
    stage: 5,
    id: "dotted-quarters",
    patterns: ["4", "2", "4r", "8 8", "4. 8"],
    featured: ["4. 8"],
    range: "octave",
    accidentalRate: 0,
    chordRate: 0,
    maxChordSize: 1,
    bothMode: "accompany_moving",
    baseBpm: 64,
    maxBpm: 80,
    bpmStep: 8,
  },
  {
    stage: 6,
    id: "eighth-rests",
    patterns: ["4", "2", "4r", "8 8", "4. 8", "8 8r", "8r 8"],
    featured: ["8 8r", "8r 8"],
    range: "wide",
    accidentalRate: 0,
    chordRate: 0,
    maxChordSize: 1,
    bothMode: "accompany_moving",
    baseBpm: 68,
    maxBpm: 84,
    bpmStep: 8,
  },
  {
    stage: 7,
    id: "accidentals",
    patterns: ["4", "2", "4r", "8 8", "4. 8", "8 8r", "8r 8"],
    featured: ["4", "8 8"],
    range: "wide",
    accidentalRate: 0.24,
    chordRate: 0,
    maxChordSize: 1,
    bothMode: "accompany_moving",
    baseBpm: 68,
    maxBpm: 84,
    bpmStep: 8,
  },
  {
    stage: 8,
    id: "intervals-chords",
    patterns: ["4", "2", "4r", "8 8", "4. 8"],
    featured: ["4", "2"],
    range: "wide",
    accidentalRate: 0.16,
    chordRate: 0.35,
    maxChordSize: 2,
    bothMode: "independent",
    baseBpm: 66,
    maxBpm: 82,
    bpmStep: 8,
  },
  {
    stage: 9,
    id: "syncopation",
    patterns: ["4", "2", "4r", "8 8", "4. 8", "8 8r", "8r 8", "8 4 8"],
    featured: ["8 4 8"],
    range: "full",
    accidentalRate: 0.22,
    chordRate: 0.22,
    maxChordSize: 2,
    bothMode: "independent",
    baseBpm: 72,
    maxBpm: 88,
    bpmStep: 8,
  },
  {
    stage: 10,
    id: "sixteenth-notes",
    patterns: ["4", "2", "4r", "8 8", "16 16 16 16", "8 16 16", "16 16 8"],
    featured: ["16 16 16 16", "8 16 16", "16 16 8"],
    range: "full",
    accidentalRate: 0.18,
    chordRate: 0.15,
    maxChordSize: 2,
    bothMode: "accompany_moving",
    baseBpm: 64,
    maxBpm: 80,
    bpmStep: 8,
  },
  {
    stage: 11,
    id: "triads-and-motion",
    patterns: ["4", "2", "4r", "8 8", "4. 8", "8 4 8", "8 16 16", "16 16 8"],
    featured: ["4", "2", "8 16 16"],
    range: "full",
    accidentalRate: 0.24,
    chordRate: 0.38,
    maxChordSize: 3,
    bothMode: "independent",
    baseBpm: 74,
    maxBpm: 90,
    bpmStep: 8,
  },
  {
    stage: 12,
    id: "virtuoso",
    patterns: ["4", "2", "4r", "8 8", "4. 8", "8 8r", "8r 8", "8 4 8", "16 16 16 16", "8 16 16", "16 16 8", "8. 16"],
    featured: ["8. 16", "8 4 8", "16 16 16 16"],
    range: "full",
    accidentalRate: 0.28,
    chordRate: 0.32,
    maxChordSize: 3,
    bothMode: "independent",
    baseBpm: 84,
    maxBpm: 104,
    bpmStep: 10,
  },
]

export function getStageSpec(stageNumber) {
  let stage = Math.max(1, Math.floor(Number(stageNumber) || 1))
  if (stage <= MAX_BASE_STAGE) {
    return NOTE_RUN_STAGES[stage - 1]
  }
  let overdriveLevel = stage - MAX_BASE_STAGE
  let base = NOTE_RUN_STAGES[MAX_BASE_STAGE - 1]
  let baseBpm = Math.min(MAX_OVERDRIVE_BPM, 108 + (overdriveLevel - 1) * 8)
  let maxBpm = Math.min(MAX_OVERDRIVE_BPM, baseBpm + 16)
  return {
    ...base,
    stage,
    id: "overdrive",
    overdriveLevel,
    baseBpm,
    maxBpm,
    bpmStep: OVERDRIVE_BPM_STEP,
  }
}

export function stageLabel(stageNumber) {
  let spec = getStageSpec(stageNumber)
  if (spec.id === "overdrive") {
    return t("note_run.stage.overdrive", { level: spec.overdriveLevel })
  }
  return t(`note_run.stage.${spec.id}`)
}

export function getHandScaleNotes(hand, rangeKey, isGrand = false) {
  if (hand === "left") {
    if (rangeKey === "five") return WHITE_KEYS_DESC.leftFive
    if (rangeKey === "octave") return WHITE_KEYS_DESC.leftOctave
    if (rangeKey === "wide") return WHITE_KEYS_DESC.leftWide
    return WHITE_KEYS_DESC.leftFull
  }
  if (rangeKey === "five") return WHITE_KEYS_DESC.rightFive
  if (rangeKey === "octave") return WHITE_KEYS_DESC.rightOctave
  if (rangeKey === "wide") {
    return isGrand ? WHITE_KEYS_DESC.rightWideGrand : WHITE_KEYS_DESC.rightWideSolo
  }
  return isGrand ? WHITE_KEYS_DESC.rightFullGrand : WHITE_KEYS_DESC.rightFullSolo
}

export function keyboardRangeForTrack(track) {
  if (track === "right") {
    return { lower: "A4", upper: "E6", computerKeysRoot: "C5" }
  }
  if (track === "left") {
    return { lower: "E3", upper: "C5", computerKeysRoot: "C4" }
  }
  return { lower: "E3", upper: "E6", computerKeysRoot: "C5" }
}

function patternFits(pattern, beat, beatsPerMeasure) {
  if (beat + pattern.beats > beatsPerMeasure + 1e-6) {
    return false
  }
  // Avoid straddling the middle of a 4/4 measure with a 2-beat pattern on beat 1
  if (beatsPerMeasure === 4 && Math.abs(pattern.beats - 2) < 1e-6 && Math.abs(beat - 1) < 1e-6) {
    return false
  }
  return true
}

function pickWeighted(items, weightFn, random) {
  let total = items.reduce((sum, item) => sum + Math.max(0, weightFn(item)), 0)
  if (total <= 0) {
    return items[0]
  }
  let r = random() * total
  for (let item of items) {
    r -= Math.max(0, weightFn(item))
    if (r < 0) {
      return item
    }
  }
  return items[items.length - 1]
}

// Build one 4-beat rhythmic sequence of events ({ offset, value, dotted, rest, duration })
function buildRhythmSequence(patternNames, featuredNames, random, { allowAllRest = false } = {}) {
  let pool = patternNames.map(name => PATTERN_CATALOG[name]).filter(Boolean)
  let featuredSet = new Set(featuredNames || [])

  for (let attempt = 0; attempt < 24; attempt++) {
    let beat = 0
    let afterRest = true
    let chosen = []

    while (beat < BEATS_PER_MEASURE - 1e-6) {
      let candidates = pool.filter(
        p => patternFits(p, beat, BEATS_PER_MEASURE) && !(afterRest && p.startsWithRest)
      )
      if (!candidates.length) {
        candidates = [PATTERN_CATALOG["4"]]
      }

      let pick = pickWeighted(
        candidates,
        p => (featuredSet.has(p.text) ? p.weight * 1.45 : p.weight),
        random
      )
      chosen.push(pick)
      beat += pick.beats
      afterRest = pick.endsWithRest
    }

    let events = []
    let cursor = 0
    for (let p of chosen) {
      for (let ev of p.events) {
        events.push({
          offset: cursor,
          value: ev.value,
          dotted: ev.dotted,
          rest: ev.rest,
          duration: ev.duration,
        })
        cursor += ev.duration
      }
    }

    let hasNote = events.some(e => !e.rest)
    if (hasNote || allowAllRest) {
      return events
    }
  }

  // Safe fallback: 4 quarter notes
  return [0, 1, 2, 3].map(offset => ({
    offset,
    value: 4,
    dotted: false,
    rest: false,
    duration: 1,
  }))
}

function maybeApplyAccidental(diatonicNote, accidentalRate, minPitch, maxPitch, random) {
  if (!accidentalRate || random() >= accidentalRate) {
    return diatonicNote
  }

  let basePitch = parseNote(diatonicNote)
  let match = /^([A-G])(\d+)$/.exec(diatonicNote)
  if (!match) {
    return diatonicNote
  }
  let [, letter, octaveStr] = match
  let octave = Number(octaveStr)

  let options = MUSICAL_ACCIDENTALS.filter(a => a.letter === letter)
  if (!options.length) {
    return diatonicNote
  }
  let picked = options[Math.floor(random() * options.length)]
  let candidate = `${picked.letter}${picked.accidental}${octave}`
  let pitch = parseNote(candidate)
  if (pitch < minPitch || pitch > maxPitch || pitch === basePitch) {
    return diatonicNote
  }
  return candidate
}

function pickNextScaleIndex(scaleNotes, prevIdx, prevPrevIdx, isFast, random) {
  let n = scaleNotes.length
  if (prevIdx == null || prevIdx < 0 || prevIdx >= n) {
    // Prefer tonic / triad tones (0, 2, 4) to start phrases
    let starts = [0, 2, 4].filter(i => i < n)
    return starts[Math.floor(random() * starts.length)] ?? 0
  }

  let lastStep = prevPrevIdx == null ? 0 : prevIdx - prevPrevIdx
  let indices = Array.from({ length: n }, (_, i) => i)

  return pickWeighted(
    indices,
    candidate => {
      let step = candidate - prevIdx
      let dist = Math.abs(step)
      if (dist === 0) {
        return prevIdx === prevPrevIdx ? 0 : isFast ? 0.5 : 1.1
      }
      if (dist === 1) {
        if (candidate === prevPrevIdx) return 2.4
        return Math.sign(step) === Math.sign(lastStep) ? 6.5 : 5.0
      }
      if (dist === 2) {
        return isFast ? 1.4 : 2.6
      }
      if (isFast) {
        return 0
      }
      if (dist === 3) return 1.1
      if (dist === 4) return 0.65
      return dist <= 5 ? 0.25 : 0
    },
    random
  )
}

function buildChordNotes(scaleNotes, rootIdx, chordSize, minPitch, maxPitch) {
  let result = [scaleNotes[rootIdx]]
  let offsets = chordSize >= 3 ? [2, 4] : [2]
  // If root is near top of scale, build chord downward instead so it stays inside the staff range
  let buildDown = rootIdx + offsets[offsets.length - 1] >= scaleNotes.length

  for (let step of offsets) {
    let idx = buildDown ? rootIdx - step : rootIdx + step
    if (idx >= 0 && idx < scaleNotes.length) {
      let candidate = scaleNotes[idx]
      let p = parseNote(candidate)
      if (p >= minPitch && p <= maxPitch) {
        result.push(candidate)
      }
    }
  }

  return result
}

function realizeVoice({
  events,
  scaleNotes,
  startBeat,
  staff,
  spec,
  prevIdx,
  prevPrevIdx,
  allowChords,
  minPitch,
  maxPitch,
  random,
}) {
  let notes = []
  let rests = []
  let curPrev = prevIdx
  let curPrevPrev = prevPrevIdx
  let prevValue = 4

  for (let ev of events) {
    let beat = startBeat + ev.offset
    if (ev.rest) {
      rests.push({
        start: beat,
        duration: ev.duration,
        value: ev.value,
        dotted: ev.dotted,
        staff,
      })
      continue
    }

    let isFast = ev.value >= 8 || prevValue >= 8
    let nextIdx = pickNextScaleIndex(scaleNotes, curPrev, curPrevPrev, isFast, random)
    curPrevPrev = curPrev
    curPrev = nextIdx
    prevValue = ev.value

    let canChord =
      allowChords &&
      spec.chordRate > 0 &&
      spec.maxChordSize > 1 &&
      ev.value <= 4 &&
      !ev.dotted &&
      random() < spec.chordRate

    if (canChord) {
      let size = spec.maxChordSize >= 3 && random() < 0.45 ? 3 : 2
      let chord = buildChordNotes(scaleNotes, nextIdx, size, minPitch, maxPitch)
      for (let n of chord) {
        notes.push(new SongNote(n, beat, ev.duration))
      }
    } else {
      let spelled = maybeApplyAccidental(
        scaleNotes[nextIdx],
        isFast ? spec.accidentalRate * 0.4 : spec.accidentalRate,
        minPitch,
        maxPitch,
        random
      )
      notes.push(new SongNote(spelled, beat, ev.duration))
    }
  }

  return {
    notes,
    rests,
    prevIdx: curPrev,
    prevPrevIdx: curPrevPrev,
  }
}

// Generate a single 4/4 measure for the given track & stage.
// prevState maintains melodic continuity across barlines: { rightIdx, rightPrevIdx, leftIdx, leftPrevIdx }.
export function generateRunMeasure({
  track = "right",
  stage = 1,
  measureIndex = 0,
  startBeat = measureIndex * BEATS_PER_MEASURE,
  bpmTarget = null,
  prevState = {},
  random = () => defaultRng.random(),
} = {}) {
  let spec = getStageSpec(stage)
  let effectiveBpm = bpmTarget != null ? bpmTarget : spec.baseBpm
  let notes = []
  let rests = []
  let nextPrevState = { ...prevState }

  if (track === "right" || track === "left") {
    let staff = track === "right" ? "treble" : "bass"
    let scaleNotes = getHandScaleNotes(track, spec.range, false)
    let minPitch = parseNote(scaleNotes[0])
    let maxPitch = parseNote(scaleNotes[scaleNotes.length - 1])
    let events = buildRhythmSequence(spec.patterns, spec.featured, random)

    let voice = realizeVoice({
      events,
      scaleNotes,
      startBeat,
      staff,
      spec,
      prevIdx: track === "right" ? prevState.rightIdx : prevState.leftIdx,
      prevPrevIdx: track === "right" ? prevState.rightPrevIdx : prevState.leftPrevIdx,
      allowChords: true,
      minPitch,
      maxPitch,
      random,
    })

    notes = voice.notes
    rests = voice.rests
    if (track === "right") {
      nextPrevState.rightIdx = voice.prevIdx
      nextPrevState.rightPrevIdx = voice.prevPrevIdx
    } else {
      nextPrevState.leftIdx = voice.prevIdx
      nextPrevState.leftPrevIdx = voice.prevPrevIdx
    }
  } else {
    // track === "both" (GrandStaff): enforce RH >= C5 (60) and LH <= B4 (59)
    let rhScale = getHandScaleNotes("right", spec.range, true)
    let lhScale = getHandScaleNotes("left", spec.range, true)
    let rhMin = MIDDLE_C_PITCH
    let rhMax = parseNote(rhScale[rhScale.length - 1])
    let lhMin = parseNote(lhScale[0])
    let lhMax = MIDDLE_C_PITCH - 1

    let rhEvents
    let lhEvents
    let rhChords = false
    let lhChords = false

    if (spec.bothMode === "alternate") {
      // Alternate hands cleanly across measures (even = RH plays / LH rests, odd = LH plays / RH rests)
      let rhActive = measureIndex % 2 === 0
      if (rhActive) {
        rhEvents = buildRhythmSequence(spec.patterns, spec.featured, random)
        lhEvents = [{ offset: 0, value: 1, dotted: false, rest: true, duration: 4 }]
      } else {
        rhEvents = [{ offset: 0, value: 1, dotted: false, rest: true, duration: 4 }]
        lhEvents = buildRhythmSequence(spec.patterns, spec.featured, random)
      }
    } else if (spec.bothMode === "accompany_simple") {
      // Active right-hand melody over steady left-hand whole/half accompaniment
      rhEvents = buildRhythmSequence(spec.patterns, spec.featured, random)
      lhEvents = buildRhythmSequence(["2", "1"], ["2"], random)
    } else if (spec.bothMode === "accompany_moving") {
      // Melodic right hand + quarter/half left hand
      rhEvents = buildRhythmSequence(spec.patterns, spec.featured, random)
      lhEvents = buildRhythmSequence(["4", "2", "4r"], ["4", "2"], random)
    } else {
      // Independent two-hand play with harmonies on strong beats
      rhEvents = buildRhythmSequence(spec.patterns, spec.featured, random)
      lhEvents = buildRhythmSequence(
        spec.patterns.filter(p => !p.includes("16")),
        ["4", "2", "8 8"],
        random
      )
      rhChords = true
      lhChords = spec.stage >= 11
    }

    let rhVoice = realizeVoice({
      events: rhEvents,
      scaleNotes: rhScale,
      startBeat,
      staff: "treble",
      spec,
      prevIdx: prevState.rightIdx,
      prevPrevIdx: prevState.rightPrevIdx,
      allowChords: rhChords,
      minPitch: rhMin,
      maxPitch: rhMax,
      random,
    })

    let lhVoice = realizeVoice({
      events: lhEvents,
      scaleNotes: lhScale,
      startBeat,
      staff: "bass",
      spec,
      prevIdx: prevState.leftIdx,
      prevPrevIdx: prevState.leftPrevIdx,
      allowChords: lhChords,
      minPitch: lhMin,
      maxPitch: lhMax,
      random,
    })

    notes = [...rhVoice.notes, ...lhVoice.notes].sort(
      (a, b) => a.getStart() - b.getStart() || parseNote(a.note) - parseNote(b.note)
    )
    rests = [...rhVoice.rests, ...lhVoice.rests]
    nextPrevState.rightIdx = rhVoice.prevIdx
    nextPrevState.rightPrevIdx = rhVoice.prevPrevIdx
    nextPrevState.leftIdx = lhVoice.prevIdx
    nextPrevState.leftPrevIdx = lhVoice.prevPrevIdx
  }

  return {
    measureIndex,
    startBeat,
    endBeat: startBeat + BEATS_PER_MEASURE,
    stage: spec.stage,
    bpmTarget: effectiveBpm,
    notes,
    rests,
    nextPrevState,
  }
}

// Helper for unit testing / external display
export function stageSummaryRange(track, stageNumber) {
  let spec = getStageSpec(stageNumber)
  if (track === "both") {
    let lh = getHandScaleNotes("left", spec.range, true)
    let rh = getHandScaleNotes("right", spec.range, true)
    return [lh[0], rh[rh.length - 1]]
  }
  let scale = getHandScaleNotes(track, spec.range, false)
  return [scale[0], scale[scale.length - 1]]
}

export {noteName}
