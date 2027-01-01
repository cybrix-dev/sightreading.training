import {
  EXERCISE_PANELS_CONFIG_NAME, loadExercisePanels, saveKeyboardOpen, saveSettingsOpen
} from "st/exercise_panels"
import {PLAY_ALONG_CONFIG_NAME, loadPlayAlongSettings, savePlayAlongSettings} from "st/play_along_tracks"

describe("exercise panels", function() {
  let originalWindow, stored

  beforeEach(function() {
    originalWindow = globalThis.window
    stored = {}
    globalThis.window = {
      localStorage: {
        getItem: name => stored[name] ?? null,
        setItem: (name, value) => { stored[name] = String(value) },
        removeItem: name => { delete stored[name] },
      },
    }
  })

  afterEach(function() {
    if (originalWindow === undefined) {
      delete globalThis.window
    } else {
      globalThis.window = originalWindow
    }
  })

  it("are open at first when there's enough room", function() {
    expect(loadExercisePanels(1280)).toEqual({ settingsOpen: true, keyboardOpen: true })
    expect(loadExercisePanels(900)).toEqual({ settingsOpen: true, keyboardOpen: true })
    expect(loadExercisePanels(899)).toEqual({ settingsOpen: false, keyboardOpen: true })
  })

  it("remembers both", function() {
    saveSettingsOpen(false, 1280)
    expect(loadExercisePanels(1280)).toEqual({ settingsOpen: false, keyboardOpen: true })

    saveKeyboardOpen(false)
    expect(loadExercisePanels(1280)).toEqual({ settingsOpen: false, keyboardOpen: false })

    saveSettingsOpen(true, 1280)
    expect(loadExercisePanels(1280)).toEqual({ settingsOpen: true, keyboardOpen: false })
  })

  it("always starts without the settings in small windows", function() {
    saveSettingsOpen(true, 400)
    expect(loadExercisePanels(400).settingsOpen).toBe(false)

    // closing them there doesn't change the large windows
    saveSettingsOpen(false, 400)
    expect(loadExercisePanels(1280).settingsOpen).toBe(true)
  })

  it("takes over the keyboard from play-along once", function() {
    stored[PLAY_ALONG_CONFIG_NAME] = JSON.stringify({ keyboardOpen: false })
    expect(loadExercisePanels(1280).keyboardOpen).toBe(false)

    // it's gone from there now
    savePlayAlongSettings(loadPlayAlongSettings())
    expect(JSON.parse(stored[PLAY_ALONG_CONFIG_NAME]).keyboardOpen).toBeUndefined()
    expect(loadExercisePanels(1280).keyboardOpen).toBe(false)

    saveKeyboardOpen(true)
    stored[PLAY_ALONG_CONFIG_NAME] = JSON.stringify({ keyboardOpen: false })
    expect(loadExercisePanels(1280).keyboardOpen).toBe(true)
  })

  it("ignores play-along when it never saved the keyboard", function() {
    stored[PLAY_ALONG_CONFIG_NAME] = JSON.stringify({ viewMode: "page" })
    expect(loadExercisePanels(1280).keyboardOpen).toBe(true)
    expect(stored[EXERCISE_PANELS_CONFIG_NAME]).toBeUndefined()
  })
})
