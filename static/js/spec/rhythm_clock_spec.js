import RhythmClock, {scheduleLine} from "st/rhythm_clock"
import {NoOutputError} from "st/rhythm_output"
import {MidiChannel} from "st/midi"
import {parseLine, withNotes} from "st/rhythms"

describe("rhythm clock", function() {
  let sounds = (line, name) => scheduleLine(line).filter(({sound}) => sound == name)

  it("counts in for a measure and clicks on every beat", function() {
    let line = parseLine(4, "1 | 2 2")
    expect(sounds(line, "accent").map(({ticks}) => ticks)).toEqual([-48, 0, 48])
    expect(sounds(line, "click").map(({ticks}) => ticks)).toEqual([-36, -24, -12, 12, 24, 36, 60, 72, 84])

    line = parseLine(3, "2. | 4 4 4")
    expect(sounds(line, "accent").map(({ticks}) => ticks)).toEqual([-36, 0, 36])
    expect(sounds(line, "click").length).toBe(6)
  })

  it("plays the notes but not the rests", function() {
    expect(sounds(parseLine(4, "4. 8 4r 8 8"), "note")).toEqual([
      { ticks: 0, sound: "note", duration: 18 },
      { ticks: 18, sound: "note", duration: 6 },
      { ticks: 36, sound: "note", duration: 6 },
      { ticks: 42, sound: "note", duration: 6 },
    ])

    let melody = withNotes(parseLine(4, "4 4r 2"), ["C4", "G4"], "left")
    expect(sounds(melody, "note")).toEqual([
      { ticks: 0, sound: "note", duration: 12, pitch: 48 },
      { ticks: 24, sound: "note", duration: 24, pitch: 55 },
    ])
  })

  describe("playing", function() {
    let originalWindow, frames, clock, updates, ends
    let line = parseLine(4, "4 4 2")

    let round = time => Math.round(time * 1000) / 1000

    let settle = async () => {
      for (let i = 0; i < 20; i++) { await Promise.resolve() }
    }

    let showFrame = async () => {
      for (let frame of frames.splice(0)) { frame() }
      await settle()
    }

    beforeEach(function() {
      frames = []
      updates = []
      ends = 0

      originalWindow = globalThis.window
      globalThis.window = {
        requestAnimationFrame: fn => frames.push(fn),
        cancelAnimationFrame: () => {},
      }

      clock = new RhythmClock({ onUpdate: ticks => updates.push(ticks), onEnd: () => ends++ })
    })

    afterEach(function() {
      globalThis.window = originalWindow
    })

    // the audio output is replaced, time only moves when the test wants it to
    describe("in the browser", function() {
      const LATENCY = 0.05

      let now, output, context, started, buffers, stopped, contexts, originalContext

      // time in seconds
      let moveTo = time => {
        now = time
        return showFrame()
      }

      beforeEach(function() {
        now = 10
        // both clocks move together
        spyOn(performance, "now").and.callFake(() => now * 1000)
        started = []
        buffers = []
        stopped = []
        contexts = 0

        let param = () => ({
          value: 1, setValueAtTime: () => {}, linearRampToValueAtTime: () => {}
        })

        context = {
          isReady: true,
          get currentTime() { return now },
          resume: () => Promise.resolve(),
          close: () => {},
          getOutputTimestamp: () => context.isReady ?
            { contextTime: now - LATENCY, performanceTime: performance.now() } :
            { contextTime: 0, performanceTime: 0 },
          createGain: () => ({ gain: param(), connect: () => {} }),
          createBufferSource: () => {
            let source = {
              connect: () => {},
              start: time => {
                started.push(round(time))
                buffers.push(source.buffer)
              },
              stop: time => stopped.push(time),
            }
            return source
          },
        }

        originalContext = globalThis.AudioContext
        globalThis.AudioContext = function() {
          contexts += 1
          return context
        }

        output = clock.browserOutput
        output.loadInstruments = async () => {
          output.buffers = {
            woodblock: {},
            acoustic_grand_piano: Object.fromEntries([48, 50, 52, 53, 55, 60, 62, 64, 65, 67].map(p => [p, { pitch: p }])),
          }
        }
      })

      afterEach(function() {
        globalThis.AudioContext = originalContext
      })

      it("schedules all sounds with the clock of the output", async function() {
        await clock.start(line, { bpm: 60 })

        // counting in takes 4 seconds, and there's a moment before it starts
        let start = 14.1
        expect(started).toEqual([
          -4, -3, -2, -1, 0, 0, 1, 1, 2, 2, 3
        ].map(beat => round(start + beat)))
      })

      it("uses the buffer for each note's pitch", async function() {
        let melody = withNotes(parseLine(4, "4 4 2"), ["C5", "E5", "G5"], "right")
        await clock.start(melody, { bpm: 60 })
        expect(buffers.map(buffer => buffer?.pitch).filter(pitch => pitch != null)).toEqual([60, 64, 67])
      })

      it("tells what's heard at the moment", async function() {
        await clock.start(line, { bpm: 60 })

        // half a beat into the line. It's heard a bit later, but also takes a moment to be
        // seen
        await moveTo(14.6 + LATENCY - 0.035)
        expect(updates[updates.length - 1]).toBeCloseTo(6, 5)

        await moveTo(12.1 + LATENCY - 0.035)
        expect(updates[updates.length - 1]).toBeCloseTo(-24, 5)
        expect(ends).toBe(0)
      })

      it("takes the measured latency into account, but only for keys", async function() {
        await clock.start(line, { bpm: 60, latency: 200 })

        // the mark is where the metronome is
        await moveTo(14.1 + LATENCY - 0.035)
        expect(updates[updates.length - 1]).toBeCloseTo(0, 5)

        // the key that belongs to it arrives 200 ms later
        await moveTo(14.3 + LATENCY)
        expect(clock.ticksAt(performance.now())).toBeCloseTo(0, 5)
        // half a second before
        expect(clock.ticksAt(performance.now() - 500)).toBeCloseTo(-6, 5)
      })

      it("only plays the metronome when it's played along, and doesn't stop right at the end", async function() {
        await clock.start(line, { bpm: 60, withNotes: false, extraTime: 300 })
        expect(started.length).toBe(8)

        await moveTo(18.3 + LATENCY)
        expect(ends).toBe(0)
        await moveTo(18.5 + LATENCY)
        expect(ends).toBe(1)
      })

      it("knows if it's running", async function() {
        expect(clock.isRunning).toBe(false)
        let starting = clock.start(line, { bpm: 60 })
        expect(clock.isRunning).toBe(false)
        await starting
        expect(clock.isRunning).toBe(true)
        clock.stop()
        expect(clock.isRunning).toBe(false)
      })

      it("ignores single wrong measurements of the browser", async function() {
        await clock.start(line, { bpm: 60 })
        for (let i = 1; i < 10; i++) { await moveTo(10 + i / 60) }

        let {getOutputTimestamp} = context
        context.getOutputTimestamp = () => ({ contextTime: now + 0.5, performanceTime: performance.now() })
        let ticks = clock.ticksAt(performance.now())
        context.getOutputTimestamp = getOutputTimestamp
        expect(clock.ticksAt(performance.now())).toBeCloseTo(ticks, 5)
      })

      it("ends after the last note", async function() {
        await clock.start(line, { bpm: 120 })
        // 8 beats in 4 seconds
        await moveTo(14.05 + LATENCY)
        expect(ends).toBe(0)

        await moveTo(14.2 + LATENCY)
        expect(ends).toBe(1)
        expect(frames).toEqual([])
      })

      it("waits until the output is running", async function() {
        context.isReady = false
        let starting = clock.start(line, { bpm: 60 })
        await settle()
        expect(started).toEqual([])

        await moveTo(11)
        expect(started).toEqual([])

        context.isReady = true
        await moveTo(11.5)
        await starting
        expect(started[0]).toBe(11.6)
      })

      it("gives up when another program uses the audio device", async function() {
        jasmine.clock().install()

        try {
          context.isReady = false
          let starting = clock.start(line, { bpm: 60 })
          await settle()
          jasmine.clock().tick(5000)
          await expectAsync(starting).toBeRejectedWithError(NoOutputError, /blocked/)
          expect(started).toEqual([])

          // it works with a new one after the other program was closed
          clock.stop()
          context.isReady = true
          await clock.start(line, { bpm: 60 })
          expect(contexts).toBe(2)
          expect(started.length).toBe(scheduleLine(line).length)
        } finally {
          jasmine.clock().uninstall()
        }
      })

      it("doesn't play anything when it's stopped before", async function() {
        let starting = clock.start(line, { bpm: 60 })
        clock.stop()
        await starting
        expect(started).toEqual([])
        expect(updates).toEqual([])

        // only the last one counts
        let first = clock.start(line, { bpm: 60 })
        await clock.start(line, { bpm: 60 })
        await first
        expect(started.length).toBe(scheduleLine(line).length)
      })

      it("stops all sounds", async function() {
        await clock.start(line, { bpm: 60 })
        stopped = []
        clock.stop()
        expect(stopped.length).toBe(started.length)

        // nothing happens anymore
        let count = updates.length
        await moveTo(30)
        expect(updates.length).toBe(count)
        expect(ends).toBe(0)
      })

      it("can be started again after the sounds couldn't be loaded", async function() {
        let load = output.loadInstruments
        output.loadInstruments = () => Promise.reject(new Error("offline"))
        await expectAsync(clock.start(line, { bpm: 60 })).toBeRejectedWithError("offline")

        clock.stop()
        output.loadInstruments = load
        await clock.start(line, { bpm: 60 })
        expect(started.length).toBe(scheduleLine(line).length)
      })
    })

    describe("on a midi device", function() {
      let sent, now, begin

      // the notes that start, or stop, in seconds after the beginning
      let events = (type, channel) => sent
        .filter(({message: [status]}) => status == type + channel)
        .map(({message: [, pitch], time}) => [pitch, round((time - begin) / 1000)])

      let moveTo = seconds => {
        now = begin + seconds * 1000
        return showFrame()
      }

      beforeEach(function() {
        sent = []
        begin = now = 50000
        spyOn(performance, "now").and.callFake(() => now)
        clock.start(line, {
          bpm: 60, midiChannel: new MidiChannel({ send: (message, time) => sent.push({ message, time }) }, 2)
        })
        return settle()
      })

      it("sends the metronome and the notes shortly before their time", async function() {
        expect(events(144, 9)).toEqual([[75, 0.1]])

        // nothing is sent too early, it couldn't be stopped anymore
        for (let seconds = 0; seconds < 9; seconds += 0.05) {
          await moveTo(seconds)
          let starts = sent.filter(({message: [status]}) => status >= 144)
          expect(Math.max(...starts.map(({time}) => time))).toBeLessThan(now + 201)
        }

        expect(events(144, 9)).toEqual([
          [75, 0.1], [76, 1.1], [76, 2.1], [76, 3.1], [75, 4.1], [76, 5.1], [76, 6.1], [76, 7.1]
        ])
        expect(events(144, 2)).toEqual([[60, 4.1], [60, 5.1], [60, 6.1]])
        // they end a bit before the next one
        expect(events(128, 2).slice(0, 3)).toEqual([[60, 5.08], [60, 6.08], [60, 8.08]])
        expect(ends).toBe(1)
      })

      it("tells the position", async function() {
        // it takes a moment to be seen
        await moveTo(4.6 - 0.02)
        expect(updates[updates.length - 1]).toBeCloseTo(6, 5)
      })

      it("silences the note when it's stopped", async function() {
        await moveTo(4)
        await moveTo(5)
        sent = []
        clock.stop()

        // the next one was sent already
        let [[pitch, first], [, second]] = events(128, 2)
        expect(pitch).toBe(60)
        expect(first).toBe(5)
        expect(second).toBeGreaterThan(5.1)
      })

      it("leaves out what's too late", async function() {
        await moveTo(3.4)
        // the page wasn't visible for a while
        await moveTo(6.6)

        expect(events(144, 9).map(([, time]) => time)).toEqual([0.1])
        await moveTo(7)
        expect(events(144, 9).map(([, time]) => time)).toEqual([0.1, 7.1])
      })

      it("plays the pitches of a melody and silences all of them when stopped", async function() {
        clock.stop()
        sent = []
        let melody = withNotes(parseLine(4, "4 4 2"), ["C4", "E4", "G4"], "left")
        clock.start(melody, {
          bpm: 60, midiChannel: new MidiChannel({ send: (message, time) => sent.push({ message, time }) }, 2)
        })
        await settle()

        await moveTo(4)
        await moveTo(5)
        await moveTo(6)
        expect(events(144, 2)).toEqual([[48, 4.1], [52, 5.1], [55, 6.1]])

        sent = []
        clock.stop()
        expect(new Set(events(128, 2).map(([pitch]) => pitch))).toEqual(new Set([48, 52, 55]))
      })
    })
  })
})
