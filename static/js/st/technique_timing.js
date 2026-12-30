// Evaluates piano technique play-along runs per hand and per finger:
//   - Separate DP hit matching per hand on two-hand (grand staff) exercises
//   - Per-finger accuracy, timing tendency (avgOffsetMs), and timing spread (spreadMs)
//   - Per-finger MIDI velocity balance relative to the hand median (dynamic MIDI only)
//   - Two-hand synchronization (average gap between simultaneous left/right hits)
//   - Up to two prioritized, actionable practice hints

import {parseNote} from "st/music"
import {BEAT, tickDuration} from "st/rhythms"
import {matchHits, withoutCountIn, toleranceOf} from "st/rhythm_timing"

// Clean & even run thresholds (milliseconds)
export const MAX_CLEAN_SPREAD_MS = 45
export const MAX_CLEAN_SYNC_MS = 40

// Thresholds for coaching tips
export const HAND_SYNC_GOOD_MS = 20
export const HAND_SYNC_WARN_MS = 35
export const FINGER_OFFSET_WARN_MS = 35
export const FINGER_SPREAD_WARN_MS = 45
export const THUMB_LOUD_RATIO = 118
export const WEAK_FINGER_QUIET_RATIO = 82
export const FINGER_LOUD_RATIO = 120
export const FINGER_QUIET_RATIO = 80
export const HAND_BALANCE_WARN_DIFF = 20

// Canonical tip types (verified by i18n_spec)
export const TECHNIQUE_TIP_TYPES = [
  "nothing_played",
  "slow_down",
  "finger_accuracy",
  "hand_sync",
  "thumb_loud",
  "weak_finger_quiet",
  "finger_late",
  "finger_early",
  "finger_uneven",
  "overall_uneven",
  "finger_loud",
  "finger_quiet",
  "hand_balance",
  "great_even",
]

let samePitch = (a, b) => !!a && !!b && parseNote(a) == parseNote(b)
let average = values => values.reduce((sum, value) => sum + value, 0) / values.length

function median(values) {
  if (!values.length) { return null }
  let sorted = [...values].sort((a, b) => a - b)
  let mid = Math.floor(sorted.length / 2)
  return sorted.length % 2 == 1 ? sorted[mid] : (sorted[mid - 1] + sorted[mid]) / 2
}

function stdDev(values) {
  if (values.length < 2) { return values.length == 1 ? 0 : null }
  let mean = average(values)
  return Math.sqrt(average(values.map(value => (value - mean) ** 2)))
}

export function fingerKey(hand, finger) {
  return `${hand == "left" ? "L" : "R"}${finger}`
}

// Records every individual keypress with pitch and optional MIDI velocity (1..127).
// Unlike RhythmRecorder in rhythm-only mode, simultaneous two-hand notes are always kept separate.
export class TechniqueRecorder {
  constructor() {
    this.hits = []
    this.held = {}
  }

  press(note, ticks, velocity = null) {
    this.release(note, ticks)

    let cleanVelocity = typeof velocity == "number" && velocity > 0 ?
      Math.min(127, Math.max(1, Math.round(velocity))) : null

    let hit = { ticks, end: Infinity, note, velocity: cleanVelocity }
    this.hits.push(hit)
    this.held[note] = hit
  }

  release(note, ticks) {
    let hit = this.held[note]
    if (!hit) { return }
    delete this.held[note]
    hit.end = ticks
  }
}

// Splits hits into { left, right } for two-hand exercises using the natural pitch gap between
// the left-hand ceiling and right-hand floor. Single-hand exercises route all hits to that hand.
export function splitHitsByHand(exercise, hits) {
  if (exercise.hand != "both") {
    return {
      left: exercise.hand == "left" ? hits : [],
      right: exercise.hand == "right" ? hits : [],
    }
  }

  let leftPitches = exercise.events.filter(e => e.hand == "left").map(e => parseNote(e.note))
  let rightPitches = exercise.events.filter(e => e.hand == "right").map(e => parseNote(e.note))
  let splitPitch = (Math.max(...leftPitches) + Math.min(...rightPitches)) / 2

  let left = []
  let right = []

  for (let hit of hits) {
    if (hit.note && parseNote(hit.note) <= splitPitch) {
      left.push(hit)
    } else {
      right.push(hit)
    }
  }

  return { left, right }
}

function measureHandSync(exercise, matchedHits, eventResults, bpm) {
  if (exercise.hand != "both") { return null }

  let byStart = new Map()
  exercise.events.forEach((event, idx) => {
    let entry = byStart.get(event.start)
    if (!entry) {
      entry = {}
      byStart.set(event.start, entry)
    }
    entry[event.hand] = { hit: matchedHits[idx], judged: eventResults[idx] }
  })

  let diffs = []
  let msPerTick = tickDuration(bpm)

  for (let {left, right} of byStart.values()) {
    if (!left?.hit || !right?.hit) { continue }
    if (left.judged.result == "wrong" || right.judged.result == "wrong") { continue }
    diffs.push((right.hit.ticks - left.hit.ticks) * msPerTick)
  }

  if (!diffs.length) { return null }

  let absDiffs = diffs.map(Math.abs)
  return {
    avgGapMs: Math.round(average(absDiffs)),
    maxGapMs: Math.round(Math.max(...absDiffs)),
    signedBiasMs: Math.round(average(diffs)),
    count: diffs.length,
  }
}

function buildTips({
  playedCount,
  hitRate,
  counts,
  isClean,
  overallSpreadMs,
  handSync,
  hasVelocity,
  handMedians,
  fingers,
}) {
  if (playedCount == 0) {
    return [{ type: "nothing_played" }]
  }

  let tips = []
  let usedFingers = new Set()

  let addTip = tip => {
    if (tips.length >= 2) { return }
    if (tip.hand && tip.finger) {
      let key = `${tip.hand}:${tip.finger}:${tip.category || tip.type}`
      if (usedFingers.has(key)) { return }
      usedFingers.add(key)
    }
    let {category, ...clean} = tip
    tips.push(clean)
  }

  // 1. Accuracy: heavy mistakes -> slow down; isolated finger errors -> name that finger
  if (counts.wrong + counts.missed > 0) {
    if (hitRate < 0.75) {
      addTip({ type: "slow_down" })
    } else {
      let errorFinger = [...fingers]
        .filter(f => f.wrong + f.missed > 0)
        .sort((a, b) =>
          (b.wrong + b.missed) / b.total - (a.wrong + a.missed) / a.total ||
          (b.wrong + b.missed) - (a.wrong + a.missed)
        )[0]
      if (errorFinger) {
        addTip({ type: "finger_accuracy", hand: errorFinger.hand, finger: errorFinger.finger })
      }
    }
  }

  // 2. Two-hand synchronization
  if (handSync && handSync.avgGapMs >= HAND_SYNC_WARN_MS) {
    addTip({ type: "hand_sync", ms: handSync.avgGapMs })
  }

  // 2b. When all notes were green (within tolerance) yet overall pulse was too uneven to advance,
  // explain that directly so the learner knows why the progress bar did not move up
  let unevenFinger = [...fingers]
    .filter(f => f.timingSamples >= 2 && f.spreadMs >= FINGER_SPREAD_WARN_MS)
    .sort((a, b) => b.spreadMs - a.spreadMs)[0]
  if (counts.wrong + counts.missed + counts.early + counts.late + counts.extra == 0 &&
    overallSpreadMs != null && overallSpreadMs > MAX_CLEAN_SPREAD_MS) {
    if (unevenFinger) {
      addTip({
        type: "finger_uneven",
        category: "timing",
        hand: unevenFinger.hand,
        finger: unevenFinger.finger,
        ms: unevenFinger.spreadMs,
      })
    } else {
      addTip({ type: "overall_uneven", ms: overallSpreadMs })
    }
  }

  // 3. Classic self-taught velocity imbalances (dynamic MIDI only): heavy thumb, weak 4th/5th
  if (hasVelocity) {
    let loudThumb = [...fingers]
      .filter(f => f.finger == 1 && f.velocitySamples >= 2 && f.velocityRatio >= THUMB_LOUD_RATIO)
      .sort((a, b) => b.velocityRatio - a.velocityRatio)[0]
    if (loudThumb) {
      addTip({
        type: "thumb_loud",
        category: "velocity",
        hand: loudThumb.hand,
        finger: 1,
        ratio: loudThumb.velocityRatio,
      })
    }

    let quietWeak = [...fingers]
      .filter(f => f.finger >= 4 && f.velocitySamples >= 2 && f.velocityRatio <= WEAK_FINGER_QUIET_RATIO)
      .sort((a, b) => a.velocityRatio - b.velocityRatio)[0]
    if (quietWeak) {
      addTip({
        type: "weak_finger_quiet",
        category: "velocity",
        hand: quietWeak.hand,
        finger: quietWeak.finger,
        ratio: quietWeak.velocityRatio,
      })
    }
  }

  // 4. Delayed or rushing finger
  let lateFinger = [...fingers]
    .filter(f => f.timingSamples >= 2 && f.avgOffsetMs >= FINGER_OFFSET_WARN_MS)
    .sort((a, b) => b.avgOffsetMs - a.avgOffsetMs)[0]
  if (lateFinger) {
    addTip({
      type: "finger_late",
      category: "timing",
      hand: lateFinger.hand,
      finger: lateFinger.finger,
      ms: lateFinger.avgOffsetMs,
    })
  }

  let earlyFinger = [...fingers]
    .filter(f => f.timingSamples >= 2 && f.avgOffsetMs <= -FINGER_OFFSET_WARN_MS)
    .sort((a, b) => a.avgOffsetMs - b.avgOffsetMs)[0]
  if (earlyFinger) {
    addTip({
      type: "finger_early",
      category: "timing",
      hand: earlyFinger.hand,
      finger: earlyFinger.finger,
      ms: -earlyFinger.avgOffsetMs,
    })
  }

  // 5. Timing unevenness (when not already emitted in step 2b)
  if (unevenFinger && !tips.some(tip => tip.type == "finger_uneven")) {
    addTip({
      type: "finger_uneven",
      category: "timing",
      hand: unevenFinger.hand,
      finger: unevenFinger.finger,
      ms: unevenFinger.spreadMs,
    })
  } else if (overallSpreadMs != null && overallSpreadMs > MAX_CLEAN_SPREAD_MS &&
    !tips.some(tip => tip.type == "overall_uneven" || tip.type == "finger_uneven")) {
    addTip({ type: "overall_uneven", ms: overallSpreadMs })
  }

  // 6. Other finger velocity outliers & left/right volume balance
  if (hasVelocity) {
    let loudOther = [...fingers]
      .filter(f => f.finger != 1 && f.velocitySamples >= 2 && f.velocityRatio >= FINGER_LOUD_RATIO)
      .sort((a, b) => b.velocityRatio - a.velocityRatio)[0]
    if (loudOther) {
      addTip({
        type: "finger_loud",
        category: "velocity",
        hand: loudOther.hand,
        finger: loudOther.finger,
        ratio: loudOther.velocityRatio,
      })
    }

    let quietOther = [...fingers]
      .filter(f => f.finger < 4 && f.velocitySamples >= 2 && f.velocityRatio <= FINGER_QUIET_RATIO)
      .sort((a, b) => a.velocityRatio - b.velocityRatio)[0]
    if (quietOther) {
      addTip({
        type: "finger_quiet",
        category: "velocity",
        hand: quietOther.hand,
        finger: quietOther.finger,
        ratio: quietOther.velocityRatio,
      })
    }

    if (handMedians.left && handMedians.right) {
      let diffPct = Math.round(Math.abs(handMedians.left - handMedians.right) /
        Math.min(handMedians.left, handMedians.right) * 100)
      if (diffPct >= HAND_BALANCE_WARN_DIFF) {
        let louderHand = handMedians.right > handMedians.left ? "right" : "left"
        let quieterHand = louderHand == "right" ? "left" : "right"
        addTip({ type: "hand_balance", louderHand, quieterHand })
      }
    }
  }

  if (tips.length == 0 && isClean) {
    tips.push({ type: "great_even" })
  }

  return tips
}

// Evaluates a completed technique run against an exercise from st/technique.
export function judgeTechnique(exercise, rawHits, bpm) {
  let tolerance = toleranceOf(exercise, bpm)
  let msPerTick = tickDuration(bpm)
  let hits = withoutCountIn(rawHits)
  let playedCount = hits.length

  let split = splitHitsByHand(exercise, hits)
  let matchedHits = exercise.events.map(() => null)
  let extra = []

  for (let hand of ["left", "right"]) {
    let indices = []
    let handNotes = []
    exercise.events.forEach((event, idx) => {
      if (event.hand == hand) {
        indices.push(idx)
        handNotes.push(event)
      }
    })
    if (!handNotes.length) { continue }

    let handHits = split[hand]
    let matched = matchHits(handNotes, handHits)
    matched.forEach((hit, localIdx) => {
      matchedHits[indices[localIdx]] = hit
    })

    for (let hit of handHits) {
      if (!matched.includes(hit) && hit.ticks < exercise.length) {
        extra.push(hit.ticks)
      }
    }
  }

  extra.sort((a, b) => a - b)

  let events = exercise.events.map((event, idx) => {
    let hit = matchedHits[idx]
    if (!hit) {
      return { result: "missed", hand: event.hand, finger: event.finger }
    }

    let offset = (hit.ticks - event.start) * msPerTick
    let velocity = hit.velocity ?? null

    if (!samePitch(event.note, hit.note)) {
      return {
        result: "wrong",
        offset: Math.round(offset),
        played: hit.note,
        velocity,
        hand: event.hand,
        finger: event.finger,
      }
    }

    return {
      result: Math.abs(offset) <= tolerance ? "right" : offset < 0 ? "early" : "late",
      offset: Math.round(offset),
      velocity,
      hand: event.hand,
      finger: event.finger,
    }
  })

  let count = condition => events.filter(condition).length
  let counts = {
    right: count(({result}) => result == "right"),
    early: count(({result}) => result == "early"),
    late: count(({result}) => result == "late"),
    wrong: count(({result}) => result == "wrong"),
    missed: count(({result}) => result == "missed"),
    extra: extra.length,
  }

  let measureOf = ticks => Math.max(0, Math.floor(ticks / BEAT / exercise.beats))
  let mistakes = exercise.events
    .filter((_, idx) => events[idx].result != "right")
    .map(({start}) => measureOf(start))
    .concat(extra.map(measureOf))
  let measures = Array.from(
    { length: measureOf(exercise.length) },
    (_, idx) => !mistakes.includes(idx)
  )

  let closeOffsets = events
    .filter(({result, offset}) =>
      result != "missed" && result != "wrong" && offset != null && Math.abs(offset) <= 2 * tolerance
    )
    .map(({offset}) => offset)

  let tendency = closeOffsets.length ? Math.round(average(closeOffsets)) : null
  let overallSpreadMs = closeOffsets.length ? Math.round(stdDev(closeOffsets)) : null
  let handSync = measureHandSync(exercise, matchedHits, events, bpm)

  // Detect dynamic MIDI velocity vs fixed velocity vs non-MIDI input
  let validVelocities = events
    .filter(({result, velocity}) => result != "missed" && result != "wrong" && velocity != null)
    .map(({velocity}) => velocity)

  let velocitySource = validVelocities.length == 0 ? "none" :
    validVelocities.length >= 2 && new Set(validVelocities).size > 1 ? "dynamic" : "fixed"
  let hasVelocity = velocitySource == "dynamic"

  let handMedians = { left: null, right: null }
  if (hasVelocity) {
    for (let hand of ["left", "right"]) {
      let handVel = events
        .filter(e => e.hand == hand && e.result != "missed" && e.result != "wrong" && e.velocity != null)
        .map(e => e.velocity)
      handMedians[hand] = median(handVel)
    }
  }

  // Per-finger metrics in natural keyboard order: L5..L1, R1..R5
  let fingerOrder = [
    ...["left"].flatMap(hand => [5, 4, 3, 2, 1].map(finger => ({ hand, finger }))),
    ...["right"].flatMap(hand => [1, 2, 3, 4, 5].map(finger => ({ hand, finger }))),
  ]

  let fingers = []
  for (let {hand, finger} of fingerOrder) {
    let items = events.filter(e => e.hand == hand && e.finger == finger)
    if (!items.length) { continue }

    let total = items.length
    let right = items.filter(e => e.result == "right").length
    let early = items.filter(e => e.result == "early").length
    let late = items.filter(e => e.result == "late").length
    let wrong = items.filter(e => e.result == "wrong").length
    let missed = items.filter(e => e.result == "missed").length

    let matchedOffsets = items
      .filter(e => e.result != "missed" && e.result != "wrong" && e.offset != null)
      .map(e => e.offset)
    let fingerClose = matchedOffsets.filter(o => Math.abs(o) <= 2 * tolerance)
    let timingOffsets = fingerClose.length ? fingerClose : matchedOffsets

    let avgOffsetMs = timingOffsets.length ? Math.round(average(timingOffsets)) : null
    let spreadMs = timingOffsets.length ? Math.round(stdDev(timingOffsets)) : null

    let fingerVel = hasVelocity ?
      items
        .filter(e => e.result != "missed" && e.result != "wrong" && e.velocity != null)
        .map(e => e.velocity) :
      []
    let avgVelocity = fingerVel.length ? Math.round(average(fingerVel)) : null
    let velocityRatio = avgVelocity != null && handMedians[hand] ?
      Math.round(avgVelocity / handMedians[hand] * 100) : null

    fingers.push({
      key: fingerKey(hand, finger),
      hand,
      finger,
      total,
      right,
      early,
      late,
      wrong,
      missed,
      hitRate: right / total,
      timingSamples: timingOffsets.length,
      avgOffsetMs,
      spreadMs,
      velocitySamples: fingerVel.length,
      avgVelocity,
      velocityRatio,
    })
  }

  let isPerfect = measures.every(Boolean)
  let isClean = isPerfect &&
    overallSpreadMs != null &&
    overallSpreadMs <= MAX_CLEAN_SPREAD_MS &&
    (handSync == null || handSync.avgGapMs <= MAX_CLEAN_SYNC_MS)

  let hitRate = exercise.events.length ? counts.right / exercise.events.length : 0

  let tips = buildTips({
    playedCount,
    hitRate,
    counts,
    isClean,
    overallSpreadMs,
    handSync,
    hasVelocity,
    handMedians,
    fingers,
  })

  return {
    events,
    extra,
    counts,
    measures,
    isPerfect,
    isClean,
    playedCount,
    hitRate,
    tendency,
    overallSpreadMs,
    handSync,
    hasVelocity,
    velocitySource,
    handMedians,
    fingers,
    tips,
  }
}
