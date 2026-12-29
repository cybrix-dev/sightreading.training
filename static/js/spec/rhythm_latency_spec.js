import {LATENCY_LINE, LATENCY_BPM, measureLatency, loadLatency, saveLatency} from "st/rhythm_latency"
import {BEAT, tickDuration} from "st/rhythms"

describe("rhythm latency", function() {
  // plays the line, offsets in milliseconds. null leaves out a note
  let play = offsets => offsets
    .map((offset, idx) => offset == null ? null : {
      ticks: LATENCY_LINE.events[idx].start + offset / tickDuration(LATENCY_BPM), end: Infinity
    })
    .filter(hit => hit)

  it("is measured with eight notes", function() {
    expect(LATENCY_LINE.events.length).toBe(8)
  })

  it("is how late the notes usually are", function() {
    expect(measureLatency(play([60, 60, 60, 60, 60, 60, 60, 60]))).toBe(60)
    expect(measureLatency(play([75, 90, 80, 70, 85, 80, 95, 80]))).toBe(80)
    // some play a bit before the click
    expect(measureLatency(play([-30, -20, -40, -30, -25, -35, -30, -30]))).toBe(-30)
    // wireless speakers can take very long
    expect(measureLatency(play([290, 310, 300, 300, 280, 320, 300, 300]))).toBe(300)
  })

  it("doesn't mind single mistakes", function() {
    expect(measureLatency(play([60, 60, 250, 60, 60, 60, 60, 60]))).toBe(60)
    expect(measureLatency(play([null, 60, 60, 60, 60, null, 60, 60]))).toBe(60)

    let taps = [-4, -3, -2, -1].map(beat => ({ ticks: beat * BEAT + 1, end: Infinity }))
    expect(measureLatency([...taps, ...play([60, 60, 60, 60, 60, 60, 60, 60])])).toBe(60)
  })

  it("isn't accepted when the notes are too different, or too few", function() {
    expect(measureLatency(play([-150, 120, -90, 180, 40, -200, 100, -60]))).toBe(null)
    expect(measureLatency(play([60, 60, null, 60, null, 60, null, 60]))).toBe(null)
    expect(measureLatency([])).toBe(null)
  })

  describe("settings", function() {
    let originalWindow, stored

    let device = name => ({ output: { name } })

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

    it("are different for every output", function() {
      expect(loadLatency(null)).toBe(null)

      saveLatency(null, -12)
      saveLatency(device("Synth input port (5505:0)"), 85)

      expect(loadLatency(null)).toBe(-12)
      expect(loadLatency(device("Synth input port (5505:0)"))).toBe(85)
      // it's still the same after a restart
      expect(loadLatency(device("Synth input port (6120:0)"))).toBe(85)
      expect(loadLatency(device("Digital Piano"))).toBe(null)
    })

    it("can be 0", function() {
      saveLatency(null, 0)
      expect(loadLatency(null)).toBe(0)
    })

    it("ignore what doesn't make sense", function() {
      stored["rhythm:latency"] = "nonsense"
      expect(loadLatency(null)).toBe(null)
      saveLatency(null, 20)
      expect(loadLatency(null)).toBe(20)

      stored["rhythm:latency"] = JSON.stringify({ browser: "20" })
      expect(loadLatency(null)).toBe(null)
    })
  })
})
