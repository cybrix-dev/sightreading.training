import {
  LEVELS, levelNumber, levelLabel, startLevel, resolveSetup, createSetup, generateNotes,
  findLevel, restoreSetup, saveSetup, loadSetup, loadLevelKeys, nextLevel, previousLevel,
  loadAutoLevel, saveAutoLevel
} from "st/levels"
import {fixGeneratorSettings} from "st/generators"
import {GENERATORS} from "st/data"
import {parseNote} from "st/music"

describe("levels", function() {
  let find = id => LEVELS.find(l => l.id == id)

  // the setup of a level in each of its keys
  let setupsFor = level => level.keys.map(key => ({...startLevel(level), key}))

  // how a setup ends up after it's been used by the page and stored
  let roundtrip = setup => JSON.parse(JSON.stringify(createSetup(resolveSetup(setup))))

  it("has unique ids and numbers levels by position", function() {
    expect(new Set(LEVELS.map(l => l.id)).size).toBe(LEVELS.length)
    expect(levelNumber(LEVELS[0])).toBe(1)
    expect(levelNumber(LEVELS[LEVELS.length - 1])).toBe(LEVELS.length)
  })

  it("finds the levels before and after", function() {
    let last = LEVELS[LEVELS.length - 1]
    expect(nextLevel(LEVELS[0])).toBe(LEVELS[1])
    expect(previousLevel(LEVELS[1])).toBe(LEVELS[0])
    expect(previousLevel(last)).toBe(LEVELS[LEVELS.length - 2])
    expect(previousLevel(LEVELS[0])).toBe(undefined)
    expect(nextLevel(last)).toBe(undefined)
  })

  // see the comment on LEVELS
  it("adds a single new thing with every level", function() {
    let knownExercises = new Set()
    let mostAccidentals = 0

    for (let level of LEVELS) {
      let {id, keys, ...exercise} = level
      exercise = JSON.stringify(exercise)

      if (knownExercises.has(exercise)) {
        // one key with sharps and one with flats, at most one more than before
        let [count] = keys
        expect(keys).withContext(id).toEqual([count, -count])
        expect(count).withContext(id).toBeGreaterThan(0)
        expect(count).withContext(id).toBeLessThanOrEqual(mostAccidentals + 1)
        mostAccidentals = Math.max(mostAccidentals, count)
      } else {
        expect(keys).withContext(`${id} is a new exercise`).toEqual([0])
        knownExercises.add(exercise)
      }
    }
  })

  it("has notes with sharps or flats when the level is about them", function() {
    for (let level of LEVELS.filter(l => l.keys[0] != 0)) {
      let notes = setupsFor(level)
        .flatMap(setup => [...generateNotes(resolveSetup(setup), 300)].flat())

      expect(notes.some(note => /[#b]/.test(note))).withContext(level.id).toBe(true)
    }
  })

  it("generates valid notes for every level in all of its keys", function() {
    for (let level of LEVELS) {
      for (let setup of setupsFor(level)) {
        let context = `${level.id} in ${setup.key}`
        let resolved = resolveSetup(setup)
        expect(resolved).withContext(context).not.toBe(null)

        // no setting was thrown away for being invalid
        expect(resolved.settings).toEqual(level.settings)

        let [min, max] = level.settings.noteRange || resolved.staff.range.map(parseNote)
        let count = level.generator == "triads" ? 3 : level.settings.notes

        for (let column of generateNotes(resolved, 200)) {
          let pitches = [].concat(column).map(parseNote)
          expect(new Set(pitches).size).withContext(`${context}: ${column}`).toBe(count)
          expect(Math.min(...pitches)).toBeGreaterThanOrEqual(min)
          expect(Math.max(...pitches)).toBeLessThanOrEqual(max)
        }
      }
    }
  })

  it("alternates between the keys of a level", function() {
    expect(startLevel(find("both-staves-0")).key).toBe(0)
    expect(startLevel(find("both-staves-0"), 0).key).toBe(0)

    let level = find("both-staves-1")
    expect(startLevel(level).key).toBe(1)
    expect(startLevel(level, 1).key).toBe(-1)
    expect(startLevel(level, -1).key).toBe(1)
  })

  it("labels levels", function() {
    expect(levelLabel(find("both-staves-0"))).toBe("Both staves")
    expect(levelLabel(find("right-hand-five-notes-1"))).toBe("Right hand, five notes, 1♯ or 1♭")
    expect(levelLabel(find("three-notes-3"))).toBe("Three notes at once, 3♯ or 3♭")
    expect(new Set(LEVELS.map(levelLabel)).size).toBe(LEVELS.length)
  })

  it("recognizes every level in all of its keys", function() {
    // this also makes sure that no two levels are the same in one of their keys
    for (let level of LEVELS) {
      for (let setup of setupsFor(level)) {
        expect(findLevel(roundtrip(setup))).toBe(level)
      }
    }
  })

  it("recognizes a different level or none after a change", function() {
    let bothStaves = startLevel(find("both-staves-0"))
    let moving = startLevel(find("moving-notes-0"))

    // the same exercise in another key
    expect(findLevel({...bothStaves, key: 1})).toBe(find("both-staves-1"))
    expect(findLevel({...bothStaves, key: 4})).toBe(undefined)
    expect(findLevel({...bothStaves, key: "chromatic"})).toBe(undefined)

    expect(findLevel({...bothStaves, staff: "treble"})).toBe(undefined)
    expect(findLevel({...bothStaves, mode: "scroll", speed: 100})).toBe(undefined)
    expect(findLevel({...bothStaves, settings: {...bothStaves.settings, smoothness: 0}})).toBe(undefined)
    expect(findLevel({...moving, speed: moving.speed + 1})).toBe(undefined)
  })

  it("ignores differences that have no effect", function() {
    let setup = startLevel(LEVELS[0])

    // the default value
    expect(findLevel({...setup, settings: {...setup.settings, smoothness: 3}})).toBe(LEVELS[0])

    // speed is only used for scrolling
    expect(findLevel({...setup, speed: 200})).toBe(LEVELS[0])
  })

  describe("restoreSetup", function() {
    it("starts a saved level in a different key", function() {
      let level = find("both-staves-1")

      for (let setup of setupsFor(level)) {
        let restored = restoreSetup({...roundtrip(setup), level: level.id})
        expect(findLevel(restored)).toBe(level)
        expect(restored.key).toBe(-setup.key)
      }
    })

    it("restores custom setups", function() {
      let custom = roundtrip({
        staff: "bass", generator: "intervals", key: "chromatic",
        settings: { intervals: { "3": true } }, mode: "scroll", speed: 120
      })
      expect(restoreSetup(custom)).toEqual(custom)

      let chords = roundtrip({staff: "chord", generator: "multi-key", key: -2, settings: {}, mode: "wait"})
      expect(restoreSetup(chords)).toEqual(chords)
    })

    it("uses the current definition of a level but keeps the speed", function() {
      let restored = restoreSetup({
        staff: "bass", generator: "sevens", key: 3, settings: {}, mode: "wait",
        speed: 150, level: LEVELS[0].id
      })

      expect(findLevel(restored)).toBe(LEVELS[0])
      expect(restored.speed).toBe(150)
    })

    it("starts with the first level when there is nothing usable", function() {
      let valid = roundtrip(startLevel(find("both-staves-0")))

      let examples = [
        undefined,
        null,
        "nonsense",
        [],
        {},
        {...valid, staff: "unknown"},
        {...valid, generator: "unknown"},
        {...valid, generator: "multi-key"}, // only works on the chord staff
        {...valid, key: 20},
        {...valid, key: null},

        // C# isn't part of C major, there would be nothing to play
        {...valid, settings: { noteRange: [61, 61] }},
        {...valid, generator: "intervals", settings: { intervals: {"2": true}, noteRange: [61, 61] }},
      ]

      for (let example of examples) {
        expect(findLevel(restoreSetup(example))).withContext(JSON.stringify(example)).toBe(LEVELS[0])
      }
    })
  })

  describe("with storage", function() {
    let originalWindow

    beforeEach(function() {
      let items = {}
      originalWindow = globalThis.window
      globalThis.window = {
        localStorage: {
          getItem: name => name in items ? items[name] : null,
          setItem: (name, value) => { items[name] = `${value}` },
          removeItem: name => { delete items[name] },
        }
      }
    })

    afterEach(function() {
      globalThis.window = originalWindow
    })

    it("remembers the last key of each level", function() {
      let level = find("both-staves-1")
      let lastKey

      for (let i = 0; i < 20; i++) {
        let setup = startLevel(level, loadLevelKeys()[level.id])
        expect(setup.key).not.toBe(lastKey)
        lastKey = setup.key
        saveSetup(setup)

        // other levels and custom setups in between make no difference
        saveSetup(startLevel(LEVELS[0]))
        saveSetup({...setup, key: 5})
      }
    })

    it("only changes levels automatically when it was turned on", function() {
      expect(loadAutoLevel("sight_reading")).toBe(false)
      saveAutoLevel("sight_reading", true)
      expect(loadAutoLevel("sight_reading")).toBe(true)
      expect(loadAutoLevel("flash_cards")).toBe(false)
      saveAutoLevel("sight_reading", false)
      expect(loadAutoLevel("sight_reading")).toBe(false)
    })

    it("loads what was saved", function() {
      expect(findLevel(loadSetup())).toBe(LEVELS[0])

      saveSetup(startLevel(find("three-notes-1")))
      expect(findLevel(loadSetup())).toBe(find("three-notes-1"))

      let custom = {...startLevel(LEVELS[0]), key: 4}
      saveSetup(custom)
      expect(loadSetup().key).toBe(4)
      expect(findLevel(loadSetup())).toBe(undefined)
    })
  })

  it("removes invalid generator settings", function() {
    let generator = (name, mode="notes") => GENERATORS.find(g => g.name == name && g.mode == mode)

    expect(fixGeneratorSettings(generator("random"), {
      notes: 99, smoothness: "3", noteRange: ["C5", "C6"], musical: "yes", unknown: 1
    })).toEqual({ notes: 5 })

    expect(fixGeneratorSettings(generator("random"), { noteRange: [70, 60] })).toEqual({})
    expect(fixGeneratorSettings(generator("random"), { noteRange: [60, 70] })).toEqual({ noteRange: [60, 70] })
    expect(fixGeneratorSettings(generator("scales"), { hand: "third" })).toEqual({})
    expect(fixGeneratorSettings(generator("scales"), { hand: "both" })).toEqual({ hand: "both" })
    expect(fixGeneratorSettings(generator("random", "chords"), { ignoreAbove: "C5" })).toEqual({})
    expect(fixGeneratorSettings(generator("intervals"), { intervals: { "2": true, "9": true } }).intervals["2"]).toBe(true)
  })
})
