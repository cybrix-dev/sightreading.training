import {KeySignature} from "st/music"
import {SongNote} from "st/song_note_list"
import {
  HEAD_CENTER_OFFSET,
  BAR_LEFT_OFFSET,
  BAR_PLAYHEAD_OFFSET,
  getPlayheadOffset,
  quantizeNoteDuration,
  computeMeasureAccidentals,
  computePageWindow,
  layoutSongNotation,
} from "st/song_notation"

describe("st.song_notation", function() {
  it("quantizes raw MIDI durations cleanly to musical note values", function() {
    expect(quantizeNoteDuration(4.0)).toEqual({ value: 1, dotted: false, beats: 4 })
    expect(quantizeNoteDuration(3.6)).toEqual({ value: 1, dotted: false, beats: 4 })
    expect(quantizeNoteDuration(3.0)).toEqual({ value: 2, dotted: true, beats: 3 })
    expect(quantizeNoteDuration(2.0)).toEqual({ value: 2, dotted: false, beats: 2 })
    expect(quantizeNoteDuration(1.5)).toEqual({ value: 4, dotted: true, beats: 1.5 })
    // Slightly detached MIDI quarter note (0.9 beats) -> quarter note
    expect(quantizeNoteDuration(0.9)).toEqual({ value: 4, dotted: false, beats: 1 })
    expect(quantizeNoteDuration(0.75)).toEqual({ value: 8, dotted: true, beats: 0.75 })
    expect(quantizeNoteDuration(0.45)).toEqual({ value: 8, dotted: false, beats: 0.5 })
    expect(quantizeNoteDuration(0.24)).toEqual({ value: 16, dotted: false, beats: 0.25 })
    expect(quantizeNoteDuration(0.12)).toEqual({ value: 32, dotted: false, beats: 0.125 })
  })

  it("tracks in-measure accidentals and resets them across barlines", function() {
    let keyC = KeySignature.forCount(0)
    let n1 = new SongNote("F#5", 0, 1)
    let n2 = new SongNote("F#5", 1, 1) // same measure -> no repeated sharp
    let n3 = new SongNote("F5", 2, 1)  // same measure -> natural cancels sharp
    let n4 = new SongNote("F#5", 4, 1) // next measure -> sharp needed again

    let map = computeMeasureAccidentals([n1, n2, n3, n4], keyC, 4)
    expect(map.get(n1)).toBe(1)
    expect(map.get(n2)).toBeNull()
    expect(map.get(n3)).toBe(0)
    expect(map.get(n4)).toBe(1)

    // In F major (1 flat: Bb), Bb5 needs no accidental, B5 needs natural
    let keyF = KeySignature.forCount(-1)
    let bFlat = new SongNote("Bb5", 0, 1)
    let bNat = new SongNote("B5", 1, 1)
    let mapF = computeMeasureAccidentals([bFlat, bNat], keyF, 4)
    expect(mapF.get(bFlat)).toBeNull()
    expect(mapF.get(bNat)).toBe(0)
  })

  it("groups simultaneous chord notes, offsets seconds, and sets stem direction", function() {
    let keyC = KeySignature.forCount(0)
    // Low chord C5 + D5 (a second!) on treble staff (upperRow=45, lowerRow=37, mid=41)
    let c5 = new SongNote("C5", 0, 1)
    let d5 = new SongNote("D5", 0.01, 1)
    let high = new SongNote("E6", 1, 1) // above mid line -> stem down

    let { columns } = layoutSongNotation({
      notes: [c5, d5, high],
      keySignature: keyC,
      upperRow: 45,
      lowerRow: 37,
      beatsPerMeasure: 4,
      pixelsPerBeat: 100,
    })

    expect(columns.length).toBe(2)
    expect(columns[0].notes.length).toBe(2)
    expect(columns[0].stemDir).toBe(-1) // stems up
    expect(columns[0].notes[0].headOffset).toBe(0)
    expect(columns[0].notes[1].headOffset).toBe(1) // second offset to the right

    expect(columns[1].stemDir).toBe(1) // high note -> stem down
  })

  it("beams consecutive eighth and sixteenth notes within the same beat", function() {
    let keyC = KeySignature.forCount(0)
    let notes = [
      new SongNote("C5", 0, 0.5),
      new SongNote("D5", 0.5, 0.25),
      new SongNote("E5", 0.75, 0.25),
      // Beat 2: lone eighth note followed by rest -> should not beam
      new SongNote("G5", 1, 0.5),
      new SongNote("A5", 2, 1),
    ]

    let { columns, beams } = layoutSongNotation({
      notes,
      keySignature: keyC,
      upperRow: 45,
      lowerRow: 37,
      beatsPerMeasure: 4,
      pixelsPerBeat: 100,
    })

    expect(columns[0].isBeamed).toBe(true)
    expect(columns[1].isBeamed).toBe(true)
    expect(columns[2].isBeamed).toBe(true)
    expect(columns[3].isBeamed).toBe(false)
    expect(columns[3].flagCount).toBe(1)

    // Primary level-0 beam across beat 1 + secondary level-1 beam across the two 16ths
    expect(beams.some(b => b.level === 0)).toBe(true)
    expect(beams.some(b => b.level === 1)).toBe(true)
  })

  it("computes page mode measure windows accurately", function() {
    let win = computePageWindow({
      beat: 0,
      width: 900,
      pixelsPerBeat: 100,
      beatsPerMeasure: 4,
    })
    // Available ~858px / 400px per measure = 2 measures per page (8 beats)
    expect(win.measuresPerPage).toBe(2)
    expect(win.pageBeats).toBe(8)
    expect(win.pageIndex).toBe(0)
    expect(win.startBeat).toBe(0)
    expect(win.endBeat).toBe(8)
    expect(win.firstMeasure).toBe(1)
    expect(win.lastMeasure).toBe(2)

    let page2 = computePageWindow({
      beat: 9.5,
      width: 900,
      pixelsPerBeat: 100,
      beatsPerMeasure: 4,
    })
    expect(page2.pageIndex).toBe(1)
    expect(page2.startBeat).toBe(8)
    expect(page2.endBeat).toBe(16)
    expect(page2.firstMeasure).toBe(3)
    expect(page2.lastMeasure).toBe(4)

    // Very narrow viewport still shows at least 1 measure per page
    let narrow = computePageWindow({
      beat: 0,
      width: 200,
      pixelsPerBeat: 100,
      beatsPerMeasure: 4,
    })
    expect(narrow.measuresPerPage).toBe(1)
  })

  it("aligns the playhead onto the notehead center in notes mode and onto the bar head in bars mode", function() {
    expect(getPlayheadOffset("notes")).toBe(HEAD_CENTER_OFFSET)
    expect(getPlayheadOffset("bars")).toBe(BAR_PLAYHEAD_OFFSET)
    expect(getPlayheadOffset("bars")).toBeGreaterThan(BAR_LEFT_OFFSET)
  })
})
