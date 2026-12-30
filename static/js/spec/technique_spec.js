import {
  TECHNIQUE_EXERCISES,
  TECHNIQUE_STAGES,
  TECHNIQUE_BEATS,
  TECHNIQUE_MEASURES,
  DEFAULT_TECHNIQUE_BPM,
  keyboardRangeForExercise,
  loadTechniqueSettings,
  saveTechniqueSettings,
} from "st/technique"
import {BEAT, MIN_BPM, MAX_BPM} from "st/rhythms"
import {parseNote, noteStaffOffset} from "st/music"
import {scheduleLine} from "st/rhythm_clock"

describe("technique curriculum", function() {
  it("defines 14 unique exercises across the 4 stages", function() {
    expect(TECHNIQUE_EXERCISES.length).toBe(14)
    expect(new Set(TECHNIQUE_EXERCISES.map(ex => ex.id)).size).toBe(14)

    for (let stage of TECHNIQUE_STAGES) {
      expect(TECHNIQUE_EXERCISES.some(ex => ex.stage == stage)).withContext(stage).toBe(true)
    }

    expect(TECHNIQUE_EXERCISES.filter(ex => ex.staff == "grand").length).toBe(6)
    expect(TECHNIQUE_EXERCISES.filter(ex => ex.staff == "treble").length).toBe(4)
    expect(TECHNIQUE_EXERCISES.filter(ex => ex.staff == "bass").length).toBe(4)
  })

  it("fills four full 4/4 measures per hand with valid notes and fingers 1-5", function() {
    let measureLength = TECHNIQUE_BEATS * BEAT
    let fullLength = TECHNIQUE_MEASURES * measureLength

    for (let ex of TECHNIQUE_EXERCISES) {
      expect(ex.beats).withContext(ex.id).toBe(TECHNIQUE_BEATS)
      expect(ex.length).withContext(ex.id).toBe(fullLength)

      let hands = ex.hand == "both" ? ["right", "left"] : [ex.hand]
      for (let hand of hands) {
        let voice = ex.events.filter(event => event.hand == hand)
        expect(voice.length).withContext(`${ex.id} ${hand}`).toBeGreaterThan(0)

        let expectedStart = 0
        for (let event of voice) {
          expect(event.start).withContext(`${ex.id} ${hand}`).toBe(expectedStart)
          expect(event.duration).withContext(`${ex.id} ${hand}`).toBeGreaterThan(0)
          expect(event.finger).withContext(`${ex.id} ${hand}`).toBeGreaterThanOrEqual(1)
          expect(event.finger).withContext(`${ex.id} ${hand}`).toBeLessThanOrEqual(5)
          expect(Number.isInteger(event.finger)).withContext(`${ex.id} ${hand}`).toBe(true)
          expect(event.clef).withContext(`${ex.id} ${hand}`).toBe(hand == "right" ? "treble" : "bass")
          // Every pitch must stay within the white-key piano soundfont range (C4..G6)
          let pitch = parseNote(event.note)
          expect(pitch).withContext(`${ex.id} ${event.note}`).toBeGreaterThanOrEqual(parseNote("C4"))
          expect(pitch).withContext(`${ex.id} ${event.note}`).toBeLessThanOrEqual(parseNote("G6"))
          expectedStart += event.duration
        }

        expect(expectedStart).withContext(`${ex.id} ${hand}`).toBe(fullLength)
      }
    }
  })

  it("uses identical fingers in both hands for contrary motion and octaves for parallel motion", function() {
    let contrary = TECHNIQUE_EXERCISES.find(ex => ex.id == "both-contrary")
    let rh = contrary.events.filter(e => e.hand == "right")
    let lh = contrary.events.filter(e => e.hand == "left")
    expect(rh.map(e => e.finger)).toEqual(lh.map(e => e.finger))

    let parallel = TECHNIQUE_EXERCISES.find(ex => ex.id == "both-parallel")
    let prh = parallel.events.filter(e => e.hand == "right")
    let plh = parallel.events.filter(e => e.hand == "left")
    expect(prh.map((e, i) => parseNote(e.note) - parseNote(plh[i].note))).toEqual(prh.map(() => 12))
  })

  it("keeps thumb-under drills on the 1-2-3-1-2-1-3-2 pattern", function() {
    for (let id of ["rh-thumb-under", "lh-thumb-under"]) {
      let ex = TECHNIQUE_EXERCISES.find(item => item.id == id)
      expect(ex.events.slice(0, 8).map(e => e.finger)).withContext(id).toEqual([1, 2, 3, 1, 2, 1, 3, 2])
    }
  })

  it("keeps left and right hand pitch ranges strictly separated on two-hand drills", function() {
    for (let ex of TECHNIQUE_EXERCISES.filter(item => item.hand == "both")) {
      let leftMax = Math.max(...ex.events.filter(e => e.hand == "left").map(e => parseNote(e.note)))
      let rightMin = Math.min(...ex.events.filter(e => e.hand == "right").map(e => parseNote(e.note)))
      expect(leftMax).withContext(ex.id).toBeLessThan(rightMin)
    }
  })

  it("builds Hanon No. 1, No. 2, and No. 5 in octaves with smooth transitions", function() {
    for (let id of ["hanon-1", "hanon-2", "hanon-5"]) {
      let ex = TECHNIQUE_EXERCISES.find(item => item.id == id)
      let rh = ex.events.filter(e => e.hand == "right")
      let lh = ex.events.filter(e => e.hand == "left")

      expect(rh.length).withContext(id).toBe(lh.length)
      // Hands play in strict octaves at identical times
      for (let i = 0; i < rh.length; i++) {
        expect(rh[i].start).withContext(`${id}[${i}]`).toBe(lh[i].start)
        expect(parseNote(rh[i].note) - parseNote(lh[i].note)).withContext(`${id}[${i}]`).toBe(12)
      }

      // Every note-to-note interval in RH stays within a comfortable sixth (<= 5 diatonic steps)
      for (let i = 1; i < rh.length; i++) {
        let diatonicJump = Math.abs(noteStaffOffset(rh[i].note) - noteStaffOffset(rh[i - 1].note))
        expect(diatonicJump).withContext(`${id} step ${i}`).toBeLessThanOrEqual(5)
      }

      // Resolves on tonic C
      expect(rh[rh.length - 1].note).withContext(id).toBe("C5")
      expect(lh[lh.length - 1].note).withContext(id).toBe("C4")
    }
  })

  it("keeps all notes inside the chosen keyboard range", function() {
    for (let ex of TECHNIQUE_EXERCISES) {
      let {lower, upper} = keyboardRangeForExercise(ex)
      for (let event of ex.events) {
        let pitch = parseNote(event.note)
        expect(pitch).withContext(`${ex.id} ${event.note}`).toBeGreaterThanOrEqual(parseNote(lower))
        expect(pitch).withContext(`${ex.id} ${event.note}`).toBeLessThanOrEqual(parseNote(upper))
      }
    }
  })

  it("schedules polyphonic playback for two-hand exercises via RhythmClock", function() {
    let hanon1 = TECHNIQUE_EXERCISES.find(ex => ex.id == "hanon-1")
    let sounds = scheduleLine(hanon1, true)
    let firstNotes = sounds.filter(s => s.sound == "note" && s.ticks == 0)

    expect(firstNotes.map(s => s.pitch).sort((a, b) => a - b)).toEqual([parseNote("C4"), parseNote("C5")])
  })

  describe("settings", function() {
    let originalWindow, stored

    beforeEach(function() {
      stored = {}
      originalWindow = globalThis.window
      globalThis.window = {
        localStorage: {
          getItem: name => name in stored ? stored[name] : null,
          setItem: (name, value) => { stored[name] = String(value) },
          removeItem: name => { delete stored[name] },
        }
      }
    })

    afterEach(function() {
      globalThis.window = originalWindow
    })

    it("loads sensible defaults and persists changes", function() {
      let defaults = loadTechniqueSettings()
      expect(defaults.exercise).toBe(TECHNIQUE_EXERCISES[0])
      expect(defaults.bpm).toBe(DEFAULT_TECHNIQUE_BPM)
      expect(defaults.showCursor).toBe(true)
      expect(defaults.showFingers).toBe(true)

      saveTechniqueSettings({
        exercise: TECHNIQUE_EXERCISES[11],
        bpm: 72,
        showCursor: false,
        showFingers: false,
      })

      let loaded = loadTechniqueSettings()
      expect(loaded.exercise.id).toBe("hanon-1")
      expect(loaded.bpm).toBe(72)
      expect(loaded.showCursor).toBe(false)
      expect(loaded.showFingers).toBe(false)

      // clamps out-of-range tempo
      saveTechniqueSettings({
        exercise: TECHNIQUE_EXERCISES[0],
        bpm: 999,
        showCursor: true,
        showFingers: true,
      })
      expect(loadTechniqueSettings().bpm).toBe(MAX_BPM)

      saveTechniqueSettings({
        exercise: TECHNIQUE_EXERCISES[0],
        bpm: 5,
        showCursor: true,
        showFingers: true,
      })
      expect(loadTechniqueSettings().bpm).toBe(MIN_BPM)
    })
  })
})
