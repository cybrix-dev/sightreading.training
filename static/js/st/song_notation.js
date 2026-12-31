// Pure musical notation layout & page-mode windowing for Play-Along (StaffSongNotes).
// Vertical coordinates are in staff units (1 unit = 1 staff space = 30px at scale 1;
// top staff line upperRow is y = 0, middle line is y = 2, bottom line lowerRow is y = 4).

import {noteStaffOffset} from "st/music"

export const STAFF_UNIT = 30 // pixels per staff space at default Staff height (120px)
export const STEM_LENGTH = 3.25 // staff spaces
export const BEAM_STEM_LENGTH = 2.9
export const PARTIAL_BEAM_UNITS = 0.85
export const PAGE_LEFT_PAD = 18 // px after key signature / staff_notes left edge
export const PAGE_RIGHT_PAD = 32 // px breathing room on the right edge

// Horizontal offsets (px relative to a beat's x-origin, where barlines sit at -2px):
// - In musical notation mode, notehead centers sit at +14px so their left edge clears the barline
// - In bar mode, bars start at +2px (clearing the barline) and the playhead sits +8px inside the
//   rounded head of the bar (+10px from beat-x) so the cursor lands directly on the note when played
export const HEAD_CENTER_OFFSET = 14
export const BAR_LEFT_OFFSET = 2
export const BAR_HEAD_INSET = 8
export const BAR_PLAYHEAD_OFFSET = BAR_LEFT_OFFSET + BAR_HEAD_INSET

export function getPlayheadOffset(notationMode) {
  return notationMode === "notes" ? HEAD_CENTER_OFFSET : BAR_PLAYHEAD_OFFSET
}

const CHORD_START_EPS = 0.03 // beats tolerance for grouping chord notes on one stem

// Map a raw MIDI duration in beats to a standard musical note value
export function quantizeNoteDuration(durationBeats) {
  let d = typeof durationBeats === "number" && Number.isFinite(durationBeats)
    ? Math.max(0.05, durationBeats)
    : 1

  if (d >= 3.4) return { value: 1, dotted: false, beats: 4 }
  if (d >= 2.5) return { value: 2, dotted: true, beats: 3 }
  if (d >= 1.75) return { value: 2, dotted: false, beats: 2 }
  if (d >= 1.25) return { value: 4, dotted: true, beats: 1.5 }
  if (d >= 0.85) return { value: 4, dotted: false, beats: 1 }
  if (d >= 0.62) return { value: 8, dotted: true, beats: 0.75 }
  if (d >= 0.40) return { value: 8, dotted: false, beats: 0.5 }
  if (d >= 0.31) return { value: 16, dotted: true, beats: 0.375 }
  if (d >= 0.19) return { value: 16, dotted: false, beats: 0.25 }
  return { value: 32, dotted: false, beats: 0.125 }
}

function keyDefaultAlteration(keySignature, letter) {
  if (!keySignature || !keySignature.count) {
    return 0
  }
  let modified = keySignature.accidentalNotes()
  if (modified.includes(letter)) {
    return keySignature.isSharp() ? 1 : -1
  }
  return 0
}

function parseSpelledNote(spelled) {
  let match = /^([A-G])(#|b)?(-?\d+)$/.exec(spelled)
  if (!match) {
    return { letter: "C", alteration: 0, octave: 5, slot: "C5" }
  }
  let letter = match[1]
  let alteration = match[2] === "#" ? 1 : match[2] === "b" ? -1 : 0
  let octave = Number(match[3])
  return { letter, alteration, octave, slot: `${letter}${octave}` }
}

// Compute which notes require an explicit accidental symbol (1 = #, -1 = b, 0 = natural, null = none),
// tracking active alterations per diatonic slot within each measure and resetting on barlines.
export function computeMeasureAccidentals(notes, keySignature, beatsPerMeasure = 4) {
  let bpm = beatsPerMeasure && beatsPerMeasure > 0 ? beatsPerMeasure : 4
  let sorted = [...(notes || [])].sort((a, b) => a.getStart() - b.getStart())
  let result = new Map()

  let currentMeasure = null
  let measureState = new Map()

  for (let note of sorted) {
    let measureIdx = Math.floor((note.getStart() + 1e-4) / bpm)
    if (measureIdx !== currentMeasure) {
      currentMeasure = measureIdx
      measureState = new Map()
    }

    let spelled = keySignature ? keySignature.enharmonic(note.note) : note.note
    let { letter, alteration, slot } = parseSpelledNote(spelled)
    let active = measureState.has(slot)
      ? measureState.get(slot)
      : keyDefaultAlteration(keySignature, letter)

    if (alteration !== active) {
      result.set(note, alteration)
      measureState.set(slot, alteration)
    } else {
      result.set(note, null)
    }
  }

  return result
}

// Compute the stationary page window for Play-Along Page Mode
export function computePageWindow({
  beat = 0,
  width = 800,
  pixelsPerBeat = 100,
  beatsPerMeasure = 4,
  leftPad = PAGE_LEFT_PAD,
  rightPad = PAGE_RIGHT_PAD,
}) {
  let bpm = beatsPerMeasure && beatsPerMeasure > 0 ? beatsPerMeasure : 4
  let ppb = pixelsPerBeat && pixelsPerBeat > 0 ? pixelsPerBeat : 100
  let measureWidth = bpm * ppb
  let available = Math.max(measureWidth, (width || measureWidth) - leftPad - rightPad)
  let measuresPerPage = Math.max(1, Math.floor(available / measureWidth))
  let pageBeats = measuresPerPage * bpm
  let clampedBeat = Math.max(0, Number.isFinite(beat) ? beat : 0)
  let pageIndex = Math.floor((clampedBeat + 1e-6) / pageBeats)
  let startBeat = pageIndex * pageBeats
  let endBeat = startBeat + pageBeats

  return {
    measuresPerPage,
    pageBeats,
    pageIndex,
    startBeat,
    endBeat,
    firstMeasure: pageIndex * measuresPerPage + 1,
    lastMeasure: (pageIndex + 1) * measuresPerPage,
  }
}

// Group visible notes into rhythmic columns (chords share stems, seconds offset),
// compute stem directions and beat-grouped beams for eighth/sixteenth/32nd notes.
export function layoutSongNotation({
  notes = [],
  keySignature,
  upperRow = 45,
  lowerRow = 37,
  beatsPerMeasure = 4,
  pixelsPerBeat = 100,
  offsetLeft = 0,
  accidentalMap = null,
}) {
  let midRow = (upperRow + lowerRow) / 2
  let bpm = beatsPerMeasure && beatsPerMeasure > 0 ? beatsPerMeasure : 4
  let ppb = pixelsPerBeat && pixelsPerBeat > 0 ? pixelsPerBeat : 100
  let accidentals = accidentalMap || computeMeasureAccidentals(notes, keySignature, bpm)

  let items = [...notes]
    .sort((a, b) => a.getStart() - b.getStart() || noteStaffOffset(a.note) - noteStaffOffset(b.note))
    .map(note => {
      let spelled = keySignature ? keySignature.enharmonic(note.note) : note.note
      let row = noteStaffOffset(spelled)
      let y = (upperRow - row) / 2
      let q = quantizeNoteDuration(note.duration)
      return {
        note,
        uid: note.uid,
        spelled,
        row,
        y,
        start: note.getStart(),
        duration: note.duration,
        value: q.value,
        dotted: q.dotted,
        quantizedBeats: q.beats,
        accidental: accidentals.has(note) ? accidentals.get(note) : null,
      }
    })

  // Group simultaneous notes with identical quantized rhythmic value into a chord column
  let columns = []
  for (let item of items) {
    let target = null
    for (let i = columns.length - 1; i >= 0; i--) {
      let col = columns[i]
      if (item.start - col.start > CHORD_START_EPS) {
        break
      }
      if (col.value === item.value && col.dotted === item.dotted) {
        target = col
        break
      }
    }

    if (target) {
      target.notes.push(item)
    } else {
      columns.push({
        key: `col-${item.uid}`,
        start: item.start,
        x: offsetLeft + item.start * ppb,
        value: item.value,
        dotted: item.dotted,
        quantizedBeats: item.quantizedBeats,
        notes: [item],
      })
    }
  }

  // Finalize stem direction and second-offsets within each column
  for (let col of columns) {
    // Sort low-to-high pitch (ascending row, descending y)
    col.notes.sort((a, b) => a.row - b.row)
    let minRow = col.notes[0].row
    let maxRow = col.notes[col.notes.length - 1].row
    let avgRow = (minRow + maxRow) / 2

    // Notes below middle line -> stems up (-1); on or above -> stems down (+1)
    let stemDir = avgRow < midRow ? -1 : 1
    let minY = Math.min(...col.notes.map(n => n.y))
    let maxY = Math.max(...col.notes.map(n => n.y))

    // Offset colliding seconds (adjacent diatonic rows) to the outside of the stem
    if (stemDir < 0) {
      // Going from bottom note upward, displace the upper note of a second to the right
      let prevDisplaced = false
      for (let i = 0; i < col.notes.length; i++) {
        if (i > 0 && col.notes[i].row - col.notes[i - 1].row === 1 && !prevDisplaced) {
          col.notes[i].headOffset = 1
          prevDisplaced = true
        } else {
          col.notes[i].headOffset = 0
          prevDisplaced = false
        }
      }
    } else {
      // Going from top note downward, displace the lower note of a second to the left
      let prevDisplaced = false
      for (let i = col.notes.length - 1; i >= 0; i--) {
        if (i < col.notes.length - 1 && col.notes[i + 1].row - col.notes[i].row === 1 && !prevDisplaced) {
          col.notes[i].headOffset = -1
          prevDisplaced = true
        } else {
          col.notes[i].headOffset = 0
          prevDisplaced = false
        }
      }
    }

    col.stemDir = stemDir
    col.minY = minY
    col.maxY = maxY
    col.hasStem = col.value > 1
    col.stemEndY = stemDir < 0 ? minY - STEM_LENGTH : maxY + STEM_LENGTH
    col.isBeamed = false
    col.flagCount = col.value === 8 ? 1 : col.value === 16 ? 2 : col.value === 32 ? 3 : 0
  }

  // Group consecutive beamable columns (8th / 16th / 32nd) within the same beat
  let beamGroups = []
  let activeGroup = null
  for (let col of columns) {
    if (col.value < 8) {
      activeGroup = null
      continue
    }

    let beatIdx = Math.floor(col.start + 1e-4)
    let measureIdx = Math.floor((col.start + 1e-4) / bpm)
    let prev = activeGroup ? activeGroup.cols[activeGroup.cols.length - 1] : null
    let gap = prev ? col.start - prev.start : 0
    let maxExpectedGap = prev ? prev.quantizedBeats * 1.35 + 0.05 : 0

    if (
      activeGroup &&
      activeGroup.measureIdx === measureIdx &&
      activeGroup.beatIdx === beatIdx &&
      gap <= maxExpectedGap
    ) {
      activeGroup.cols.push(col)
    } else {
      activeGroup = { measureIdx, beatIdx, cols: [col] }
      beamGroups.push(activeGroup)
    }
  }

  let beams = []
  for (let group of beamGroups) {
    let cols = group.cols
    if (cols.length < 2) {
      continue
    }

    let allRows = cols.flatMap(c => c.notes.map(n => n.row))
    let groupAvgRow = (Math.min(...allRows) + Math.max(...allRows)) / 2
    let stemDir = groupAvgRow < midRow ? -1 : 1
    let extremeY = stemDir < 0
      ? Math.min(...cols.map(c => c.minY))
      : Math.max(...cols.map(c => c.maxY))
    let beamY = stemDir < 0
      ? extremeY - BEAM_STEM_LENGTH
      : extremeY + BEAM_STEM_LENGTH

    for (let col of cols) {
      col.isBeamed = true
      col.stemDir = stemDir
      col.stemEndY = beamY
    }

    // Level 0 beam spans entire group (8th, 16th, 32nd)
    beams.push({
      key: `beam-0-${cols[0].key}`,
      level: 0,
      fromX: cols[0].x,
      toX: cols[cols.length - 1].x,
      y: beamY,
      stemDir,
    })

    // Secondary beams for 16th (level 1) and 32nd (level 2)
    for (let [level, minValue] of [[1, 16], [2, 32]]) {
      for (let i = 0; i < cols.length; i++) {
        if (cols[i].value < minValue) {
          continue
        }
        let first = i
        while (i + 1 < cols.length && cols[i + 1].value >= minValue) {
          i += 1
        }
        let fromX = cols[first].x
        let toX = cols[i].x
        if (first === i) {
          let stub = PARTIAL_BEAM_UNITS * STAFF_UNIT
          if (first === 0) {
            toX += stub
          } else {
            fromX -= stub
          }
        }
        beams.push({
          key: `beam-${level}-${cols[first].key}`,
          level,
          fromX,
          toX,
          y: beamY,
          stemDir,
        })
      }
    }
  }

  return { columns, beams }
}
