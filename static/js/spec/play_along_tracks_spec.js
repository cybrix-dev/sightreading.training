import {MultiTrackSong, SongNote} from "st/song_note_list"
import SongTimer from "st/song_timer"
import {
  PLAY_ALONG_CONFIG_NAME,
  loadPlayAlongSettings,
  savePlayAlongSettings,
  getActiveTracks,
  buildNoteTrackMap,
  getTrackMode,
  isTrackVisible,
  isTrackChecked,
  shouldPlayTrackAudio,
  areAllTracksInMode,
  toggleAllTracksMode,
  matchPracticeTrackNote,
  clampMetronomeVolume,
  scaleMetronomeVelocity,
  getCountInBeats,
  computeCountInDisplay,
} from "st/play_along_tracks"

describe("st.play_along_tracks", function() {
  function makeTwoHandSong(sparse = false) {
    let song = new MultiTrackSong()
    let rhIdx = sparse ? 1 : 0
    let lhIdx = sparse ? 3 : 1
    let rh1 = song.pushWithTrack(new SongNote("C5", 0, 1), rhIdx)
    let rh2 = song.pushWithTrack(new SongNote("E5", 1, 1), rhIdx)
    let lh1 = song.pushWithTrack(new SongNote("C4", 0, 2), lhIdx)
    let lh2 = song.pushWithTrack(new SongNote("G3", 2, 2), lhIdx)
    return { song, rh1, rh2, lh1, lh2 }
  }

  it("maps notes cleanly across dense and sparse MultiTrackSong tracks", function() {
    let { song, rh1, lh1 } = makeTwoHandSong(true)
    expect(getActiveTracks(song).length).toBe(2)

    let noteMap = buildNoteTrackMap(song)
    expect(noteMap.get(rh1)).toBe(0)
    expect(noteMap.get(lh1)).toBe(1)
  })

  it("evaluates visibility, checking, and audio playback per track role", function() {
    expect(isTrackVisible("practice")).toBe(true)
    expect(isTrackVisible("accompany")).toBe(false)
    expect(isTrackVisible("off")).toBe(false)

    expect(isTrackChecked("practice")).toBe(true)
    expect(isTrackChecked("accompany")).toBe(false)
    expect(isTrackChecked("off")).toBe(false)

    // Practice follows playNotes toggle; accompany always plays; off is silent
    expect(shouldPlayTrackAudio("practice", true)).toBe(true)
    expect(shouldPlayTrackAudio("practice", false)).toBe(false)
    expect(shouldPlayTrackAudio("accompany", true)).toBe(true)
    expect(shouldPlayTrackAudio("accompany", false)).toBe(true)
    expect(shouldPlayTrackAudio("off", true)).toBe(false)
    expect(shouldPlayTrackAudio("off", false)).toBe(false)
  })

  it("toggles all tracks on/off per role", function() {
    // Initially empty -> defaults to practice for all
    expect(areAllTracksInMode({}, 2, "practice")).toBe(true)

    // Clicking practice when all are practice turns all off
    let allOff = toggleAllTracksMode({}, 2, "practice")
    expect(allOff).toEqual({ 0: "off", 1: "off" })

    // Clicking accompany sets all to accompany
    let allAcc = toggleAllTracksMode(allOff, 2, "accompany")
    expect(allAcc).toEqual({ 0: "accompany", 1: "accompany" })

    // Clicking accompany again when all are accompany turns all off
    let accOff = toggleAllTracksMode(allAcc, 2, "accompany")
    expect(accOff).toEqual({ 0: "off", 1: "off" })

    // Clicking off when all are off restores practice
    let restored = toggleAllTracksMode(accOff, 2, "off")
    expect(restored).toEqual({ 0: "practice", 1: "practice" })

    // Mixed state -> clicking targetRole sets all to targetRole
    let mixed = { 0: "practice", 1: "accompany" }
    expect(toggleAllTracksMode(mixed, 2, "practice")).toEqual({ 0: "practice", 1: "practice" })
    expect(toggleAllTracksMode(mixed, 2, "accompany")).toEqual({ 0: "accompany", 1: "accompany" })
    expect(toggleAllTracksMode(mixed, 2, "off")).toEqual({ 0: "off", 1: "off" })
  })

  it("matches MIDI input only against tracks in practice role", function() {
    let { song, rh1, lh1 } = makeTwoHandSong(false)

    // Both in practice -> matches LH C4 and RH C5
    expect(matchPracticeTrackNote(song, {}, "C5", 0, 4, 0)).toBe(rh1)
    expect(matchPracticeTrackNote(song, {}, "C4", 0, 4, 0)).toBe(lh1)

    // LH set to accompany -> C4 is ignored while RH C5 still matches
    let modes = { 0: "practice", 1: "accompany" }
    expect(matchPracticeTrackNote(song, modes, "C5", 0, 4, 0)).toBe(rh1)
    expect(matchPracticeTrackNote(song, modes, "C4", 0, 4, 0)).toBeNull()

    // Both off -> nothing matches
    expect(matchPracticeTrackNote(song, { 0: "off", 1: "off" }, "C5", 0, 4, 0)).toBeNull()
  })

  it("clamps and scales metronome velocity cleanly", function() {
    expect(clampMetronomeVolume(150)).toBe(100)
    expect(clampMetronomeVolume(-5)).toBe(0)
    expect(clampMetronomeVolume(42.6)).toBe(43)
    expect(clampMetronomeVolume("bad")).toBe(100)

    expect(scaleMetronomeVelocity(100, 1)).toBe(100)
    expect(scaleMetronomeVelocity(100, 0.5)).toBe(50)
    expect(scaleMetronomeVelocity(70, 0)).toBe(0)
    expect(scaleMetronomeVelocity(70, -0.2)).toBe(0)
  })

  it("computes count-in beats and display numbers", function() {
    expect(getCountInBeats(4)).toBe(4)
    expect(getCountInBeats(3)).toBe(3)
    expect(getCountInBeats(null)).toBe(4)

    expect(computeCountInDisplay(-4, 0, 4)).toBe(1)
    expect(computeCountInDisplay(-3.1, 0, 4)).toBe(1)
    expect(computeCountInDisplay(-3.0, 0, 4)).toBe(2)
    expect(computeCountInDisplay(-1.1, 0, 4)).toBe(3)
    expect(computeCountInDisplay(-0.2, 0, 4)).toBe(4)
    expect(computeCountInDisplay(0, 0, 4)).toBeNull()
    expect(computeCountInDisplay(1.5, 0, 4)).toBeNull()
  })

  it("persists and loads Play-Along settings via config storage", function() {
    let stored = {}
    let originalWindow = globalThis.window
    let mocked = false

    if (typeof window === "undefined" || !window.localStorage) {
      mocked = true
      globalThis.window = {
        localStorage: {
          getItem: name => (name in stored ? stored[name] : null),
          setItem: (name, value) => { stored[name] = String(value) },
          removeItem: name => { delete stored[name] },
        },
      }
    } else {
      window.localStorage.removeItem(PLAY_ALONG_CONFIG_NAME)
    }

    try {
      let defaults = loadPlayAlongSettings()
      expect(defaults).toEqual({
        notationMode: "bars",
        viewMode: "scroll",
        fullWidth: false,
        playNotes: true,
        loopEnabled: false,
        metronomeEnabled: true,
        metronomeVolume: 100,
        countInEnabled: true,
        keyboardOpen: true,
      })

      savePlayAlongSettings({
        notationMode: "notes",
        viewMode: "page",
        fullWidth: true,
        playNotes: false,
        loopEnabled: true,
        metronomeEnabled: false,
        metronomeVolume: 65,
        countInEnabled: false,
        keyboardOpen: false,
      })

      expect(loadPlayAlongSettings()).toEqual({
        notationMode: "notes",
        viewMode: "page",
        fullWidth: true,
        playNotes: false,
        loopEnabled: true,
        metronomeEnabled: false,
        metronomeVolume: 65,
        countInEnabled: false,
        keyboardOpen: false,
      })
    } finally {
      if (mocked) {
        globalThis.window = originalWindow
      } else {
        window.localStorage.removeItem(PLAY_ALONG_CONFIG_NAME)
      }
    }
  })

  it("supports selective note stopping and count-in cancellation in SongTimer", function() {
    let { song, rh1, lh1 } = makeTwoHandSong(false)
    let stopped = []
    let updates = []

    let timer = new SongTimer({
      song,
      onNoteStop: n => stopped.push(n),
      onUpdate: b => updates.push(b),
    })

    timer.playingNotes = [rh1, lh1]
    timer.clearPlayingNotes(n => n === lh1)
    expect(stopped).toEqual([lh1])
    expect(timer.playingNotes).toEqual([rh1])

    // Count-in starts negative relative to targetBeat and restores targetBeat on pause
    let origRaf = globalThis.window?.requestAnimationFrame
    let hadWindow = typeof globalThis.window !== "undefined"
    if (!hadWindow) {
      globalThis.window = { requestAnimationFrame: () => 1 }
    } else {
      globalThis.window.requestAnimationFrame = () => 1
    }

    try {
      timer.beat = 8
      timer.start(120, { countInBeats: 4, targetBeat: 8 })
      expect(timer.isCountingIn()).toBe(true)
      expect(timer.beat).toBe(4)

      timer.pause()
      expect(timer.isCountingIn()).toBe(false)
      expect(timer.beat).toBe(8)
    } finally {
      if (!hadWindow) {
        delete globalThis.window
      } else {
        globalThis.window.requestAnimationFrame = origRaf
      }
    }
  })

  it("defaults invalid track modes cleanly to practice", function() {
    expect(getTrackMode({ 0: "invalid" }, 0)).toBe("practice")
    expect(getTrackMode(null, 0)).toBe("practice")
  })
})
