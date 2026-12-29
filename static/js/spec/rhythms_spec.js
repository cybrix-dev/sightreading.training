import {
  RHYTHM_LEVELS, MEASURE_COUNT, BEAT, parseLine, randomLine,
  loadRhythmSettings, saveRhythmSettings
} from "st/rhythms"

describe("rhythms", function() {
  const LINE_COUNT = 60

  let level = id => RHYTHM_LEVELS.find(level => level.id == id)
  let measuresOf = line => line.text.split(" | ")

  // if the notes are in a measure in this order
  let has = (measure, notes) => ` ${measure} `.includes(` ${notes} `)

  // random lines for every level, each one is created after the one before
  let eachLine = fn => {
    for (let level of RHYTHM_LEVELS) {
      let line
      for (let i = 0; i < LINE_COUNT; i++) {
        let previous = line
        line = randomLine(level, previous)
        fn(level, line, `${level.id}, ${line.beats}/4: ${line.text}`, previous)
      }
    }
  }

  describe("lines", function() {
    it("know when notes start and how long they are", function() {
      let line = parseLine(4, "1 | 2. 4r | 4. 8 8 16 16 4 | 8t 8t 8t 8. 16 2r")

      expect(line.length).toBe(4 * 4 * BEAT)
      expect(line.events.map(event => event.duration)).toEqual([
        48, 36, 12, 18, 6, 6, 3, 3, 12, 4, 4, 4, 9, 3, 24
      ])
      expect(line.events.map(event => event.start)).toEqual([
        0, 48, 84, 96, 114, 120, 126, 129, 132, 144, 148, 152, 156, 165, 168
      ])

      expect(line.events[1]).toEqual({
        start: 48, duration: 36, name: "2.", value: 2, dotted: true, triplet: false, rest: false
      })
      expect(line.events[2].rest).toBe(true)
      expect(line.events[9].triplet).toBe(true)
      expect(line.shortest).toBe(3)
    })

    it("only have full measures", function() {
      expect(() => parseLine(4, "4 4 4")).toThrowError(/beats/)
      expect(() => parseLine(4, "4 4 4 8")).toThrowError(/beats/)
      expect(() => parseLine(4, "2 2 4 | 4 2")).toThrowError(/beats/)
      expect(() => parseLine(3, "4 4 4 | 2.")).not.toThrow()
    })
  })

  describe("levels", function() {
    it("add one thing at a time", function() {
      expect(RHYTHM_LEVELS.length).toBe(16)
      expect(new Set(RHYTHM_LEVELS.map(({id}) => id)).size).toBe(16)

      RHYTHM_LEVELS.forEach((level, idx) => {
        // it's the time signature in one of them
        expect(level.patterns.length).withContext(level.id).toBe(
          { "three-four": 0, "eighth-rests": 2, "eighths-and-sixteenths": 2 }[level.id] ?? 1
        )

        // what's new is known from then on
        let next = RHYTHM_LEVELS[idx + 1]
        if (next) {
          expect(next.known.map(({text}) => text)).withContext(level.id)
            .toEqual([...level.known, ...level.patterns].map(({text}) => text))
        }
      })
    })

    it("have four full measures", function() {
      eachLine((level, line, context) => {
        // anything else throws an error
        expect(measuresOf(line).length).withContext(context).toBe(MEASURE_COUNT)
        expect(line.length).withContext(context).toBe(MEASURE_COUNT * line.beats * BEAT)
        expect(level.beats).withContext(context).toContain(line.beats)
        expect(line.shortest).withContext(context).toBe(level.shortest)
      })
    })

    it("have what's new in every line", function() {
      eachLine((level, line, context) => {
        if (!level.patterns.length) { return }

        let count = measuresOf(line).filter(measure =>
          level.patterns.some(({text}) => has(measure, text))
        ).length

        let isWholeMeasure = level.patterns[0].beats == 4
        expect(count).withContext(context).toBeGreaterThanOrEqual(isWholeMeasure ? 1 : 2)
      })

      expect(randomLine(level("three-four")).beats).toBe(3)
    })

    it("only have what's known otherwise", function() {
      eachLine((level, line, context) => {
        let names = [...level.known, ...level.patterns].flatMap(({text}) => text.split(" "))
        let used = measuresOf(line).flatMap(measure => measure.split(" "))
        expect(used.filter(name => !names.includes(name))).withContext(context).toEqual([])
      })
    })

    it("use everything that's known", function() {
      let used = new Set()

      for (let i = 0; i < 1000; i++) {
        let line = randomLine(level("triplets"))
        for (let {text} of level("triplets").known) {
          if (measuresOf(line).some(measure => has(measure, text))) { used.add(text) }
        }
      }

      expect(level("triplets").known.map(({text}) => text).filter(text => !used.has(text))).toEqual([])
    })

    it("are written like in music", function() {
      eachLine((level, line, context) => {
        let {events, beats} = line
        let mistakes = []

        events.forEach((event, idx) => {
          if (event.rest && events[idx + 1]?.rest) {
            mistakes.push("should be a longer rest")
          }

          let start = event.start % (beats * BEAT)
          let end = start + event.duration

          // unless it's inside of a long note
          if (beats == 4 && event.duration < 3 * BEAT && start < 2 * BEAT && end > 2 * BEAT) {
            mistakes.push("the middle of the measure can't be seen")
          }

          if (beats == 3 && event.rest && event.value == 2) {
            mistakes.push("should be two quarter rests")
          }
        })

        expect(mistakes).withContext(context).toEqual([])
      })
    })

    it("start with a note, and have something to play at the end", function() {
      eachLine((level, line, context) => {
        expect(line.events[0].rest).withContext(context).toBe(false)
        expect(measuresOf(line)[MEASURE_COUNT - 1]).withContext(context).not.toBe("1r")
      })
    })

    it("don't repeat themselves", function() {
      eachLine((level, line, context, previous) => {
        // there's only one possible line in the first level
        if (level.id == "quarter-notes") {
          expect(line.text).toBe("4 4 4 4 | 4 4 4 4 | 4 4 4 4 | 4 4 4 4")
          return
        }

        let measures = measuresOf(line)
        expect(measures.some((measure, idx) => measure == measures[idx - 1])).withContext(context).toBe(false)

        if (previous && previous.beats == line.beats) {
          expect(line.text).withContext(context).not.toBe(previous.text)
        }
      })
    })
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
      spyOn(console, "warn")
    })

    afterEach(function() {
      globalThis.window = originalWindow
    })

    it("start with the first level", function() {
      expect(loadRhythmSettings()).toEqual({ level: RHYTHM_LEVELS[0], bpm: 60, showCounting: true, showCursor: true })
    })

    it("are remembered", function() {
      let settings = { level: level("syncopation"), bpm: 84, showCounting: false, showCursor: false }
      saveRhythmSettings({ ...settings, line: "something else" })

      expect(loadRhythmSettings()).toEqual(settings)
      expect(JSON.parse(stored["rhythm:settings"])).toEqual({
        level: "syncopation", bpm: 84, showCounting: false, showCursor: false
      })
    })

    it("ignore what doesn't make sense", function() {
      stored["rhythm:settings"] = JSON.stringify({ level: "polyrhythms", bpm: 5000, showCounting: "maybe", showCursor: null })
      expect(loadRhythmSettings()).toEqual({ level: RHYTHM_LEVELS[0], bpm: 120, showCounting: true, showCursor: true })

      stored["rhythm:settings"] = "nonsense"
      expect(loadRhythmSettings()).toEqual({ level: RHYTHM_LEVELS[0], bpm: 60, showCounting: true, showCursor: true })
    })
  })
})
