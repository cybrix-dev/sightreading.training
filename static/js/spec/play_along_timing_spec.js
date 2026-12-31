import {MultiTrackSong, SongNote} from "st/song_note_list"
import {
  PlayAlongRecorder,
  collectPracticeNotes,
  judgePlayAlong,
  evaluateLiveHit,
  collectNewlyMissedNotes,
  formatNoteResultTooltip,
  noteToleranceMs,
} from "st/play_along_timing"

describe("st.play_along_timing", function() {
  function makeChordSong() {
    let song = new MultiTrackSong()
    // Measure 1 (beats 0..4): RH C-E-G chord at beat 0 (half note), D5 at beat 2, E5 at beat 3
    // LH C4 at beat 0 (half note), G3 at beat 2 (half note)
    let rhC = song.pushWithTrack(new SongNote("C5", 0, 2), 0)
    let rhE = song.pushWithTrack(new SongNote("E5", 0, 2), 0)
    let rhG = song.pushWithTrack(new SongNote("G5", 0, 2), 0)
    let rhD = song.pushWithTrack(new SongNote("D5", 2, 1), 0)
    let rhE2 = song.pushWithTrack(new SongNote("E5", 3, 1), 0)

    let lhC = song.pushWithTrack(new SongNote("C4", 0, 2), 1)
    let lhG = song.pushWithTrack(new SongNote("G3", 2, 2), 1)

    return { song, rhC, rhE, rhG, rhD, rhE2, lhC, lhG }
  }

  it("evaluates simultaneous two-hand chords cleanly regardless of finger micro-order", function() {
    let { song, rhC, rhE, rhG, rhD, rhE2, lhC, lhG } = makeChordSong()
    let bpm = 60 // 1 beat = 1000 ms, tolerance = 100 ms = 0.1 beats
    let notes = collectPracticeNotes(song, {}, 0, 4)

    let recorder = new PlayAlongRecorder({ startBeat: 0, bpm })
    // Chord pressed in reverse order within ±30 ms
    recorder.press("G5", -0.02)
    recorder.press("C4", 0.0)
    recorder.press("E5", 0.015)
    recorder.press("C5", 0.03)
    recorder.release("G5", 1.9)
    recorder.release("C4", 1.9)
    recorder.release("E5", 1.9)
    recorder.release("C5", 1.9)

    recorder.press("D5", 2.02)
    recorder.press("G3", 1.98)
    recorder.release("D5", 2.9)
    recorder.release("G3", 3.9)

    recorder.press("E5", 3.01)
    recorder.release("E5", 3.9)

    let feedback = judgePlayAlong(notes, recorder.hits, { bpm, beatsPerMeasure: 4, startBeat: 0, endBeat: 4 })
    expect(feedback.isPerfect).toBe(true)
    expect(feedback.accuracy).toBe(100)
    expect(feedback.counts).toEqual({
      right: 7,
      early: 0,
      late: 0,
      wrong: 0,
      missed: 0,
      extra: 0,
      short: 0,
      ringing: 0,
    })
    expect(feedback.measures).toEqual([true])
    expect(feedback.noteResults[rhC.uid].result).toBe("right")
    expect(feedback.noteResults[rhE.uid].result).toBe("right")
    expect(feedback.noteResults[rhG.uid].result).toBe("right")
    expect(feedback.noteResults[rhD.uid].result).toBe("right")
    expect(feedback.noteResults[rhE2.uid].result).toBe("right")
    expect(feedback.noteResults[lhC.uid].result).toBe("right")
    expect(feedback.noteResults[lhG.uid].result).toBe("right")
  })

  it("classifies early, late, wrong, missed, extra, short, and tendency accurately", function() {
    let song = new MultiTrackSong()
    let n0 = song.pushWithTrack(new SongNote("C5", 0, 2), 0) // long note (2 beats)
    let n1 = song.pushWithTrack(new SongNote("D5", 2, 1), 0)
    let n2 = song.pushWithTrack(new SongNote("E5", 3, 1), 0)
    let n3 = song.pushWithTrack(new SongNote("F5", 4, 1), 0)
    let n4 = song.pushWithTrack(new SongNote("G5", 5, 1), 0)

    let bpm = 60 // 1000 ms/beat, tolerance = 100 ms = 0.1 beats
    let notes = collectPracticeNotes(song, {}, 0, 6)
    let recorder = new PlayAlongRecorder({ startBeat: 0, bpm })

    // n0: right (+20 ms) but released too early (at beat 0.8 vs stop 2.0) -> short
    recorder.press("C5", 0.02)
    recorder.release("C5", 0.8)

    // n1: early (-160 ms)
    recorder.press("D5", 1.84)
    recorder.release("D5", 2.8)

    // n2: late (+150 ms)
    recorder.press("E5", 3.15)
    recorder.release("E5", 3.9)

    // n3: wrong pitch (played F#5 at beat 4.01)
    recorder.press("F#5", 4.01)
    recorder.release("F#5", 4.9)

    // n4: missed (not played)

    // Extra hit at beat 1.0 (far from all notes)
    recorder.press("A5", 1.0)
    recorder.release("A5", 1.2)

    let feedback = judgePlayAlong(notes, recorder.hits, { bpm, beatsPerMeasure: 4, startBeat: 0, endBeat: 6 })
    expect(feedback.isPerfect).toBe(false)
    expect(feedback.counts).toEqual({
      right: 1,
      early: 1,
      late: 1,
      wrong: 1,
      missed: 1,
      extra: 1,
      short: 1,
      ringing: 0,
    })
    expect(feedback.accuracy).toBe(20)
    expect(feedback.noteResults[n0.uid]).toEqual({ result: "right", offset: 20, isShort: true })
    expect(feedback.noteResults[n1.uid]).toEqual({ result: "early", offset: -160, isShort: false })
    expect(feedback.noteResults[n2.uid]).toEqual({ result: "late", offset: 150, isShort: false })
    expect(feedback.noteResults[n3.uid]).toEqual({ result: "wrong", offset: 10, played: "F#5", isShort: false })
    expect(feedback.noteResults[n4.uid]).toEqual({ result: "missed" })
    // closeOffsets within 2*100ms: [+20, -160, +150] -> avg = +3.33 -> 3
    expect(feedback.tendency).toBe(3)
    expect(feedback.measures).toEqual([false, false])
  })

  it("ignores accompany and off tracks when collecting practice notes", function() {
    let { song } = makeChordSong()
    let modes = { 0: "practice", 1: "accompany" }
    let rhOnly = collectPracticeNotes(song, modes, 0, 4)
    expect(rhOnly.length).toBe(5)
    expect(rhOnly.every(n => n.note !== "C4" && n.note !== "G3")).toBe(true)

    let none = collectPracticeNotes(song, { 0: "off", 1: "accompany" }, 0, 4)
    expect(none.length).toBe(0)
  })

  it("compensates saved output latency and accepts early hits right before startBeat", function() {
    let song = new MultiTrackSong()
    let n0 = song.pushWithTrack(new SongNote("C5", 4, 1), 0)
    let bpm = 60 // 1000 ms/beat
    let notes = collectPracticeNotes(song, {}, 4, 5)

    // 80 ms output latency: hitting raw beat 4.08 corresponds to adjusted beat 4.00
    let recorder = new PlayAlongRecorder({ startBeat: 4, bpm, latencyMs: 80 })
    // Early count-in hit far before startBeat is ignored
    expect(recorder.press("C5", 2.0)).toBeNull()
    // Hit at 4.08 raw -> adjusted 4.00 -> right (0 ms)
    let hit = recorder.press("C5", 4.08)
    expect(hit).not.toBeNull()
    expect(hit.startBeat).toBeCloseTo(4.0, 5)

    let feedback = judgePlayAlong(notes, recorder.hits, { bpm, beatsPerMeasure: 4, startBeat: 4, endBeat: 5 })
    expect(feedback.counts.right).toBe(1)
    expect(feedback.noteResults[n0.uid].offset).toBe(0)
  })

  it("evaluates live hits and detects newly missed notes incrementally", function() {
    let song = new MultiTrackSong()
    let n0 = song.pushWithTrack(new SongNote("C5", 0, 1), 0)
    let n1 = song.pushWithTrack(new SongNote("D5", 1, 1), 0)
    let n2 = song.pushWithTrack(new SongNote("E5", 2, 1), 0)
    let bpm = 60 // match window = 0.35 beats
    let notes = collectPracticeNotes(song, {}, 0, 3)

    let live = {}
    let recorder = new PlayAlongRecorder({ startBeat: 0, bpm })

    // Hit n0 on time
    let h0 = recorder.press("C5", 0.03)
    let r0 = evaluateLiveHit(notes, live, h0, bpm)
    expect(r0.note).toBe(n0)
    expect(r0.entry).toEqual({ result: "right", offset: 30 })
    live[r0.note.uid] = r0.entry

    // Skip n1, advance playhead to beat 1.5 -> n1 is newly missed, n2 is not yet
    let missed = collectNewlyMissedNotes(notes, live, 1.5, bpm)
    expect(missed).toEqual([n1])
    live[n1.uid] = { result: "missed" }

    // Wrong pitch at beat 2.02 -> marks n2 as wrong
    let h2 = recorder.press("F5", 2.02)
    let r2 = evaluateLiveHit(notes, live, h2, bpm)
    expect(r2.note).toBe(n2)
    expect(r2.entry).toEqual({ result: "wrong", offset: 20, played: "F5" })
  })

  it("floors per-note tolerance so grace notes do not make tolerance unfair", function() {
    expect(noteToleranceMs(1, 60)).toBe(100)
    expect(noteToleranceMs(1 / 32, 120)).toBe(50)
  })

  it("formats localized note tooltips consistently", function() {
    let fakeT = (key, vars = {}) => `${key}:${JSON.stringify(vars)}`
    expect(formatNoteResultTooltip("C5", null, fakeT)).toBe("C5")
    expect(formatNoteResultTooltip("C5", { result: "right", offset: 5 }, fakeT))
      .toContain("play.note_tooltip.exact")
    expect(formatNoteResultTooltip("C5", { result: "late", offset: 140, isShort: true }, fakeT))
      .toContain("play.note_tooltip.short")
    expect(formatNoteResultTooltip("E5", { result: "wrong", played: "D5" }, fakeT))
      .toContain("play.note_tooltip.wrong_played")
  })
})
