// Polyphonic timing and accuracy evaluation for Play-Along (Mitspielen),
// designed to match the semantics and <RhythmFeedback> summary of st/rhythm_timing.

import {parseNote} from "st/music"
import {getActiveTracks, getTrackMode, isTrackChecked} from "st/play_along_tracks"

export const PLAY_ALONG_TOLERANCE_MS = 100
export const MIN_NOTE_TOLERANCE_MS = 50
export const TOLERANCE_DURATION_SHARE = 0.4

export const MATCH_WINDOW_MS = 350
export const MAX_MATCH_WINDOW_BEATS = 0.65

export const WRONG_PITCH_WINDOW_MS = 200
export const MAX_WRONG_WINDOW_BEATS = 0.4

export const COUNT_IN_GRACE_BEATS = 0.35
export const MIN_HELD_BEATS = 2
export const RELEASED_EARLY_BEATS = 0.5

export const FINISH_GRACE_MS = 300
export const MAX_FINISH_GRACE_BEATS = 0.25

const EXACT_OFFSET_MS = 10

export function msPerBeatForBpm(bpm) {
  let clean = Number(bpm)
  if (!Number.isFinite(clean) || clean <= 0) {
    clean = 60
  }
  return 60000 / Math.max(10, clean)
}

export function noteToleranceMs(durationBeats, bpm) {
  let msPerBeat = msPerBeatForBpm(bpm)
  let durationMs = Math.max(0, Number(durationBeats) || 0) * msPerBeat
  if (durationMs <= 0) {
    return PLAY_ALONG_TOLERANCE_MS
  }
  return Math.min(
    PLAY_ALONG_TOLERANCE_MS,
    Math.max(MIN_NOTE_TOLERANCE_MS, TOLERANCE_DURATION_SHARE * durationMs)
  )
}

export function getMatchWindowBeats(bpm) {
  return Math.min(MAX_MATCH_WINDOW_BEATS, MATCH_WINDOW_MS / msPerBeatForBpm(bpm))
}

export function getWrongWindowBeats(bpm) {
  return Math.min(MAX_WRONG_WINDOW_BEATS, WRONG_PITCH_WINDOW_MS / msPerBeatForBpm(bpm))
}

export function getFinishGraceBeats(bpm) {
  return Math.min(MAX_FINISH_GRACE_BEATS, FINISH_GRACE_MS / msPerBeatForBpm(bpm))
}

export function resolveLatencyChannel(midiOutput) {
  return midiOutput && midiOutput.output ? midiOutput : null
}

// Records key presses & releases in beat space during a Play-Along run.
export class PlayAlongRecorder {
  constructor({ startBeat = 0, bpm = 60, latencyMs = 0 } = {}) {
    this.startBeat = startBeat
    this.bpm = bpm
    this.latencyMs = Number.isFinite(latencyMs) ? latencyMs : 0
    this.hits = []
    this.held = new Map() // pitch -> active hit
    this.maxBeat = startBeat
  }

  setBpm(bpm) {
    if (Number.isFinite(bpm) && bpm > 0) {
      this.bpm = bpm
    }
  }

  adjustBeat(rawBeat) {
    if (!this.latencyMs) {
      return rawBeat
    }
    return rawBeat - this.latencyMs / msPerBeatForBpm(this.bpm)
  }

  advanceBeat(beat) {
    if (Number.isFinite(beat) && beat > this.maxBeat) {
      this.maxBeat = beat
    }
  }

  press(note, rawBeat) {
    let pitch = parseNote(note)
    if (!Number.isFinite(pitch)) {
      return null
    }

    let beat = this.adjustBeat(rawBeat)
    if (beat < this.startBeat - COUNT_IN_GRACE_BEATS) {
      return null
    }

    this.release(note, rawBeat)

    let hit = {
      note,
      pitch,
      startBeat: beat,
      endBeat: Infinity,
    }
    this.hits.push(hit)
    this.held.set(pitch, hit)
    return hit
  }

  release(note, rawBeat) {
    let pitch = parseNote(note)
    let hit = this.held.get(pitch)
    if (!hit) {
      return
    }
    this.held.delete(pitch)
    hit.endBeat = Math.max(hit.startBeat, this.adjustBeat(rawBeat))
  }
}

// Extracts all notes from tracks currently in "practice" role within [startBeat, endBeat).
export function collectPracticeNotes(song, trackModes, startBeat = 0, endBeat = Infinity) {
  if (!song) {
    return []
  }

  let out = []
  let tracks = getActiveTracks(song)

  if (tracks.length > 0) {
    tracks.forEach((track, idx) => {
      if (!isTrackChecked(getTrackMode(trackModes, idx))) {
        return
      }
      for (let note of track) {
        let start = note.getStart()
        if (start >= startBeat - 1e-6 && start < endBeat - 1e-6) {
          out.push(note)
        }
      }
    })
  } else {
    for (let note of song) {
      let start = note.getStart()
      if (start >= startBeat - 1e-6 && start < endBeat - 1e-6) {
        out.push(note)
      }
    }
  }

  out.sort((a, b) => a.getStart() - b.getStart() || parseNote(a.note) - parseNote(b.note))
  return out
}

// Optimal monotonic 1D DP matching between chronological notes & hits of the same MIDI pitch.
function matchSamePitchBucket(notes, hits, maxWindowBeats) {
  let n = notes.length
  let m = hits.length
  let matched = new Array(n).fill(null)

  if (!n || !m) {
    return matched
  }

  let unmatchedPenalty = maxWindowBeats + 1e-4
  let stride = m + 1
  let dp = new Float64Array((n + 1) * stride)
  let choice = new Uint8Array((n + 1) * stride) // 1 = pair, 2 = skip note, 3 = skip hit

  for (let j = 1; j <= m; j++) {
    dp[j] = j * unmatchedPenalty
    choice[j] = 3
  }

  for (let i = 1; i <= n; i++) {
    let noteStart = notes[i - 1].getStart()
    let row = i * stride
    let prevRow = (i - 1) * stride

    dp[row] = i * unmatchedPenalty
    choice[row] = 2

    for (let j = 1; j <= m; j++) {
      let skipNoteCost = dp[prevRow + j] + unmatchedPenalty
      let skipHitCost = dp[row + j - 1] + unmatchedPenalty

      let bestCost = skipNoteCost
      let bestChoice = 2

      if (skipHitCost < bestCost) {
        bestCost = skipHitCost
        bestChoice = 3
      }

      let delta = Math.abs(hits[j - 1].startBeat - noteStart)
      if (delta <= maxWindowBeats) {
        let pairCost = dp[prevRow + j - 1] + delta
        if (pairCost <= bestCost) {
          bestCost = pairCost
          bestChoice = 1
        }
      }

      dp[row + j] = bestCost
      choice[row + j] = bestChoice
    }
  }

  let i = n
  let j = m
  while (i > 0 && j > 0) {
    let c = choice[i * stride + j]
    if (c === 1) {
      matched[i - 1] = hits[j - 1]
      i -= 1
      j -= 1
    } else if (c === 2) {
      i -= 1
    } else {
      j -= 1
    }
  }

  return matched
}

function average(values) {
  return values.reduce((sum, v) => sum + v, 0) / values.length
}

// Evaluates recorded hits against expected practice notes in [startBeat, endBeat).
// Output is directly compatible with <RhythmFeedback feedback={feedback} />.
export function judgePlayAlong(
  practiceNotes,
  rawHits,
  { bpm = 60, beatsPerMeasure = 4, startBeat = 0, endBeat = null } = {}
) {
  let notes = Array.isArray(practiceNotes) ? [...practiceNotes] : []
  notes.sort((a, b) => a.getStart() - b.getStart() || parseNote(a.note) - parseNote(b.note))

  let msPerBeat = msPerBeatForBpm(bpm)
  let maxMatchBeats = getMatchWindowBeats(bpm)
  let wrongWindowBeats = getWrongWindowBeats(bpm)

  let effectiveEnd = endBeat != null
    ? endBeat
    : (notes.length ? Math.max(...notes.map(n => n.getStop())) : startBeat)

  let hits = (rawHits || [])
    .filter(hit => hit && hit.startBeat >= startBeat - COUNT_IN_GRACE_BEATS)
    .sort((a, b) => a.startBeat - b.startBeat || a.pitch - b.pitch)

  let noteResults = {}
  let matchedNoteSet = new Set()
  let matchedHitSet = new Set()

  // Phase 1: exact-pitch matching per pitch bucket (handles simultaneous chords & two hands cleanly)
  let notesByPitch = new Map()
  for (let note of notes) {
    let pitch = parseNote(note.note)
    let bucket = notesByPitch.get(pitch)
    if (!bucket) {
      bucket = []
      notesByPitch.set(pitch, bucket)
    }
    bucket.push(note)
  }

  let hitsByPitch = new Map()
  for (let hit of hits) {
    let bucket = hitsByPitch.get(hit.pitch)
    if (!bucket) {
      bucket = []
      hitsByPitch.set(hit.pitch, bucket)
    }
    bucket.push(hit)
  }

  let closeOffsets = []

  for (let [pitch, pitchNotes] of notesByPitch.entries()) {
    let pitchHits = hitsByPitch.get(pitch)
    if (!pitchHits || !pitchHits.length) {
      continue
    }

    let matched = matchSamePitchBucket(pitchNotes, pitchHits, maxMatchBeats)
    pitchNotes.forEach((note, idx) => {
      let hit = matched[idx]
      if (!hit) {
        return
      }

      matchedNoteSet.add(note)
      matchedHitSet.add(hit)

      let offset = Math.round((hit.startBeat - note.getStart()) * msPerBeat)
      let tolerance = noteToleranceMs(note.duration, bpm)
      let result = Math.abs(offset) <= tolerance
        ? "right"
        : offset < 0
          ? "early"
          : "late"

      let isShort =
        note.duration >= MIN_HELD_BEATS &&
        hit.endBeat < note.getStop() - RELEASED_EARLY_BEATS

      noteResults[note.uid] = {
        result,
        offset,
        isShort,
      }

      if (Math.abs(offset) <= 2 * tolerance) {
        closeOffsets.push(offset)
      }
    })
  }

  // Phase 2: pair remaining unmatched notes & hits within tight time window as "wrong" pitch
  let unmatchedNotes = notes.filter(n => !matchedNoteSet.has(n))
  let unmatchedHits = hits.filter(
    h => !matchedHitSet.has(h) && h.startBeat <= effectiveEnd + wrongWindowBeats
  )

  if (unmatchedNotes.length && unmatchedHits.length) {
    let candidates = []
    for (let note of unmatchedNotes) {
      let notePitch = parseNote(note.note)
      let noteStart = note.getStart()
      for (let hit of unmatchedHits) {
        let deltaBeat = Math.abs(hit.startBeat - noteStart)
        if (deltaBeat <= wrongWindowBeats) {
          candidates.push({
            note,
            hit,
            deltaBeat,
            pitchDist: Math.abs(hit.pitch - notePitch),
          })
        }
      }
    }

    candidates.sort((a, b) => a.deltaBeat - b.deltaBeat || a.pitchDist - b.pitchDist)

    for (let cand of candidates) {
      if (matchedNoteSet.has(cand.note) || matchedHitSet.has(cand.hit)) {
        continue
      }
      matchedNoteSet.add(cand.note)
      matchedHitSet.add(cand.hit)

      let offset = Math.round((cand.hit.startBeat - cand.note.getStart()) * msPerBeat)
      noteResults[cand.note.uid] = {
        result: "wrong",
        offset,
        played: cand.hit.note,
        isShort: false,
      }
    }
  }

  // Phase 3: remaining unmatched notes are missed; remaining in-range hits are extra
  for (let note of notes) {
    if (!matchedNoteSet.has(note)) {
      noteResults[note.uid] = { result: "missed" }
    }
  }

  let extra = hits
    .filter(hit => !matchedHitSet.has(hit) && hit.startBeat < effectiveEnd)
    .map(hit => hit.startBeat)

  let entries = notes.map(n => noteResults[n.uid])
  let count = pred => entries.filter(pred).length

  let counts = {
    right: count(e => e.result === "right"),
    early: count(e => e.result === "early"),
    late: count(e => e.result === "late"),
    wrong: count(e => e.result === "wrong"),
    missed: count(e => e.result === "missed"),
    extra: extra.length,
    short: count(e => e.isShort),
    ringing: 0,
  }

  let measureBeats = Number.isFinite(beatsPerMeasure) && beatsPerMeasure > 0 ? beatsPerMeasure : 4
  let firstMeasure = Math.max(0, Math.floor(startBeat / measureBeats))
  let lastMeasure = Math.max(firstMeasure, Math.ceil(effectiveEnd / measureBeats) - 1)
  let measureCount = Math.max(1, lastMeasure - firstMeasure + 1)

  let mistakeMeasures = new Set()
  for (let note of notes) {
    if (noteResults[note.uid].result !== "right") {
      mistakeMeasures.add(Math.max(firstMeasure, Math.floor(note.getStart() / measureBeats)))
    }
  }
  for (let beat of extra) {
    mistakeMeasures.add(Math.max(firstMeasure, Math.floor(beat / measureBeats)))
  }

  let measures = Array.from(
    { length: measureCount },
    (_, idx) => !mistakeMeasures.has(firstMeasure + idx)
  )

  let totalNotes = notes.length
  let accuracy = totalNotes > 0 ? Math.round((counts.right / totalNotes) * 100) : null
  let isPerfect = totalNotes > 0 && counts.right === totalNotes && counts.extra === 0

  return {
    noteResults,
    extra,
    counts,
    tendency: closeOffsets.length ? Math.round(average(closeOffsets)) : null,
    measures,
    accuracy,
    totalNotes,
    playedCount: hits.length,
    isPerfect,
    range: { startBeat, endBeat: effectiveEnd },
  }
}

// Instant per-keypress live evaluation while the song is running.
export function evaluateLiveHit(practiceNotes, liveNoteResults, hit, bpm) {
  if (!hit || !practiceNotes || !practiceNotes.length) {
    return null
  }

  let msPerBeat = msPerBeatForBpm(bpm)
  let maxMatchBeats = getMatchWindowBeats(bpm)
  let wrongWindowBeats = getWrongWindowBeats(bpm)

  // 1. Prefer closest unjudged practice note of exact same pitch
  let bestSame = null
  let bestSameDelta = Infinity

  for (let note of practiceNotes) {
    if (liveNoteResults[note.uid]) {
      continue
    }
    let delta = Math.abs(hit.startBeat - note.getStart())
    if (delta > maxMatchBeats) {
      continue
    }
    if (parseNote(note.note) === hit.pitch && delta < bestSameDelta) {
      bestSame = note
      bestSameDelta = delta
    }
  }

  if (bestSame) {
    let offset = Math.round((hit.startBeat - bestSame.getStart()) * msPerBeat)
    let tolerance = noteToleranceMs(bestSame.duration, bpm)
    let result = Math.abs(offset) <= tolerance
      ? "right"
      : offset < 0
        ? "early"
        : "late"

    return {
      note: bestSame,
      entry: { result, offset },
    }
  }

  // 2. Otherwise check closest unjudged practice note within wrong-pitch window
  let bestWrong = null
  let bestWrongDelta = Infinity
  let bestWrongPitchDist = Infinity

  for (let note of practiceNotes) {
    if (liveNoteResults[note.uid]) {
      continue
    }
    let delta = Math.abs(hit.startBeat - note.getStart())
    if (delta > wrongWindowBeats) {
      continue
    }
    let pitchDist = Math.abs(hit.pitch - parseNote(note.note))
    if (
      delta < bestWrongDelta - 1e-6 ||
      (Math.abs(delta - bestWrongDelta) <= 1e-6 && pitchDist < bestWrongPitchDist)
    ) {
      bestWrong = note
      bestWrongDelta = delta
      bestWrongPitchDist = pitchDist
    }
  }

  if (bestWrong) {
    let offset = Math.round((hit.startBeat - bestWrong.getStart()) * msPerBeat)
    return {
      note: bestWrong,
      entry: {
        result: "wrong",
        offset,
        played: hit.note,
      },
    }
  }

  return null
}

// Finds unjudged practice notes whose matching window the playhead has already passed.
export function collectNewlyMissedNotes(practiceNotes, liveNoteResults, currentBeat, bpm) {
  if (!practiceNotes || !practiceNotes.length) {
    return []
  }

  let threshold = currentBeat - getMatchWindowBeats(bpm)
  let missed = []

  for (let note of practiceNotes) {
    if (note.getStart() >= threshold) {
      break
    }
    if (!liveNoteResults[note.uid]) {
      missed.push(note)
    }
  }

  return missed
}

// Formats a concise human-readable tooltip for a judged note (used by BarNotes & NotationNotes).
export function formatNoteResultTooltip(noteLabel, entry, t) {
  if (!entry || !entry.result) {
    return noteLabel
  }

  let details = ""
  if (entry.result === "right") {
    let absMs = entry.offset != null ? Math.abs(entry.offset) : 0
    if (absMs < EXACT_OFFSET_MS) {
      details = t("play.note_tooltip.exact")
    } else {
      let sign = entry.offset > 0 ? `+${entry.offset}` : `${entry.offset}`
      details = t("play.note_tooltip.right_ms", { ms: sign })
    }
  } else if (entry.result === "early") {
    details = t("play.note_tooltip.early", { ms: Math.abs(entry.offset || 0) })
  } else if (entry.result === "late") {
    details = t("play.note_tooltip.late", { ms: Math.abs(entry.offset || 0) })
  } else if (entry.result === "wrong") {
    details = entry.played
      ? t("play.note_tooltip.wrong_played", { note: entry.played })
      : t("play.note_tooltip.wrong")
  } else if (entry.result === "missed") {
    details = t("play.note_tooltip.missed")
  }

  let parts = [noteLabel]
  if (details) {
    parts.push(details)
  }
  if (entry.isShort) {
    parts.push(t("play.note_tooltip.short"))
  }
  return parts.join(" · ")
}
