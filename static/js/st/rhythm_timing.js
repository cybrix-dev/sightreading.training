// Compares what was played with a line of rhythm, see st/rhythms. It doesn't matter which
// keys are used, only when they are pressed.
//
// A hit is { ticks, end }: when a key was pressed and released. The end is Infinity for keys
// that are still held

import {BEAT, tickDuration} from "st/rhythms"

// How far off a note can be to be right, in milliseconds. Fast notes have to be closer: it's
// never more than a part of the shortest one
const TOLERANCE = 100
const TOLERANCE_SHARE = 0.4

// keys that are pressed together are a single hit, in milliseconds
const TOGETHER = 40

// Notes from this duration on should be held, until about the end
const MIN_HELD_DURATION = 2 * BEAT
const RELEASED_EARLY = BEAT / 2

// how long a note can still be heard in a rest
const MAX_RINGING = BEAT / 4

// What it costs to leave out a note or a hit, in beats. A hit that's more than two times as
// far away from a note belongs to something else
const UNMATCHED_COST = 0.6

export class RhythmRecorder {
  constructor(bpm) {
    this.together = TOGETHER / tickDuration(bpm)
    this.hits = []
    this.held = {} // the hits of the keys that are down
  }

  press(key, ticks) {
    // it's possible to miss that a key was released
    this.release(key, ticks)

    let hit = this.hits[this.hits.length - 1]

    if (!hit || ticks - hit.ticks > this.together) {
      hit = { ticks, end: Infinity }
      this.hits.push(hit)
    }

    this.held[key] = hit
  }

  release(key, ticks) {
    let hit = this.held[key]
    if (!hit) { return }

    delete this.held[key]

    // the last one counts when several keys were pressed together
    if (!Object.values(this.held).includes(hit)) {
      hit.end = ticks
    }
  }
}

// it's fine to play along while counting in
export function withoutCountIn(hits) {
  return hits.filter(hit => hit.ticks >= 0 - BEAT / 2)
}

// Finds the hit for every note, null if there is none. The order always stays the same. From
// all the possibilities it takes the one where the hits are the closest to the notes
export function matchHits(notes, hits) {
  // costs[i][j] is for the first i notes and the first j hits
  let costs = [hits.map((_, j) => j * UNMATCHED_COST).concat(hits.length * UNMATCHED_COST)]
  let pairCost = (note, hit) => Math.abs(hit.ticks - note.start) / BEAT

  notes.forEach((note, i) => {
    let row = [(i + 1) * UNMATCHED_COST]

    hits.forEach((hit, j) => {
      row.push(Math.min(
        costs[i][j] + pairCost(note, hit),
        costs[i][j + 1] + UNMATCHED_COST,
        row[j] + UNMATCHED_COST
      ))
    })

    costs.push(row)
  })

  // go back the way that led to the lowest cost
  let matched = notes.map(() => null)
  let i = notes.length, j = hits.length

  while (i > 0 && j > 0) {
    let cost = costs[i][j]

    if (cost == costs[i - 1][j - 1] + pairCost(notes[i - 1], hits[j - 1])) {
      i -= 1
      j -= 1
      matched[i] = hits[j]
    } else if (cost == costs[i - 1][j] + UNMATCHED_COST) {
      i -= 1
    } else {
      j -= 1
    }
  }

  return matched
}

let average = numbers => numbers.reduce((sum, number) => sum + number, 0) / numbers.length

// the largest offset in milliseconds that's still right
export function toleranceOf(line, bpm) {
  let durations = line.events.filter(event => !event.rest).map(event => event.duration)
  return Math.min(TOLERANCE, TOLERANCE_SHARE * Math.min(...durations) * tickDuration(bpm))
}

// Returns:
//   events: for every event of the line
//     result: "right", "early", "late" or "missed" for a note
//     offset: how much it was off in milliseconds, negative when it was early
//     isShort: if the note was released too early
//     isRinging: if a note could still be heard in a rest
//   extra: the ticks of hits that don't belong to a note
//   tendency: the average offset in milliseconds, null if nothing was close to a note
//   counts: how often there was each of the results, and extra, short and ringing
//   measures: for every measure if it was right
//   isPerfect: if all of them were. Held notes and rests are only hints
export function judgeLine(line, hits, bpm) {
  let tolerance = toleranceOf(line, bpm)

  hits = withoutCountIn(hits)

  let notes = line.events.filter(event => !event.rest)
  let matched = matchHits(notes, hits)

  let judgeNote = note => {
    let hit = matched[notes.indexOf(note)]
    if (!hit) { return { result: "missed" } }

    let offset = (hit.ticks - note.start) * tickDuration(bpm)

    return {
      result: Math.abs(offset) <= tolerance ? "right" : offset < 0 ? "early" : "late",
      offset: Math.round(offset),
      isShort: note.duration >= MIN_HELD_DURATION &&
        hit.end < note.start + note.duration - RELEASED_EARLY,
    }
  }

  let judgeRest = rest => ({
    isRinging: hits.some(hit => hit.ticks < rest.start && hit.end > rest.start + MAX_RINGING),
  })

  let events = line.events.map(event => event.rest ? judgeRest(event) : judgeNote(event))

  let extra = hits
    .filter(hit => !matched.includes(hit) && hit.ticks < line.length)
    .map(hit => hit.ticks)

  // others were probably read wrong, they don't tell much about the timing
  let closeOffsets = events.map(({offset}) => offset)
    .filter(offset => offset != null && Math.abs(offset) <= 2 * tolerance)

  let count = condition => events.filter(condition).length
  let counts = {
    right: count(({result}) => result == "right"),
    early: count(({result}) => result == "early"),
    late: count(({result}) => result == "late"),
    missed: count(({result}) => result == "missed"),
    extra: extra.length,
    short: count(({isShort}) => isShort),
    ringing: count(({isRinging}) => isRinging),
  }

  let measureOf = ticks => Math.max(0, Math.floor(ticks / BEAT / line.beats))
  let mistakes = line.events
    .filter((event, idx) => !event.rest && events[idx].result != "right")
    .map(({start}) => measureOf(start))
    .concat(extra.map(measureOf))
  let measures = Array.from({ length: measureOf(line.length) }, (_, idx) => !mistakes.includes(idx))

  return {
    events,
    extra,
    tendency: closeOffsets.length ? Math.round(average(closeOffsets)) : null,
    counts,
    measures,
    isPerfect: measures.every(isRight => isRight),
  }
}
