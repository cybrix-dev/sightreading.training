// Where everything goes when a line of rhythm is drawn, see st/components/rhythm_staff.
// Distances match the time between the notes, so that a mark can move along with the
// music.
//
// Everything is measured in units, the height of a notehead

import {BEAT} from "st/rhythms"
import {noteStaffOffset} from "st/music"

// from the beginning of a row to the first note, the time signature (and clef) is in between
const ROW_START = 4.6
const PITCHED_ROW_START = 7.4
const ROW_END = 0.7
// from a barline to the next note
const BARLINE_GAP = 1.6

// middle line of each 5-line staff, see noteStaffOffset in st/music (B5 for treble, D4 for bass)
const MID_ROW = { treble: 41, bass: 29 }
const STEM_LENGTH = 3.5
const PITCHED_BEAM_STEM = 3

// How much space a beat needs, by the shortest duration in it. In small windows the flags
// of eighth notes get close to the next note
const BEAT_WIDTHS = {
  [BEAT]: { wide: 2, narrow: 2 },
  [BEAT / 2]: { wide: 4.4, narrow: 3 },
  [BEAT / 4]: { wide: 6, narrow: 6 },
}

// The first one with enough room is used, columns: measures next to each other. The unit
// is in pixels. Many rows shouldn't take more space than what's on the screen
const SIZES = [
  { columns: 4, spacing: "wide", minUnit: 14, maxUnit: 20 },
  { columns: 2, spacing: "wide", minUnit: 14, maxUnit: 20 },
  { columns: 2, spacing: "narrow", minUnit: 11, maxUnit: 20 },
  { columns: 1, spacing: "narrow", minUnit: 0, maxUnit: 13 },
]

// a 5-line staff is taller, so two rows need a smaller unit to fit without scrolling
const PITCHED_SIZES = [
  { columns: 4, spacing: "wide", minUnit: 13, maxUnit: 17 },
  { columns: 2, spacing: "wide", minUnit: 12, maxUnit: 14 },
  { columns: 2, spacing: "narrow", minUnit: 10, maxUnit: 14 },
  { columns: 1, spacing: "narrow", minUnit: 0, maxUnit: 12 },
]

// the length of a beam that doesn't get to another note
const PARTIAL_BEAM = 1.1

// What's said for the parts of a beat after its number, by the length of the parts. The
// texts are in st/locales
const SYLLABLES = {
  [BEAT]: [],
  [BEAT / 2]: ["and"],
  [BEAT / 4]: ["e", "and", "a"],
}

const TRIPLET_SYLLABLES = ["triplet_1", "triplet_2", "triplet_3"]

// What's said when counting, for every beat of the line:
//   { ticks, number or syllable, played: if a note starts there }
export function countLine({beats, length, events}) {
  let starts = new Set(events.filter(event => !event.rest).map(event => event.start))
  let out = []

  for (let ticks = 0; ticks < length; ticks += BEAT) {
    let inBeat = events.filter(({start, duration}) => start < ticks + BEAT && start + duration > ticks)
    let parts

    if (inBeat.some(event => event.triplet)) {
      parts = TRIPLET_SYLLABLES.map(syllable => ({ syllable }))
    } else {
      // the largest part that all the notes begin and end with
      let step = [BEAT, BEAT / 2, BEAT / 4].find(step =>
        inBeat.every(({start, duration}) => start % step == 0 && duration % step == 0)
      )

      parts = [
        { number: ticks / BEAT % beats + 1 },
        ...SYLLABLES[step].map(syllable => ({ syllable }))
      ]
    }

    out.push(...parts.map((part, idx) => {
      let partTicks = ticks + idx * BEAT / parts.length
      return { ...part, ticks: partTicks, played: starts.has(partTicks) }
    }))
  }

  return out
}

function findSize(shortest, width, isPitched, zoom) {
  // triplets need less than sixteenth notes, and there are always some of these too
  let beatWidths = BEAT_WIDTHS[shortest] || BEAT_WIDTHS[shortest > BEAT ? BEAT : BEAT / 4]
  let rowStart = isPitched ? PITCHED_ROW_START : ROW_START

  for (let {columns, spacing, minUnit, maxUnit} of isPitched ? PITCHED_SIZES : SIZES) {
    // 4 beats for every time signature, so that it's always the same in a level
    let units = rowStart + ROW_END + (columns - 1) * BARLINE_GAP + columns * 4 * beatWidths[spacing]
    let unit = width / units

    if (unit >= minUnit) {
      // Everything is on one row then, there's enough room for larger notes
      let limit = columns == 4 ? maxUnit * zoom : maxUnit
      return { columns, unit: Math.min(limit, unit) }
    }
  }
}

// eighth and sixteenth notes of the same beat are connected, unless there's a rest or a
// longer note in between
function findBeamGroups(symbols) {
  let groups = []
  let last

  for (let symbol of symbols) {
    if (symbol.rest || symbol.value < 8) {
      last = null
      continue
    }

    let beat = Math.floor(symbol.start / BEAT)

    if (last && last.beat == beat) {
      last.symbols.push(symbol)
    } else {
      last = { beat, symbols: [symbol] }
      groups.push(last)
    }
  }

  return groups.map(({symbols}) => symbols).filter(symbols => symbols.length > 1)
}

// the beams of a group of notes, level 1 is for sixteenth notes
function groupBeams(group, stemDir, y) {
  let {row} = group[0]
  let beams = [{ row, level: 0, from: group[0].x, to: group[group.length - 1].x, y, stemDir }]

  for (let i = 0; i < group.length; i++) {
    if (group[i].value != 16) { continue }

    let first = i
    while (group[i + 1]?.value == 16) { i += 1 }

    let from = group[first].x, to = group[i].x

    if (from == to) {
      // on its own, it points to the note it's connected with
      if (first == 0) {
        to += PARTIAL_BEAM
      } else {
        from -= PARTIAL_BEAM
      }
    }

    beams.push({ row, level: 1, from, to, y, stemDir })
  }

  return beams
}

// line: see st/rhythms, width: in pixels
//
//   unit: in pixels
//   width: of a row
//   rowCount
//   barlines: { row, x, isLast }
//   symbols: the events of the line with { row, x, y, idx, isBeamed, stemDir, stemEnd }
//   beams: { row, level, from, to, y, stemDir }, from and to are the middle of the notes
//   triplets: { row, x }
//   counts: see countLine, with { row, x }
//   positionAt(ticks): { row, x }
export function layoutLine(line, width, zoom=1) {
  let isPitched = !!line.clef
  let rowStart = isPitched ? PITCHED_ROW_START : ROW_START
  let {columns, unit} = findSize(line.shortest, width, isPitched, zoom)
  let rowWidth = width / unit
  let measureLength = line.beats * BEAT
  let measureCount = line.length / measureLength
  columns = Math.min(columns, measureCount)

  let beatWidth = (rowWidth - rowStart - ROW_END - (columns - 1) * BARLINE_GAP) / (columns * line.beats)
  let measureWidth = line.beats * beatWidth

  let place = ticks => {
    let measure = Math.floor(ticks / measureLength)
    let column = measure % columns

    return {
      row: Math.floor(measure / columns),
      x: rowStart + column * (measureWidth + BARLINE_GAP) + (ticks % measureLength) / BEAT * beatWidth,
    }
  }

  // where the barline after a measure is
  let placeBarline = measure => {
    let {row, x} = place(measure * measureLength)
    return { row, x: x + measureWidth }
  }

  let symbols = line.events.map((event, idx) => {
    let {row, x} = place(event.start)

    // it's in the middle between the barlines
    if (event.rest && event.value == 1) {
      x += (measureWidth - BARLINE_GAP) / 2
    }

    let y = isPitched && event.note ? (MID_ROW[line.clef] - noteStaffOffset(event.note)) / 2 : 0
    // on a 5-line staff, notes below the middle line have stems up (-1), on or above go down (+1)
    let stemDir = !isPitched || y > 0 ? -1 : 1
    let stemEnd = y + stemDir * STEM_LENGTH
    let barWidth = event.rest ? 0 : Math.max(0.6, (event.duration / BEAT) * beatWidth - 0.35)

    return { ...event, row, x, y, idx, isBeamed: false, stemDir, stemEnd, barWidth }
  })

  let beamStem = isPitched ? PITCHED_BEAM_STEM : STEM_LENGTH
  let groups = findBeamGroups(symbols)
  let beams = groups.flatMap(group => {
    let ys = group.map(symbol => symbol.y)
    let stemDir = !isPitched || Math.min(...ys) + Math.max(...ys) > 0 ? -1 : 1
    let beamY = stemDir < 0 ? Math.min(...ys) - beamStem : Math.max(...ys) + beamStem

    for (let symbol of group) {
      symbol.isBeamed = true
      symbol.stemDir = stemDir
      symbol.stemEnd = beamY
    }

    return groupBeams(group, stemDir, beamY)
  })

  let positionAt = ticks => {
    // it moves towards the first note while counting in
    if (ticks < 0) {
      let {row, x} = place(0)
      return { row, x: x + ticks / BEAT * beatWidth }
    }

    if (ticks >= line.length) {
      return placeBarline(measureCount - 1)
    }

    let {start, duration} = line.events.findLast(event => event.start <= ticks)
    let end = start + duration
    let from = place(start)

    // On to the next note. That's a bit further after a barline, so that all the notes
    // are reached at the right time
    let next = end < line.length ? place(end) : null
    let to = next && next.row == from.row ? next : placeBarline(Math.floor(start / measureLength))

    return { row: from.row, x: from.x + (to.x - from.x) * (ticks - start) / duration }
  }

  return {
    unit,
    width: rowWidth,
    rowCount: Math.ceil(measureCount / columns),
    barlines: Array.from({ length: measureCount }, (_, measure) => ({
      ...placeBarline(measure), isLast: measure == measureCount - 1
    })),
    symbols,
    beams,
    triplets: groups.filter(([{triplet}]) => triplet).map(group => ({
      row: group[0].row, x: (group[0].x + group[group.length - 1].x) / 2
    })),
    counts: countLine(line).map(count => ({ ...count, ...place(count.ticks) })),
    positionAt,
  }
}
