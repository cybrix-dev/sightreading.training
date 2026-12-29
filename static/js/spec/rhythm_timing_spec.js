import {RhythmRecorder, judgeLine, matchHits, toleranceOf} from "st/rhythm_timing"
import {RHYTHM_LEVELS, BEAT, parseLine, withNotes, randomLine, tickDuration} from "st/rhythms"

describe("rhythm timing", function() {
  const BPM = 60 // a beat is a second

  let toTicks = (ms, bpm=BPM) => ms / tickDuration(bpm)
  let notesOf = line => line.events.filter(event => !event.rest)

  // Plays all the notes of a line until their end. offsets: how late they are in milliseconds,
  // null to leave one out
  let play = (line, offsets=[], bpm=BPM) => notesOf(line)
    .map(({start, duration}, idx) => {
      let offset = offsets[idx] === undefined ? 0 : offsets[idx]
      return offset == null ? null : { ticks: start + toTicks(offset, bpm), end: start + duration - 1 }
    })
    .filter(hit => hit)

  // hits at beats, they are short
  let hitsAt = (...beats) => beats.map(beat => ({ ticks: beat * BEAT, end: beat * BEAT + 1 }))

  let results = ({events}) => events.map(({result}) => result || "-").join(" ")

  describe("for notes", function() {
    let line = parseLine(4, "4 4 2 | 4 4r 4 4")

    it("is perfect when everything is right", function() {
      let judged = judgeLine(line, play(line), BPM)

      expect(results(judged)).toBe("right right right right - right right")
      expect(judged.isPerfect).toBe(true)
      expect(judged.extra).toEqual([])
      expect(judged.tendency).toBe(0)
      expect(judged.counts).toEqual({
        right: 6, early: 0, late: 0, wrong: 0, missed: 0, extra: 0, short: 0, ringing: 0
      })
    })

    it("knows what's too early and too late", function() {
      let judged = judgeLine(line, play(line, [99, 101, -99, -101, 0, 300]), BPM)

      expect(results(judged)).toBe("right late right early - right late")
      expect(judged.events[1].offset).toBe(101)
      expect(judged.events[3].offset).toBe(-101)
      expect(judged.isPerfect).toBe(false)
      expect(judged.counts).toEqual(jasmine.objectContaining({ right: 3, early: 1, late: 2, missed: 0, extra: 0 }))
    })

    it("is more strict when they are fast", function() {
      let tolerance = (bpm, text) => Math.round(toleranceOf(parseLine(4, text), bpm))

      expect(tolerance(60, "4 4 4 4")).toBe(100)
      expect(tolerance(120, "8 8 4 4 4")).toBe(100)
      expect(tolerance(60, "16 16 16 16 2.")).toBe(100)
      expect(tolerance(120, "16 16 16 16 2.")).toBe(50)
      expect(tolerance(120, "8t 8t 8t 2.")).toBe(67)
      // rests don't matter
      expect(tolerance(120, "4. 8r 2")).toBe(100)
    })

    it("still knows the others when one is left out", function() {
      expect(results(judgeLine(line, play(line, [0, null, 20]), BPM))).toBe("right missed right right - right right")
      expect(results(judgeLine(line, play(line, [null]), BPM))).toBe("missed right right right - right right")

      let sixteenths = parseLine(4, "16 16 16 16 16 16 16 16 2")
      expect(results(judgeLine(sixteenths, play(sixteenths, [0, 0, null, 0, 0, null]), BPM)))
        .toBe("right right missed right right missed right right right")
    })

    it("finds what doesn't belong to a note", function() {
      let judged = judgeLine(line, [...play(line).slice(0, 3), ...hitsAt(3.25), ...play(line).slice(3)], BPM)

      expect(results(judged)).toBe("right right right right - right right")
      expect(judged.extra.map(ticks => ticks / BEAT)).toEqual([3.25])
      expect(judged.isPerfect).toBe(false)

      // a half note that's played like two quarter notes
      judged = judgeLine(parseLine(4, "2 2"), hitsAt(0, 1, 2), BPM)
      expect(results(judged)).toBe("right right")
      expect(judged.extra).toEqual([BEAT])

      // in a rest
      judged = judgeLine(parseLine(4, "4 4r 2"), hitsAt(0, 1, 2), BPM)
      expect(results(judged)).toBe("right - right")
      expect(judged.extra).toEqual([BEAT])
    })

    it("sees that a long note was too short", function() {
      // the next one comes a beat early
      let judged = judgeLine(parseLine(4, "2 4 4"), hitsAt(0, 1, 3), BPM)
      expect(results(judged)).toBe("right early right")
      expect(judged.events[1].offset).toBe(-1000)
      expect(judged.extra).toEqual([])
    })

    it("only misses one note when everything after it is a beat late", function() {
      let judged = judgeLine(parseLine(4, "4 4 4 4 | 4 4 4 4"), hitsAt(1, 2, 3, 4, 5, 6, 7), BPM)
      expect(results(judged)).toBe("missed right right right right right right right")
    })

    it("doesn't count what was played while counting in, or after the end", function() {
      let judged = judgeLine(line, [...hitsAt(-4, -3, -2, -1), ...play(line), ...hitsAt(8, 8.2)], BPM)
      expect(judged.isPerfect).toBe(true)

      // but the first note can be early, and the last one late
      judged = judgeLine(line, play(line, [-150, 0, 0, 0, 0, 150]), BPM)
      expect(results(judged)).toBe("early right right right - right late")

      let eighths = parseLine(4, "2 4 8 8")
      judged = judgeLine(eighths, play(eighths, [0, 0, 0, 550]), BPM)
      expect(results(judged)).toBe("right right right late")
    })

    it("knows which measures were right", function() {
      let line = parseLine(4, "4 4 2 | 2 4 4 | 1r | 4 4 4 4")
      let measures = hits => judgeLine(line, hits, BPM).measures

      expect(measures(play(line))).toEqual([true, true, true, true])
      expect(measures([])).toEqual([false, false, true, false])
      // the second note of the second measure
      expect(measures(play(line, [0, 0, 0, 0, null]))).toEqual([true, false, true, true])
      // hints don't matter
      expect(measures(play(line).map(hit => ({ ...hit, end: hit.ticks + 1 })))).toEqual([true, true, true, true])

      // something in the measure with the rest
      expect(measures([...play(line).slice(0, 6), ...hitsAt(10), ...play(line).slice(6)])).toEqual([true, true, false, true])
      // the first note of a measure belongs to it, even if it's played before the barline
      expect(measures(play(line, [0, 0, 0, -150]))).toEqual([true, false, true, true])
    })

    it("works when nothing was played", function() {
      let judged = judgeLine(line, [], BPM)
      expect(results(judged)).toBe("missed missed missed missed - missed missed")
      expect(judged.tendency).toBe(null)
      expect(judged.isPerfect).toBe(false)
    })

    it("knows if it was usually early or late", function() {
      expect(judgeLine(line, play(line, [30, 50, 40, 40, 30, 50]), BPM).tendency).toBe(40)
      expect(judgeLine(line, play(line, [-120, -80, -100, -100, -90, -110]), BPM).tendency).toBe(-100)
      // one that was read wrong doesn't change it
      expect(judgeLine(line, play(line, [20, 20, 20, 20, 20, 700]), BPM).tendency).toBe(20)
    })
  })

  describe("for holding", function() {
    // releases the notes at beats
    let release = (line, ends) => play(line).map((hit, idx) => ({ ...hit, end: ends[idx] * BEAT }))

    it("tells when a long note was released early", function() {
      let line = parseLine(4, "2 4 4 | 1")
      let short = ends => judgeLine(line, release(line, ends), BPM).events.map(({isShort}) => isShort)

      // half a beat is fine, and quarter notes don't have to be held
      expect(short([1.5, 2.1, 3.1, 7.5])).toEqual([false, false, false, false])
      expect(short([1.4, 2.1, 3.1, 5])).toEqual([true, false, false, true])
      expect(short([2, 3, 4, Infinity])).toEqual([false, false, false, false])
    })

    it("tells when a note can be heard in a rest", function() {
      let line = parseLine(4, "4 4r 4 8 8r | 2 2r")
      let ringing = ends => judgeLine(line, release(line, ends), BPM).events
        .filter(event => "isRinging" in event).map(({isRinging}) => isRinging)

      expect(ringing([1, 3, 3.5, 6])).toEqual([false, false, false])
      // a quarter of a beat is fine
      expect(ringing([1.25, 3, 3.75, 6.25])).toEqual([false, false, false])
      expect(ringing([1.3, 3, 3.8, 6.3])).toEqual([true, true, true])
      expect(ringing([1, 3, 3.5, Infinity])).toEqual([false, false, true])
    })

    it("is only a hint", function() {
      let line = parseLine(4, "2 4 4r")
      let judged = judgeLine(line, release(line, [0.5, 4]), BPM)

      expect(judged.counts).toEqual(jasmine.objectContaining({ right: 2, short: 1, ringing: 1 }))
      expect(judged.isPerfect).toBe(true)
    })

    it("doesn't say that notes played in a rest are heard there", function() {
      let judged = judgeLine(parseLine(4, "4 4r 2"), [...hitsAt(0), { ticks: BEAT, end: 2 * BEAT }, ...hitsAt(2)], BPM)
      expect(judged.events[1].isRinging).toBe(false)
      expect(judged.extra).toEqual([BEAT])
    })
  })

  describe("recording", function() {
    let recorder

    beforeEach(function() {
      recorder = new RhythmRecorder(BPM)
    })

    it("remembers when keys are pressed and released", function() {
      recorder.press("C5", 0)
      recorder.release("C5", 10)
      recorder.press("C5", 12)
      expect(recorder.hits).toEqual([{ ticks: 0, end: 10 }, { ticks: 12, end: Infinity }])
    })

    it("can use different keys that overlap", function() {
      recorder.press("C5", 0)
      recorder.press("D5", 12)
      recorder.release("C5", 13)
      recorder.release("D5", 20)
      expect(recorder.hits).toEqual([{ ticks: 0, end: 13 }, { ticks: 12, end: 20 }])
    })

    it("takes a chord for a single hit", function() {
      recorder.press("C5", 0)
      recorder.press("E5", toTicks(15))
      recorder.press("G5", toTicks(35))
      recorder.release("E5", 5)
      recorder.release("C5", 8)
      expect(recorder.hits).toEqual([{ ticks: 0, end: Infinity }])

      // until the last key is released
      recorder.release("G5", 9)
      expect(recorder.hits).toEqual([{ ticks: 0, end: 9 }])

      recorder.press("C5", 12)
      recorder.press("E5", 12 + toTicks(50))
      expect(recorder.hits.length).toBe(3)
    })

    it("doesn't mind if a release is missing", function() {
      recorder.release("C5", 1)
      recorder.press("C5", 2)
      recorder.press("C5", 8)
      expect(recorder.hits).toEqual([{ ticks: 2, end: 8 }, { ticks: 8, end: Infinity }])
    })

    it("keeps separate hits with pitches when notes matter", function() {
      let pitched = new RhythmRecorder(BPM, { withNotes: true })
      pitched.press("C5", 0)
      pitched.press("D5", toTicks(15))
      pitched.release("C5", 10)
      pitched.release("D5", 14)

      expect(pitched.hits).toEqual([
        { ticks: 0, end: 10, note: "C5" },
        { ticks: toTicks(15), end: 14, note: "D5" },
      ])
    })
  })

  describe("with pitches", function() {
    let melody = withNotes(parseLine(4, "4 4 2 | 4 4r 4 4"), ["C5", "D5", "E5", "F5", "G5", "C5"], "right")

    let playPitched = (notes, offsets=[]) => notesOf(melody).map(({start, duration, note}, idx) => {
      let played = notes[idx] === undefined ? note : notes[idx]
      let offset = offsets[idx] === undefined ? 0 : offsets[idx]
      return played == null ? null : {
        ticks: start + toTicks(offset),
        end: start + duration - 1,
        note: played,
      }
    }).filter(hit => hit)

    it("is perfect only when pitch and timing are both right", function() {
      let judged = judgeLine(melody, playPitched([]), BPM)
      expect(results(judged)).toBe("right right right right - right right")
      expect(judged.isPerfect).toBe(true)
      expect(judged.measures).toEqual([true, true])
      expect(judged.counts.wrong).toBe(0)
    })

    it("marks wrong keys and wrong octaves as wrong", function() {
      let judged = judgeLine(melody, playPitched(["C5", "E5", "E5", "F5", "G4", "C5"]), BPM)
      expect(results(judged)).toBe("right wrong right right - wrong right")
      expect(judged.events[1].played).toBe("E5")
      expect(judged.events[5].played).toBe("G4")
      expect(judged.counts.wrong).toBe(2)
      expect(judged.isPerfect).toBe(false)
      expect(judged.measures).toEqual([false, false])
    })

    it("excludes wrong keys from the timing tendency", function() {
      let judged = judgeLine(melody, playPitched(["D5", "E5", "F5", "G5", "C5", "D5"]), BPM)
      expect(judged.tendency).toBe(null)
    })

    it("prefers the right key when a neighbor key is grazed at the same time", function() {
      let hits = playPitched([])
      // accidentally grazed C5 slightly before hitting D5 on beat 1
      hits.splice(1, 0, { ticks: BEAT - toTicks(10), end: BEAT, note: "C5" })
      hits[2].ticks = BEAT + toTicks(15)

      let judged = judgeLine(melody, hits, BPM)
      expect(results(judged)).toBe("right right right right - right right")
      expect(judged.extra).toEqual([BEAT - toTicks(10)])
      expect(judged.isPerfect).toBe(false)
    })
  })

  // a part of the notes is left out, and all of them are a bit off
  it("finds the right notes in random lines", function() {
    let random = 7
    let next = () => (random = (random * 16807) % 2147483647) / 2147483647

    for (let level of RHYTHM_LEVELS) {
      for (let i = 0; i < 20; i++) {
        let line = randomLine(level)
        let notes = notesOf(line)
        let isPlayed = notes.map(() => next() > 0.15)

        let hits = notes
          .map(note => ({ note, ticks: note.start + (next() - 0.5) * 0.15 * BEAT }))
          .filter((hit, idx) => isPlayed[idx])

        let found = matchHits(notes, hits).map(hit => hit && hit.note)
        expect(found).withContext(`${level.id}: ${line.text}`)
          .toEqual(notes.map((note, idx) => isPlayed[idx] ? note : null))
      }
    }
  })
})
