// Layout engine for single-staff (treble or bass) and grand-staff (both hands) technique
// exercises, see st/components/technique_staff.
//
// Everything is measured in units (the height of one notehead = distance between adjacent
// staff lines). In each row, y = 0 is the middle line of the upper (or sole) staff.

import {BEAT} from "st/rhythms"
import {noteStaffOffset} from "st/music"

// Horizontal spacing in units
const SINGLE_STAFF_LEFT = 0
const GRAND_STAFF_LEFT = 1.25 // leaves room for the curly piano brace
const CLEF_AND_TIME_WIDTH = 7.4
const ROW_END = 0.7
const BARLINE_GAP = 1.6

// Vertical staff geometry in units
const MID_ROW = { treble: 41, bass: 29 } // B5 for treble, D4 for bass
export const GRAND_STAFF_OFFSET = 8.5 // distance from treble middle line to bass middle line
const STEM_LENGTH = 3.5
const BEAM_STEM = 3.0

// Space per beat depending on shortest note value
const BEAT_WIDTHS = {
  [BEAT]: { wide: 2.2, narrow: 2.0 },
  [BEAT / 2]: { wide: 4.1, narrow: 3.1 },
}

const SINGLE_SIZES = [
  { columns: 4, spacing: "wide", minUnit: 13, maxUnit: 17 },
  { columns: 2, spacing: "wide", minUnit: 12, maxUnit: 15 },
  { columns: 2, spacing: "narrow", minUnit: 10, maxUnit: 15 },
  { columns: 1, spacing: "narrow", minUnit: 0, maxUnit: 13 },
]

// Grand staff is taller, so units stay slightly tighter so two rows fit comfortably above the keyboard
const GRAND_SIZES = [
  { columns: 4, spacing: "wide", minUnit: 11.5, maxUnit: 14 },
  { columns: 2, spacing: "wide", minUnit: 10, maxUnit: 12.5 },
  { columns: 2, spacing: "narrow", minUnit: 8.5, maxUnit: 12.5 },
  { columns: 1, spacing: "narrow", minUnit: 0, maxUnit: 10.5 },
]

function findSize(shortest, width, isGrand, zoom) {
  let beatWidths = BEAT_WIDTHS[shortest] || BEAT_WIDTHS[shortest > BEAT ? BEAT : BEAT / 2]
  let staffLeft = isGrand ? GRAND_STAFF_LEFT : SINGLE_STAFF_LEFT
  let rowStart = staffLeft + CLEF_AND_TIME_WIDTH

  for (let {columns, spacing, minUnit, maxUnit} of isGrand ? GRAND_SIZES : SINGLE_SIZES) {
    let units = rowStart + ROW_END + (columns - 1) * BARLINE_GAP + columns * 4 * beatWidths[spacing]
    let unit = width / units

    if (unit >= minUnit) {
      // Everything is on one row then, there's enough room for larger notes
      let limit = columns == 4 ? maxUnit * zoom : maxUnit
      return { columns, unit: Math.min(limit, unit) }
    }
  }
}

// Connects eighth notes in the same hand and half-measure (4 eighths on beats 1-2 or 3-4,
// falling back to 2 eighths on a beat if the neighboring beat has a longer note).
function findHandBeamGroups(handSymbols, measureLength) {
  let halfMeasure = measureLength / 2
  let groups = []
  let current = null

  for (let symbol of handSymbols) {
    if (symbol.rest || symbol.value < 8) {
      current = null
      continue
    }

    let halfIdx = Math.floor(symbol.start / halfMeasure)
    let measureIdx = Math.floor(symbol.start / measureLength)

    if (current && current.measureIdx == measureIdx && current.halfIdx == halfIdx) {
      current.symbols.push(symbol)
    } else {
      current = { measureIdx, halfIdx, symbols: [symbol] }
      groups.push(current)
    }
  }

  return groups
    .map(({symbols}) => symbols)
    .filter(symbols => symbols.length > 1)
}

// Computes layout for a single-staff or grand-staff technique exercise.
//
// Returns:
//   unit: pixels per unit
//   width: row width in units
//   rowCount
//   isGrand
//   staffLeft: x where staff lines start
//   staves: [{ clef, hand, centerY }]
//   barlines: [{ row, x, isLast }]
//   symbols: events enriched with { idx, row, x, localY, y, staffCenterY, isBeamed, stemDir, stemEnd }
//   beams: [{ row, hand, from, to, y, stemDir }]
//   positionAt(ticks): { row, x }
export function layoutTechniqueLine(line, width, zoom=1) {
  let isGrand = line.staff == "grand"
  let staffLeft = isGrand ? GRAND_STAFF_LEFT : SINGLE_STAFF_LEFT
  let rowStart = staffLeft + CLEF_AND_TIME_WIDTH
  let {columns, unit} = findSize(line.shortest, width, isGrand, zoom)
  let rowWidth = width / unit
  let measureLength = line.beats * BEAT
  let measureCount = line.length / measureLength
  columns = Math.min(columns, measureCount)

  let beatWidth = (rowWidth - rowStart - ROW_END - (columns - 1) * BARLINE_GAP) / (columns * line.beats)
  let measureWidth = line.beats * beatWidth

  let staves = isGrand ? [
    { clef: "treble", hand: "right", centerY: 0 },
    { clef: "bass", hand: "left", centerY: GRAND_STAFF_OFFSET },
  ] : [
    { clef: line.clef, hand: line.hand, centerY: 0 },
  ]

  let centerByClef = Object.fromEntries(staves.map(s => [s.clef, s.centerY]))

  let place = ticks => {
    let measure = Math.floor(ticks / measureLength)
    let column = measure % columns

    return {
      row: Math.floor(measure / columns),
      x: rowStart + column * (measureWidth + BARLINE_GAP) + (ticks % measureLength) / BEAT * beatWidth,
    }
  }

  let placeBarline = measure => {
    let {row, x} = place(measure * measureLength)
    return { row, x: x + measureWidth }
  }

  let symbols = line.events.map((event, idx) => {
    let {row, x} = place(event.start)
    let staffCenterY = centerByClef[event.clef]
    let localY = (MID_ROW[event.clef] - noteStaffOffset(event.note)) / 2
    let y = staffCenterY + localY
    let stemDir = localY > 0 ? -1 : 1
    let stemEnd = y + stemDir * STEM_LENGTH

    return {
      ...event,
      idx,
      row,
      x,
      localY,
      y,
      staffCenterY,
      isBeamed: false,
      stemDir,
      stemEnd,
    }
  })

  let beams = []
  for (let {hand, centerY} of staves) {
    let handSymbols = symbols.filter(symbol => symbol.hand == hand)
    for (let group of findHandBeamGroups(handSymbols, measureLength)) {
      let localYs = group.map(symbol => symbol.localY)
      let stemDir = Math.min(...localYs) + Math.max(...localYs) > 0 ? -1 : 1
      let localBeamY = stemDir < 0 ? Math.min(...localYs) - BEAM_STEM : Math.max(...localYs) + BEAM_STEM
      let beamY = centerY + localBeamY

      for (let symbol of group) {
        symbol.isBeamed = true
        symbol.stemDir = stemDir
        symbol.stemEnd = beamY
      }

      beams.push({
        row: group[0].row,
        hand,
        from: group[0].x,
        to: group[group.length - 1].x,
        y: beamY,
        stemDir,
      })
    }
  }

  // Unique sorted time grid across both hands so playhead interpolation is strictly monotonic
  let starts = [...new Set(line.events.map(event => event.start))].sort((a, b) => a - b)

  let positionAt = ticks => {
    if (ticks < 0) {
      let {row, x} = place(0)
      return { row, x: x + ticks / BEAT * beatWidth }
    }

    if (ticks >= line.length) {
      return placeBarline(measureCount - 1)
    }

    let slotIdx = starts.findLastIndex(start => start <= ticks)
    let start = starts[slotIdx]
    let nextStart = starts[slotIdx + 1] ?? line.length
    let duration = nextStart - start
    let from = place(start)
    let next = nextStart < line.length ? place(nextStart) : null
    let to = next && next.row == from.row ? next : placeBarline(Math.floor(start / measureLength))

    return {
      row: from.row,
      x: from.x + (to.x - from.x) * (ticks - start) / duration,
    }
  }

  return {
    unit,
    width: rowWidth,
    rowCount: Math.ceil(measureCount / columns),
    isGrand,
    staffLeft,
    staves,
    barlines: Array.from({ length: measureCount }, (_, measure) => ({
      ...placeBarline(measure),
      isLast: measure == measureCount - 1,
    })),
    symbols,
    beams,
    positionAt,
  }
}
