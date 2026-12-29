import NoteStats from "st/note_stats"
import SlideToZero from "st/slide_to_zero"
import Slider from "st/components/slider"
import sliderStyles from "st/components/slider.module.css"
import Keyboard from "st/components/keyboard"
import StatsLightbox from "st/components/sight_reading/stats_lightbox"
import Hotkeys from "st/components/hotkeys"

import styles from "./sight_reading_page.module.css"
import staffStyles from "st/components/staff.module.css"
import sharedStyles from "st/components/shared.module.css"

import {KeySignature, noteName, parseNote} from "st/music"
import {STAVES, GENERATORS} from "st/data"
import {GeneratorSettings, SettingsPanel} from "st/components/sight_reading/settings_panel"
import {setTitle, gaEvent, csrfToken} from "st/globals"
import {dispatch, trigger} from "st/events"
import {NOTE_EVENTS} from "st/midi"
import {isBlackKey} from "st/fingering"
import {
  LEVELS, MIN_SPEED, MAX_SPEED,
  loadSetup, saveSetup, createSetup, resolveSetup, generateNotes,
  findLevel, startLevel, nextLevel, previousLevel, levelNumber, levelName, levelLabel,
  loadLevelKeys, loadAutoLevel, saveAutoLevel
} from "st/levels"
import LevelProgress from "st/level_progress"
import NoteResults from "st/note_results"
import {loadShowComputerKeys, saveShowComputerKeys} from "st/keyboard_input"
import {t} from "st/i18n"
import {majorKeyLabel} from "st/note_labels"

import * as React from "react"
import classNames from "classnames"
import NoSleep from "nosleep.js"

import {isMobile} from "st/browser"

import * as types from "prop-types"

import {TransitionGroup, CSSTransition} from "react-transition-group"

import {getSession} from "st/app"

import {StaffTwo} from "st/components/staff_two"

const DEFAULT_NOTE_WIDTH = 100
const DEFAULT_SPEED = 4

// the settings are open at first unless there'd be no room left for the notes
const MIN_WIDTH_FOR_SETTINGS = 700

// how long the message about an automatic level change is shown
const LEVEL_CHANGE_MESSAGE_TIME = 8000

export default class SightReadingPage extends React.Component {
  constructor(props) {
    super(props);

    this.pressNote = this.pressNote.bind(this)
    this.releaseNote = this.releaseNote.bind(this)
    this.onFullscreenChange = this.onFullscreenChange.bind(this)

    this.keyMap = {
      " ": e => this.skipCurrentNote(),
    }

    this.levelProgress = new LevelProgress()
    this.noteResults = new NoteResults()
    this.saveNoteResults = this.noteResults.save.bind(this.noteResults)

    const session = getSession()

    this.state = {
      autoLevel: loadAutoLevel(),
      // the level that's offered below the staff
      suggestedLevel: null,
      // the level that was started automatically, while there's a message about it
      startedLevel: null,
      newRenderer: props.useStaffTwo || false,
      noteShaking: false,
      anyOctave: false,

      // the set of notes that are currently held down
      heldNotes: {},

      // the set of notes that have been touched since holding any one note.
      // Resets to empty when all notes are released
      touchedNotes: {},

      scrollSpeed: 100,

      noteWidth: DEFAULT_NOTE_WIDTH,

      bufferSize: 10,
      keyboardOpen: true,
      showComputerKeys: loadShowComputerKeys(),
      settingsOpen: window.innerWidth >= MIN_WIDTH_FOR_SETTINGS,
      scale: window.innerWidth < 1000 ? 0.8 : 1,
      stats: new NoteStats(session.currentUser),
      keySignature: new KeySignature(0),
    }
  }

  // TODO trigger this as watching component
  componentDidUpdate(prevProps, prevState) {
    // transitioning to new staff or generator or key signature
    if (prevState.currentStaff != this.state.currentStaff ||
        prevState.currentGenerator != this.state.currentGenerator ||
        prevState.currentGeneratorSettings != this.state.currentGeneratorSettings ||
        prevState.keySignature != this.state.keySignature)
    {
      this.refreshNoteList()
    }

    if (this.state.mode && [
      "currentStaff", "currentGenerator", "currentGeneratorSettings",
      "keySignature", "mode", "scrollSpeed"
    ].some(name => prevState[name] != this.state[name])) {
      saveSetup(this.currentSetup())

      let level = this.currentLevel()
      if (level != this.progressForLevel) {
        this.progressForLevel = level
        this.resetLevelProgress()
      }
    }
  }

  componentDidMount() {
    setTitle()

    this.applySetup(loadSetup())

    dispatch(this, {
      saveGeneratorPreset: (e, form) => {
        if (this.state.savingPreset) {
          return;
        }

        let preset = JSON.stringify({
          type: "notes",
          name: this.state.currentGenerator.name,
          settings: this.state.currentGeneratorSettings,
        })

        this.setState({savingPreset: true})

        let request = new XMLHttpRequest()
        request.open("POST", "/new-preset.json")
        let data = new FormData(form)
        data.append("csrf_token", csrfToken())
        data.append("preset", preset)
        request.send(data)

        request.onload = (e) => {
          let res = JSON.parse(request.responseText)
          this.setState({savingPreset: false})
        }
      }
    })

    document.addEventListener("webkitfullscreenchange", this.onFullscreenChange)
    window.addEventListener("pagehide", this.saveNoteResults)
  }

  componentWillUnmount() {
    document.removeEventListener("webkitfullscreenchange", this.onFullscreenChange)
    window.removeEventListener("pagehide", this.saveNoteResults)
    this.saveNoteResults()
    clearTimeout(this.startedLevelTimeout)

    if (this.nosleep && this.state.fullscreen) {
      this.nosleep.disable()
    }
  }

  onFullscreenChange(event) {
    if (document.webkitIsFullScreen) {
      console.log("is mobile", isMobile())
      if (isMobile()) {
        this.nosleep = this.nosleep || new NoSleep()
        this.nosleep.enable()
      }
    } else {
      if (this.nosleep) {
        this.nosleep.disable()
      }
    }

    this.setState({
      fullscreen: document.webkitIsFullScreen
    })
  }

  // This generates a new set of notes, appropriate for when the generator or
  // generator parameters have changed in some say
  refreshNoteList() {
    this.levelProgress.skip()

    let notes = generateNotes({
      staff: this.state.currentStaff,
      generator: this.state.currentGenerator,
      keySignature: this.state.keySignature,
      settings: this.state.currentGeneratorSettings,
    }, this.state.bufferSize)

    return this.setState({ notes: notes })
  }

  // called when held notes reaches 0
  checkRelease() {
    switch (this.state.currentGenerator.mode) {
      case "notes": {
        let missed = this.state.notes.currentColumn()
          .filter((n) => !this.state.heldNotes[n]);

        gaEvent("sight_reading", "note", "miss");
        this.state.stats.missNotes(missed);
        this.levelProgress.miss()

        this.setState({
          noteShaking: true,
          heldNotes: {},
          touchedNotes: {},
        });

        setTimeout(() => this.setState({noteShaking: false}), 500);
        break
      }

      case "chords": {
        let touched = Object.keys(this.state.touchedNotes);

        if (this.state.notes.matchesHead(touched) && touched.length > 2) {
          gaEvent("sight_reading", "chord", "hit");
          let notes = this.state.notes.clone()

          notes.shift()
          notes.pushRandom()

          this.state.stats.hitNotes([])

          this.setState({
            notes,
            noteShaking: false,
            heldNotes: {},
            touchedNotes: {},
          })

          this.state.slider.add(1)
        } else {
          gaEvent("sight_reading", "chord", "miss");

          this.state.stats.missNotes([])

          this.setState({
            noteShaking: true,
            heldNotes: {},
            touchedNotes: {},
          })

          setTimeout(() => this.setState({noteShaking: false}), 500);
        }
        break
      }
    }
  }

  // called on every noteOn
  // return true to trigger redraw
  checkPress() {
    switch (this.state.currentGenerator.mode) {
      case "notes": {
        let touched = Object.keys(this.state.touchedNotes);
        if (this.state.notes.matchesHead(touched, this.state.anyOctave)) {
          gaEvent("sight_reading", "note", "hit");

          // the written notes, what was touched doesn't know about flats
          let column = this.state.notes.currentColumn()
          this.state.stats.hitNotes(column);
          this.noteResults.add(this.currentSetup().key, column, !this.levelProgress.missed)
          this.levelProgress.hit()

          let betterLevel = this.betterLevel()
          if (betterLevel && this.state.autoLevel) {
            this.startLevelAutomatically(betterLevel)
            return true
          }

          let notes = this.state.notes.clone()
          notes.shift();
          notes.pushRandom();

          this.setState({
            // stays until it's answered, or until the other direction fits better
            suggestedLevel: betterLevel || this.state.suggestedLevel,
            notes,
            noteShaking: false,
            heldNotes: {},
            touchedNotes: {}
          })

          this.state.slider.add(1)

          return true
        } else {
          return false
        }
      }

      case "chords": {
        // chords only check on release
        return false
      }
    }
  }

  skipCurrentNote() {
    // Only support notes mode (not chords)
    if (this.state.currentGenerator?.mode !== "notes") {
      return
    }

    if (!this.state.notes || this.state.notes.length === 0) {
      return
    }

    const currentNotes = this.state.notes.currentColumn()

    // Play notes via MIDI output if available
    if (this.props.midiOutput && currentNotes.length > 0) {
      for (const note of currentNotes) {
        const pitch = parseNote(note)
        this.props.midiOutput.noteOn(pitch, 100)
      }

      setTimeout(() => {
        for (const note of currentNotes) {
          const pitch = parseNote(note)
          this.props.midiOutput.noteOff(pitch)
        }
      }, 300)
    }

    this.levelProgress.skip()

    // Advance to next note
    let notes = this.state.notes.clone()
    notes.shift()
    notes.pushRandom()

    this.setState({
      notes,
      noteShaking: false,
      heldNotes: {},
      touchedNotes: {}
    })

    this.state.slider.add(1)
  }

  pressNote(note) {
    switch (this.state.currentGenerator.mode) {
      case "chords": {
        let ignoreAbove = this.state.currentGeneratorSettings.ignoreAbove
        if (ignoreAbove != null) {
          console.log(parseNote(note), ignoreAbove, parseNote(note) > ignoreAbove)
          if (parseNote(note) > ignoreAbove) {
            return
          }
        }
        break
      }
    }

    this.setState((s) => ({
      heldNotes: {...s.heldNotes, [note]: true},
      touchedNotes: {...s.touchedNotes, [note]: true}
    }), () => this.checkPress())
  }

  releaseNote(note) {
    // note might no longer be considered held if we just moved to next note
    if (this.state.heldNotes[note]) {
      const heldNotes = {...this.state.heldNotes}
      delete heldNotes[note]

      this.setState((s) => {
        const heldNotes = {...s.heldNotes}
        delete heldNotes[note]
        return { heldNotes }
      }, () => {
        if (Object.keys(this.state.heldNotes).length == 0) {
          this.checkRelease()
        }
      })
    }
  }

  onMidiMessage(message) {
    let [raw, pitch, velocity] = message.data;

    let cmd = raw >> 4,
      channel = raw & 0xf,
      type = raw & 0xf0;

    let n = noteName(pitch)

    // console.debug("midi", pitch, velocity, NOTE_EVENTS[type])

    if (NOTE_EVENTS[type] == "noteOn") {
      if (velocity == 0) {
        this.releaseNote(n);
      } else if (!document.hidden) { // ignore when the browser tab isn't active
        this.pressNote(n);
      }
    }

    if (NOTE_EVENTS[type] == "noteOff") {
      this.releaseNote(n);
    }
  }

  toggleMode() {
    if (this.state.mode == "wait") {
      this.enterScrollMode();
    } else {
      this.enterWaitMode();
    }
  }

  enterWaitMode() {
    if (this.state.slider) {
      this.state.slider.cancel();
      // it might have been stopped halfway
      this.setOffset(0)
    }

    this.setState({
      mode: "wait",
      noteWidth: DEFAULT_NOTE_WIDTH,
      slider: new SlideToZero({
        speed: DEFAULT_SPEED,
        onUpdate: this.setOffset.bind(this)
      })
    })
  }

  enterScrollMode() {
    let noteWidth = DEFAULT_NOTE_WIDTH * 2;

    if (this.state.slider) {
      this.state.slider.cancel();
    }

    this.setState({
      mode: "scroll",
      noteWidth: noteWidth,
      slider: new SlideToZero({
        speed: this.state.scrollSpeed / 100,
        loopPhase: 1,
        initialValue: 4,
        onUpdate: value => {
          if (value < 0.5) {
            this.state.slider.value = 0.5
            this.state.slider.cancel()
          }

          this.setOffset(value)
        },
        onLoop: function() {
          this.state.stats.missNotes(this.state.notes.currentColumn());
          this.levelProgress.skip()
          let notes = this.state.notes.clone()
          notes.shift();
          notes.pushRandom();
          this.setState({ notes })
        }.bind(this)
      })
    });
  }

  setScrollSpeed(value) {
    let scrollSpeed = Math.round(value)
    this.setState({ scrollSpeed })

    // change the speed of the running animation without restarting it
    if (this.state.mode == "scroll") {
      this.state.slider.speed = scrollSpeed / 100
    }
  }

  // the current configuration as described in st/levels
  currentSetup() {
    return createSetup({
      staff: this.state.currentStaff,
      generator: this.state.currentGenerator,
      keySignature: this.state.keySignature,
      settings: this.state.currentGeneratorSettings,
      mode: this.state.mode,
      speed: this.state.scrollSpeed,
    })
  }

  // undefined when something else than a level is configured
  currentLevel() {
    return this.state.mode && findLevel(this.currentSetup())
  }

  // the level that fits the last results, undefined if it's the current one
  betterLevel() {
    let level = this.currentLevel()
    if (!level) { return }

    if (this.levelProgress.isReady()) {
      return nextLevel(level)
    }

    if (this.levelProgress.isStruggling()) {
      return previousLevel(level)
    }
  }

  resetLevelProgress() {
    this.levelProgress.reset()
    this.setState({ suggestedLevel: null })
  }

  startLevelAutomatically(level) {
    let isHarder = levelNumber(level) > levelNumber(this.currentLevel())

    this.setLevel(level)
    this.setState({
      noteShaking: false,
      startedLevel: { level, isHarder },
    })

    clearTimeout(this.startedLevelTimeout)
    this.startedLevelTimeout = setTimeout(() => {
      this.setState({ startedLevel: null })
    }, LEVEL_CHANGE_MESSAGE_TIME)
  }

  setAutoLevel(autoLevel) {
    saveAutoLevel(autoLevel)
    this.setState({ autoLevel })
  }

  setLevel(level) {
    this.applySetup(startLevel(level, loadLevelKeys()[level.id]))
  }

  applySetup(setup) {
    let {staff, generator, keySignature, settings, mode, speed} = resolveSetup(setup)

    this.setState({
      currentStaff: staff,
      currentGenerator: generator,
      currentGeneratorSettings: settings,
      keySignature,
      scrollSpeed: speed || this.state.scrollSpeed,
      notes: null,
      heldNotes: {},
      touchedNotes: {},
    }, () => {
      // componentDidUpdate has just requested the new notes, wait for them to
      // be on the page because the mode starts moving them right away
      this.setState({}, () => {
        if (mode == "scroll") {
          this.enterScrollMode()
        } else {
          this.enterWaitMode()
        }
      })
    })
  }

  setKeySignature(k) {
    this.setState({
      keySignature: k,
      notes: null
    })
  }

  setStaff(staff, callback) {
    if (this.state.currentStaff == staff) {
      return
    }

    let update = {
      currentStaff: staff,
      notes: null
    }

    // if the current generator is not compatible with new staff change it
    if (!this.state.currentGenerator || (this.state.currentGenerator.mode != staff.mode)) {
      let newGenerator = GENERATORS.find(g => staff.mode == g.mode)
      update.currentGenerator = newGenerator
      update.currentGeneratorSettings = {}
    } else {
      // the note range was chosen for the old staff and might not even overlap
      // with the new one, go back to using the entire staff
      let {noteRange, ...settings} = this.state.currentGeneratorSettings

      // let the generator adjust settings that don't fit the new staff
      if (this.state.currentGenerator.settingsForStaff) {
        settings = this.state.currentGenerator.settingsForStaff(staff, settings)
      }

      update.currentGeneratorSettings = settings
    }

    // The state change will trigger a call to this.refreshNoteList via
    // componentDidUpdate
    this.setState(update, callback)
    return update
  }

  setGenerator(generator, settings) {
    let update = {
      currentGenerator: generator,
      currentGeneratorSettings: settings,
    }

    // some settings only work on a particular staff (eg. both hands needs grand)
    let staffName = generator.requiredStaff && generator.requiredStaff(settings)
    if (staffName && staffName != this.state.currentStaff.name) {
      let staff = STAVES.find(s => s.name == staffName)
      if (staff) {
        update.currentStaff = staff
        update.notes = null
      }
    }

    this.setState(update)
  }

  // this is how slider offset is set
  setOffset(value) {
    if (!this.staff) { return; }
    this.staff.setOffset(value);
  }

  toggleFullscreen() {
    let el = this.refs.page_container
    if (el.webkitRequestFullscreen) {
      if (this.state.fullscreen) {
        document.webkitExitFullscreen()
        return
      }

      el.webkitRequestFullscreen()
      if (window.screen && window.screen.orientation && window.screen.orientation.lock) {
        window.screen.orientation.lock("landscape")
      }
    }
  }

  toggleSettings() {
    this.setState({
      settingsOpen: !this.state.settingsOpen
    });
    this.recalcFlex();
  }

  toggleKeyboard() {
    this.setState({keyboardOpen: !this.state.keyboardOpen});
    this.recalcFlex();
  }

  setShowComputerKeys(showComputerKeys) {
    saveShowComputerKeys(showComputerKeys)
    this.setState({ showComputerKeys })
  }

  recalcFlex() {
    this.refs.workspace.style.height = "0px";
    this.refs.workspace.offsetHeight;
    this.refs.workspace.style.height = "auto";
  }

  openStatsLightbox() {
    trigger(this, "showLightbox",
      <StatsLightbox
        resetStats={() => this.setState({stats: new NoteStats()})}
        stats={this.state.stats} />)
  }

  render() {
    return <div
      ref="page_container"
      className={classNames(styles.sight_reading_page, {
        [styles.fullscreen]: this.state.fullscreen,
        keyboard_open: this.state.keyboardOpen,
        settings_open: this.state.settingsOpen,
        [styles.scroll_mode]: this.state.mode == "scroll",
        [styles.wait_mode]: this.state.mode == "wait",
    })}>
      {this.renderWorkspace()}
      {this.renderKeyboard()}

      <TransitionGroup>
        {this.renderSettings()}
      </TransitionGroup>

      {this.renderKeyboardToggle()}
      <Hotkeys keyMap={this.keyMap} />
    </div>;
  }

  renderKeyboardToggle() {
    if (!this.state.currentStaff) { return }
    if (this.state.currentStaff.mode != "notes") { return }

    return <button
      onClick={this.toggleKeyboard.bind(this)}
      className={styles.keyboard_toggle}>
      {this.state.keyboardOpen ? t("practice.hide_keyboard") : t("practice.show_keyboard")}
    </button>
  }

  renderSettings() {
    // there's nothing to configure until the setup has been loaded
    if (!this.state.settingsOpen || !this.state.mode) {
      return;
    }

    return <CSSTransition classNames="slide_right" timeout={{enter: 200, exit: 100}}>
      <SettingsPanel
        close={this._toggleSettings ||= this.toggleSettings.bind(this)}
        staves={STAVES}
        generators={GENERATORS}
        saveGeneratorPreset={this.state.savingPreset}

        currentGenerator={this.state.currentGenerator}
        currentGeneratorSettings={this.state.currentGeneratorSettings}
        currentStaff={this.state.currentStaff}
        currentKey={this.state.keySignature}

        levels={LEVELS}
        currentLevel={this.currentLevel()}
        setLevel={this._setLevel ||= this.setLevel.bind(this)}
        autoLevel={this.state.autoLevel}
        setAutoLevel={this._setAutoLevel ||= this.setAutoLevel.bind(this)}

        setGenerator={this._setGenerator ||= this.setGenerator.bind(this)}

        setKeySignature={this._setKeySignature ||= this.setKeySignature.bind(this)}
        setStaff={this._setStaff ||= this.setStaff.bind(this)}

        showComputerKeys={this.state.showComputerKeys}
        setShowComputerKeys={this._setShowComputerKeys ||= this.setShowComputerKeys.bind(this)}
      />
    </CSSTransition>
  }

  // the range of the staff, extended to fit exercises that go beyond it
  keyboardRange() {
    let [lower, upper] = this.state.currentStaff.range.map(parseNote)
    let generator = this.state.notes && this.state.notes.generator

    if (generator && generator.allColumns) {
      let pitches = generator.allColumns().flat().map(parseNote)
      lower = Math.min(lower, ...pitches)
      upper = Math.max(upper, ...pitches)

      // always end on white keys
      if (isBlackKey(noteName(lower))) { lower -= 1 }
      if (isBlackKey(noteName(upper))) { upper += 1 }
    }

    return [lower, upper]
  }

  renderKeyboard() {
    if (!this.state.currentStaff) { return }
    if (this.state.currentStaff.mode != "notes") { return }
    if (!this.state.keyboardOpen) { return }

    let [lower, upper] = this.keyboardRange()

    return <Keyboard
      lower={lower}
      upper={upper}
      midiOutput={this.props.midiOutput}
      heldNotes={this.state.heldNotes}
      showComputerKeys={this.state.showComputerKeys}
      computerKeysRoot={this.state.currentStaff.computerKeysRoot}
      onKeyDown={this.pressNote}
      onKeyUp={this.releaseNote} />;
  }

  renderCurrentLevel() {
    if (!this.state.mode) { return }
    let level = this.currentLevel()

    return <div className={styles.current_level}>
      <strong>{level ? t("levels.level", { number: levelNumber(level) }) : t("levels.custom")}</strong>
      {" "}
      {level && <span className={styles.level_name}>
        {t("levels.name_in_key", {
          name: levelName(level),
          key: majorKeyLabel(this.state.keySignature),
        })}
      </span>}
    </div>
  }

  // shows either a suggestion or what has just been changed
  renderLevelMessage() {
    let currentLevel = this.currentLevel()
    if (!currentLevel) { return }

    let {startedLevel, suggestedLevel} = this.state

    if (startedLevel && startedLevel.level == currentLevel) {
      let number = levelNumber(currentLevel)

      return <div className={styles.level_message} role="status">
        {startedLevel.isHarder ? t("levels.moved_up", { number }) : t("levels.moved_down", { number })}
      </div>
    }

    if (!suggestedLevel) { return }

    let number = levelNumber(suggestedLevel)
    let isHarder = number > levelNumber(currentLevel)

    return <div className={styles.level_message} role="status">
      <span title={levelLabel(suggestedLevel)}>
        {isHarder ? t("levels.ready", { number }) : t("levels.go_back", { number })}
      </span>
      <button type="button" onClick={() => this.setLevel(suggestedLevel)}>{t("levels.start")}</button>
      <button type="button" className="outline" onClick={() => this.resetLevelProgress()}>{t("levels.not_now")}</button>
    </div>
  }

  renderWorkspace() {
    if (this.state.stats.streak) {
      var streak = <div className={sharedStyles.stat_container}>
        <div className={sharedStyles.value}>{this.state.stats.streak}</div>
        <div className={sharedStyles.label}>{t("practice.streak")}</div>
      </div>
    }

    let fullscreenButton
    if (document.body.webkitRequestFullscreen && !this.state.fullscreen) {
      fullscreenButton = <button
        type="button"
        onClick={e => this.toggleFullscreen()}
      >{t("practice.fullscreen")}</button>
    }

    let header = <div className={styles.workspace_header}>
      <div className="header_buttons">
        <button
          onClick={this.toggleSettings.bind(this)}
          className="settings_toggle">
          {t("practice.configure")}
        </button>
        {" "}
        {fullscreenButton}
      </div>

      {this.renderCurrentLevel()}

      <div className={styles.stats}>
        {streak}

        <div className={sharedStyles.stat_container} onClick={this.openStatsLightbox.bind(this)}>
          <div className={sharedStyles.value}>{this.state.stats.hits}</div>
          <div className={sharedStyles.label}>{t("practice.hits")}</div>
        </div>

        <div className={sharedStyles.stat_container} onClick={this.openStatsLightbox.bind(this)}>
          <div className={sharedStyles.value}>{this.state.stats.misses}</div>
          <div className={sharedStyles.label}>{t("practice.misses")}</div>
        </div>
      </div>
    </div>

    let debug = <div className="debug">
      <pre>
        held: {JSON.stringify(this.state.heldNotes)}
        {" "}
        touched: {JSON.stringify(this.state.touchedNotes)}
      </pre>
    </div>

    let toolbar = <div className={styles.toolbar}>
      {this.renderLevelMessage()}

      <div className={styles.labeled_tool}>
        <span className={styles.label}>{t("practice.mode")}</span>
        <div
          onClick={this.toggleMode.bind(this)}
          className={classNames(styles.toggle_switch, {
            first: this.state.mode == "wait",
            [styles.second]: this.state.mode == "scroll",
          })}>
          <span className={styles.toggle_option}>{t("practice.wait")}</span>
          <span className={styles.toggle_option}>{t("practice.scroll")}</span>
        </div>
      </div>

      <span className={classNames("speed_picker", sliderStyles.slider_input, "slider_input")}>
        <span className={classNames(sliderStyles.slider_label, "slider_label")}>{t("practice.speed")}</span>
        <Slider
          min={MIN_SPEED}
          max={MAX_SPEED}
          onChange={this._setScrollSpeed ||= this.setScrollSpeed.bind(this)}
          value={+this.state.scrollSpeed} />
        <span className={classNames(sliderStyles.slider_value, "slider_value")}>{ this.state.scrollSpeed }</span>
      </span>
    </div>

    let staff

    if (this.state.currentStaff) {
      // new renderer with mode notes only
      if (this.state.newRenderer && this.state.currentStaff.mode == "notes") {
        staff = <StaffTwo
           ref= {staff => this.staff = staff}
           type = {this.state.currentStaff.name}
           heldNotes = {this.state.heldNotes}
           notes = {this.state.notes}
           keySignature = {this.state.keySignature}
           noteWidth = {this.state.noteWidth}
           noteShaking = {this.state.noteShaking}
           scale = {this.state.scale}
          />
      } else {
        staff = this.state.currentStaff.render.call(this, {
          heldNotes: this.state.heldNotes,
          notes: this.state.notes,
          keySignature: this.state.keySignature,
          noteWidth: this.state.noteWidth,
          noteShaking: this.state.noteShaking,
          scale: this.state.scale,
        })
      }
    }

    return <div ref="workspace" className={styles.workspace}>
      <div className={styles.workspace_wrapper}>
        {header}
        <div className={classNames(staffStyles.staff_wrapper, styles.staff_wrapper)}>
          {staff}
        </div>
        {toolbar}
      </div>
    </div>;
  }

}
