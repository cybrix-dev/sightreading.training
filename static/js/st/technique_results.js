// Remembers the last 20 evaluations per finger (L5..L1, R1..R5) and per exercise in the
// browser so future adaptive practice (Step 15) can target weak fingers and drills.

import {readConfig, writeConfig} from "st/config"

const CONFIG_NAME = "technique:results"

// keep only the most recent runs so older weaknesses don't linger forever
export const RESULT_COUNT = 20

const FINGER_KEY = /^[LR][1-5]$/
const EXERCISE_KEY = /^[a-z0-9-]+$/

let isObject = value => !!value && typeof value == "object" && !Array.isArray(value)
let isFiniteNumber = value => typeof value == "number" && Number.isFinite(value)
let nullableNumber = value => value == null || isFiniteNumber(value)
let round2 = value => Math.round(value * 100) / 100

function sanitizeFingerEntry(entry) {
  if (!isObject(entry)) { return null }
  if (!isFiniteNumber(entry.hitRate) || entry.hitRate < 0 || entry.hitRate > 1) { return null }
  if (!nullableNumber(entry.avgOffsetMs) || !nullableNumber(entry.spreadMs) || !nullableNumber(entry.velocityRatio)) {
    return null
  }

  return {
    hitRate: round2(entry.hitRate),
    avgOffsetMs: entry.avgOffsetMs == null ? null : Math.round(entry.avgOffsetMs),
    spreadMs: entry.spreadMs == null ? null : Math.round(entry.spreadMs),
    velocityRatio: entry.velocityRatio == null ? null : Math.round(entry.velocityRatio),
  }
}

function sanitizeExerciseEntry(entry) {
  if (!isObject(entry)) { return null }
  if (typeof entry.clean != "boolean") { return null }
  if (!isFiniteNumber(entry.hitRate) || entry.hitRate < 0 || entry.hitRate > 1) { return null }
  if (!nullableNumber(entry.spreadMs) || !nullableNumber(entry.handSyncMs) || !isFiniteNumber(entry.bpm)) {
    return null
  }

  return {
    clean: entry.clean,
    hitRate: round2(entry.hitRate),
    spreadMs: entry.spreadMs == null ? null : Math.round(entry.spreadMs),
    handSyncMs: entry.handSyncMs == null ? null : Math.round(entry.handSyncMs),
    bpm: Math.round(entry.bpm),
  }
}

function sanitizeMap(raw, keyPattern, sanitizeEntry) {
  if (!isObject(raw)) { return {} }

  let clean = {}
  for (let [key, list] of Object.entries(raw)) {
    if (!keyPattern.test(key) || !Array.isArray(list)) { continue }
    let entries = list.map(sanitizeEntry).filter(Boolean).slice(-RESULT_COUNT)
    if (entries.length) {
      clean[key] = entries
    }
  }
  return clean
}

let average = values => values.reduce((sum, value) => sum + value, 0) / values.length

export default class TechniqueResults {
  constructor() {
    let saved = readConfig(CONFIG_NAME)
    this.fingers = sanitizeMap(saved?.fingers, FINGER_KEY, sanitizeFingerEntry)
    this.exercises = sanitizeMap(saved?.exercises, EXERCISE_KEY, sanitizeExerciseEntry)
  }

  // Stores one judged run from judgeTechnique in st/technique_timing.
  // Ignores runs where no keys were pressed at all so abandoned runs don't skew history.
  add(exercise, feedback, bpm) {
    if (!feedback || feedback.playedCount == 0) { return }

    for (let finger of feedback.fingers) {
      if (!FINGER_KEY.test(finger.key) || finger.total <= 0) { continue }
      let entry = sanitizeFingerEntry({
        hitRate: finger.hitRate,
        avgOffsetMs: finger.avgOffsetMs,
        spreadMs: finger.spreadMs,
        velocityRatio: finger.velocityRatio,
      })
      if (!entry) { continue }
      this.fingers[finger.key] = [...(this.fingers[finger.key] || []), entry].slice(-RESULT_COUNT)
    }

    if (exercise?.id && EXERCISE_KEY.test(exercise.id)) {
      let entry = sanitizeExerciseEntry({
        clean: !!feedback.isClean,
        hitRate: feedback.hitRate,
        spreadMs: feedback.overallSpreadMs,
        handSyncMs: feedback.handSync ? feedback.handSync.avgGapMs : null,
        bpm,
      })
      if (entry) {
        this.exercises[exercise.id] = [...(this.exercises[exercise.id] || []), entry].slice(-RESULT_COUNT)
      }
    }

    writeConfig(CONFIG_NAME, {
      fingers: this.fingers,
      exercises: this.exercises,
    })
  }

  fingerSummary(key) {
    let list = this.fingers[key]
    if (!list || !list.length) { return null }

    let offsets = list.map(e => e.avgOffsetMs).filter(v => v != null)
    let spreads = list.map(e => e.spreadMs).filter(v => v != null)
    let velocities = list.map(e => e.velocityRatio).filter(v => v != null)

    return {
      key,
      runs: list.length,
      avgHitRate: round2(average(list.map(e => e.hitRate))),
      avgOffsetMs: offsets.length ? Math.round(average(offsets)) : null,
      avgSpreadMs: spreads.length ? Math.round(average(spreads)) : null,
      avgVelocityRatio: velocities.length ? Math.round(average(velocities)) : null,
    }
  }

  // Ranks recorded fingers from weakest to strongest for future adaptive practice (Step 15)
  weakestFingers(limit = 3) {
    let weakness = summary => {
      let accuracyPenalty = (1 - summary.avgHitRate) * 100
      let spreadPenalty = (summary.avgSpreadMs || 0) * 0.4
      let velocityPenalty = summary.avgVelocityRatio != null ?
        Math.abs(summary.avgVelocityRatio - 100) * 0.35 : 0
      return accuracyPenalty + spreadPenalty + velocityPenalty
    }

    return Object.keys(this.fingers)
      .map(key => this.fingerSummary(key))
      .filter(Boolean)
      .sort((a, b) => weakness(b) - weakness(a))
      .slice(0, limit)
  }

  exerciseSummary(id) {
    let list = this.exercises[id]
    if (!list || !list.length) { return null }

    let cleanRuns = list.filter(e => e.clean)
    return {
      id,
      runs: list.length,
      cleanRuns: cleanRuns.length,
      bestBpm: cleanRuns.length ? Math.max(...cleanRuns.map(e => e.bpm)) : null,
      lastClean: list[list.length - 1].clean,
    }
  }
}
