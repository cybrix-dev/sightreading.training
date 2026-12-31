import {
  parseController, parseButton, assignController, assignText, loadMidiButtons, saveMidiButtons
} from "st/midi_buttons"

describe("midi buttons", function() {
  const CONTROLLERS = { play: 112, stop: 111, record: 113, next: 110, metronome: 117, loop: 108 }

  it("knows when a button is pressed", function() {
    let parse = (...data) => parseButton(CONTROLLERS, { data })

    expect(parse(176, 112, 127)).toEqual({ button: "play", isPressed: true })
    expect(parse(176, 112, 0)).toEqual({ button: "play", isPressed: false })
    expect(parse(176, 111, 127)).toEqual({ button: "stop", isPressed: true })
    expect(parse(176, 117, 127)).toEqual({ button: "metronome", isPressed: true })
    expect(parse(176, 108, 127)).toEqual({ button: "loop", isPressed: true })
    expect(parse(176, 108, 0)).toEqual({ button: "loop", isPressed: false })
    // on every channel
    expect(parse(191, 113, 1)).toEqual({ button: "record", isPressed: true })
  })

  it("ignores everything else", function() {
    let parse = (...data) => parseButton(CONTROLLERS, { data })

    // the pedal, and notes with the same number
    expect(parse(176, 64, 127)).toBe(null)
    expect(parse(144, 112, 100)).toBe(null)
    expect(parse(128, 112, 0)).toBe(null)
    // some messages are shorter
    expect(parse(248)).toBe(null)

    // commands for the device
    expect(parseController({ data: [176, 123, 0] })).toBe(null)
    expect(parseController({ data: [176, 119, 5] })).toEqual({ controller: 119, value: 5 })

    // it doesn't have a number
    expect(parseButton({ ...CONTROLLERS, play: null }, { data: [176, 112, 127] })).toBe(null)
    expect(parseButton({ ...CONTROLLERS, play: null }, { data: [248] })).toBe(null)
  })

  it("never has two buttons with the same number", function() {
    expect(assignController(CONTROLLERS, "play", 20)).toEqual({ ...CONTROLLERS, play: 20 })
    expect(assignController(CONTROLLERS, "play", 112)).toEqual(CONTROLLERS)

    // they are swapped, learning the wrong button first isn't a problem
    let swapped = assignController(CONTROLLERS, "stop", 112)
    expect(swapped).toEqual({ ...CONTROLLERS, play: 111, stop: 112 })
    expect(assignController(swapped, "stop", 111)).toEqual(CONTROLLERS)

    // several can be turned off
    let off = assignController(assignController(CONTROLLERS, "stop", null), "record", null)
    expect(off).toEqual({ ...CONTROLLERS, stop: null, record: null })
    expect(assignController(off, "stop", 112)).toEqual({ ...CONTROLLERS, play: null, stop: 112, record: null })
  })

  it("accepts numbers that are typed in", function() {
    expect(assignText(CONTROLLERS, "play", "20").play).toBe(20)
    expect(assignText(CONTROLLERS, "play", "0").play).toBe(0)
    expect(assignText(CONTROLLERS, "play", "")).toEqual({ ...CONTROLLERS, play: null })

    for (let text of ["120", "-1", "2.5", "abc"]) {
      expect(assignText(CONTROLLERS, "play", text)).withContext(text).toEqual(CONTROLLERS)
    }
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

    it("have numbers at first", function() {
      expect(loadMidiButtons()).toEqual(CONTROLLERS)
    })

    it("are remembered", function() {
      let controllers = { play: 0, stop: null, record: 45, next: 7, metronome: 46, loop: 47 }
      saveMidiButtons(controllers)
      expect(loadMidiButtons()).toEqual(controllers)
    })

    it("add numbers for buttons that weren't there before", function() {
      stored["defaults:midiButtons"] = JSON.stringify({ play: 20, stop: 21, record: null })
      expect(loadMidiButtons()).toEqual({
        play: 20,
        stop: 21,
        record: null,
        next: 110,
        metronome: 117,
        loop: 108,
      })

      // it's used for another one already
      stored["defaults:midiButtons"] = JSON.stringify({
        play: 110,
        stop: 111,
        record: 113,
        next: 117,
        metronome: 108,
      })
      expect(loadMidiButtons()).toEqual({
        play: 110,
        stop: 111,
        record: 113,
        next: 117,
        metronome: 108,
        loop: null,
      })
    })

    it("ignore what doesn't make sense", function() {
      stored["defaults:midiButtons"] = JSON.stringify({ play: "112", stop: 200, other: 5 })
      expect(loadMidiButtons()).toEqual(CONTROLLERS)

      stored["defaults:midiButtons"] = "nonsense"
      expect(loadMidiButtons()).toEqual(CONTROLLERS)
    })
  })
})
