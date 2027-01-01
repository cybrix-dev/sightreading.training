import NoteStats from "st/note_stats"
import SlideToZero from "st/slide_to_zero"
import TempoSlider from "st/components/tempo_slider"
import Keyboard from "st/components/keyboard"
import StatsLightbox from "st/components/sight_reading/stats_lightbox"
import Hotkeys from "st/components/hotkeys"

import ExerciseLayout from "st/components/exercise_layout"

import styles from "./sight_reading_page.module.css"
import layoutStyles from "st/components/exercise_layout.module.css"
import staffStyles from "st/components/staff.module.css"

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
import LevelMessage from "st/components/level_message"
import LevelBar from "st/components/level_bar"
import NoteResults from "st/note_results"
import {practiceWeight, loadPracticeWeak, savePracticeWeak} from "st/practice_weights"
import {loadShowComputerKeys, saveShowComputerKeys} from "st/keyboard_input"
import {loadHandHints, saveHandHints} from "st/hand_hints"
import {t} from "st/i18n"
import {majorKeyLabel} from "st/note_labels"

import * as React from "react"
import classNames from "classnames"

import * as types from "prop-types"

import {getSession} from "st/app"

import {StaffTwo} from "st/components/staff_two"
import {firstNoteLeft, staffSpread, HEAD_WIDTH} from "st/components/staff_notes"
import {LayoutContext} from "st/components/layout_context"
import {noteColumnCount} from "st/layout_mode"

const DEFAULT_NOTE_WIDTH = 100
const DEFAULT_SPEED = 4

// how far away from its place the current note waits when scrolling, in columns
const SCROLL_STOP = 0.5

// from the edge of the white area to the staff: the padding and the border in
// st/components/staff.module.css
const STAFF_LEFT = 46

// the mark for the current note, see .scroll_mode in the styles
const DUE_WIDTH = 120

// how long the message about an automatic level change is shown
const LEVEL_CHANGE_MESSAGE_TIME = 8000

export default class SightReadingPage extends React.Component {
  static contextType = LayoutContext

  constructor(props) {
    super(props);

    this.pressNote = this.pressNote.bind(this)
    this.releaseNote = this.releaseNote.bind(this)

    this.keyMap = {
      " ": event => {
        // it scrolls the page otherwise
        event.preventDefault()
        this.midiButtons.play()
      },
      "right": () => this.skipCurrentNote(),
      "esc": event => {
        if (this.state.mode != "scroll") { return }
        event.preventDefault()
        this.enterWaitMode()
      },
    }

    // see st/midi_buttons, there's nothing to play until the setup has been loaded
    this.midiButtons = {
      play: () => this.state.mode && this.toggleMode(),
      stop: () => this.state.mode == "scroll" && this.enterWaitMode(),
      next: () => this.skipCurrentNote(),
    }

    this.staffWrapper = React.createRef()

    this.levelProgress = new LevelProgress()
    this.noteResults = new NoteResults()
    this.saveNoteResults = this.noteResults.save.bind(this.noteResults)

    const session = getSession()

    this.state = {
      autoLevel: loadAutoLevel("sight_reading"),
      practiceWeak: loadPracticeWeak("sight_reading"),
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

      bufferSize: 10, // columns of notes, see refreshBufferSize
      showComputerKeys: loadShowComputerKeys(),
      handHints: loadHandHints(),
      stats: new NoteStats(session.currentUser),
      keySignature: new KeySignature(0),
    }
  }

  // TODO trigger this as watching component
  componentDidUpdate(prevProps, prevState) {
    if (this.lastLayout != this.context) {
      this.lastLayout = this.context
      // the distance depends on the size of the notes
      this.setOffset(this.state.slider?.value || 0)
      this.refreshBufferSize()
    }

    if (prevState.noteWidth != this.state.noteWidth) {
      this.refreshBufferSize()
    }

    // transitioning to new staff or generator or key signature
    if (prevState.currentStaff != this.state.currentStaff ||
        prevState.currentGenerator != this.state.currentGenerator ||
        prevState.currentGeneratorSettings != this.state.currentGeneratorSettings ||
        prevState.keySignature != this.state.keySignature ||
        prevState.practiceWeak != this.state.practiceWeak)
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

    this.lastLayout = this.context
    this.observer = new ResizeObserver(([{target}]) => {
      this.staffWidth = target.offsetWidth
      this.refreshBufferSize()
    })
    this.observer.observe(this.staffWrapper.current)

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

    window.addEventListener("pagehide", this.saveNoteResults)
  }

  componentWillUnmount() {
    this.observer.disconnect()
    window.removeEventListener("pagehide", this.saveNoteResults)
    this.saveNoteResults()
    clearTimeout(this.startedLevelTimeout)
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
    }, this.state.bufferSize, this.noteWeight())

    return this.setState({ notes: notes })
  }

  // for the generator, undefined when all notes should come up equally often
  noteWeight() {
    if (!this.state.practiceWeak && !this.props.inSession) { return }
    let {key} = this.currentSetup()
    return note => practiceWeight(this.noteResults.get(key, note))
  }

  // There have to be enough notes for the width of the staff
  refreshBufferSize() {
    if (!this.staffWidth) { return }

    let {mode, scale} = this.context
    let {noteWidth, keySignature} = this.state
    let bufferSize = noteColumnCount({
      mode,
      width: this.staffWidth,
      start: STAFF_LEFT + firstNoteLeft(keySignature, scale),
      noteWidth: noteWidth * scale,
    })

    if (bufferSize == this.state.bufferSize) { return }

    // if there are too many they're used up first, the next ones depend on them
    this.setState(({notes}) => ({
      bufferSize,
      notes: notes && this.fillNotes(notes.clone(), bufferSize),
    }))
  }

  fillNotes(notes, bufferSize=this.state.bufferSize) {
    notes.fillBuffer(bufferSize - notes.length)
    return notes
  }

  // the notes without the current one
  advanceNotes() {
    let notes = this.state.notes.clone()
    notes.shift()
    return this.fillNotes(notes)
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

        if (this.changeLevel()) {
          break
        }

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
          let notes = this.advanceNotes()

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

          if (this.changeLevel()) {
            return true
          }

          let notes = this.advanceNotes()

          this.setState({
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
    let notes = this.advanceNotes()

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
          if (value < SCROLL_STOP) {
            // it's further than that when there are few frames a second
            value = this.state.slider.value = SCROLL_STOP
            this.state.slider.cancel()
          }

          this.setOffset(value)
        },
        onLoop: function() {
          this.state.stats.missNotes(this.state.notes.currentColumn());
          this.levelProgress.skip()
          this.setState({ notes: this.advanceNotes() })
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

  // Offers a level that fits better, or starts it. Returns true if it was started
  changeLevel() {
    let level = this.betterLevel()
    if (!level) { return false }

    if (this.state.autoLevel) {
      this.startLevelAutomatically(level)
      return true
    }

    // stays until it's answered, or until the other direction fits better
    this.setState({ suggestedLevel: level })
    return false
  }

  resetLevelProgress() {
    let level = this.currentLevel()

    this.levelProgress.reset({
      hasPrevious: !!level && !!previousLevel(level),
      hasNext: !!level && !!nextLevel(level),
    })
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
    saveAutoLevel("sight_reading", autoLevel)
    this.setState({ autoLevel })
  }

  setPracticeWeak(practiceWeak) {
    savePracticeWeak("sight_reading", practiceWeak)
    this.setState({ practiceWeak })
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

  setShowComputerKeys(showComputerKeys) {
    saveShowComputerKeys(showComputerKeys)
    this.setState({ showComputerKeys })
  }

  setHandHints(handHints) {
    saveHandHints(handHints)
    this.setState({ handHints })
  }

  openStatsLightbox() {
    trigger(this, "showLightbox",
      <StatsLightbox
        resetStats={() => this.setState({stats: new NoteStats()})}
        stats={this.state.stats} />)
  }

  render() {
    return <ExerciseLayout
      className={classNames(styles.sight_reading_page, {
        [styles.scroll_mode]: this.state.mode == "scroll",
        [styles.wait_mode]: this.state.mode == "wait",
      })}
      title={this.renderCurrentLevel()}
      stats={this.state.stats}
      onShowStats={this._openStatsLightbox ||= this.openStatsLightbox.bind(this)}
      toolbar={this.renderToolbar()}
      keyboard={this.renderKeyboard()}
      // there's nothing to configure until the setup has been loaded
      renderSettings={this.state.mode && (close => this.renderSettings(close))}
    >
      <div
        ref={this.staffWrapper}
        style={{ "--due-left": `${this.dueLeft()}px` }}
        className={classNames(staffStyles.staff_wrapper, styles.staff_wrapper)}>
        {this.renderStaff()}
      </div>
      <Hotkeys keyMap={this.keyMap} />
    </ExerciseLayout>
  }

  // where the mark for the current note starts when scrolling, the note waits in its middle
  dueLeft() {
    let {currentStaff, keySignature, noteWidth} = this.state
    let {scale} = this.context

    if (currentStaff?.mode == "chords") { return 40 }

    return STAFF_LEFT + firstNoteLeft(keySignature, scale) + SCROLL_STOP * noteWidth * scale -
      (DUE_WIDTH - HEAD_WIDTH) / 2 * staffSpread(scale)
  }

  renderSettings(close) {
    return <SettingsPanel
      close={close}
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
      practiceWeak={this.state.practiceWeak}
      inSession={this.props.inSession}
      setPracticeWeak={this._setPracticeWeak ||= this.setPracticeWeak.bind(this)}

      setGenerator={this._setGenerator ||= this.setGenerator.bind(this)}

      setKeySignature={this._setKeySignature ||= this.setKeySignature.bind(this)}
      setStaff={this._setStaff ||= this.setStaff.bind(this)}

      showComputerKeys={this.state.showComputerKeys}
      setShowComputerKeys={this._setShowComputerKeys ||= this.setShowComputerKeys.bind(this)}

      handHints={this.state.handHints}
      setHandHints={this._setHandHints ||= this.setHandHints.bind(this)}
    />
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

    return <>
      <strong>{level ? t("levels.level", { number: levelNumber(level) }) : t("levels.custom")}</strong>
      {" "}
      {level && <span className={layoutStyles.title_details}>
        {t("levels.name_in_key", {
          name: levelName(level),
          key: majorKeyLabel(this.state.keySignature),
        })}
      </span>}
      {level && this.renderLevelBar(level)}
    </>
  }

  renderLevelBar(level) {
    let previous = previousLevel(level)
    let next = nextLevel(level)

    return <LevelBar
      position={this.levelProgress.position}
      remaining={this.levelProgress.remaining(true)}
      previous={previous && levelNumber(previous)}
      next={next && levelNumber(next)} />
  }

  renderLevelMessage() {
    let currentLevel = this.currentLevel()
    if (!currentLevel) { return }

    let {startedLevel, suggestedLevel} = this.state

    return <LevelMessage
      started={startedLevel && startedLevel.level == currentLevel ? {
        number: levelNumber(currentLevel),
        isHarder: startedLevel.isHarder,
      } : null}
      suggested={suggestedLevel && {
        number: levelNumber(suggestedLevel),
        isHarder: levelNumber(suggestedLevel) > levelNumber(currentLevel),
        name: levelLabel(suggestedLevel),
      }}
      onStart={() => this.setLevel(suggestedLevel)}
      onDismiss={() => this.resetLevelProgress()} />
  }

  renderToolbar() {
    return <>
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

      <TempoSlider
        min={MIN_SPEED}
        max={MAX_SPEED}
        defaultValue={100}
        onChange={this._setScrollSpeed ||= this.setScrollSpeed.bind(this)}
        value={+this.state.scrollSpeed} />
    </>
  }

  renderStaff() {
    if (!this.state.currentStaff) { return }

    // new renderer with mode notes only
    if (this.state.newRenderer && this.state.currentStaff.mode == "notes") {
      return <StaffTwo
        ref={staff => this.staff = staff}
        type={this.state.currentStaff.name}
        heldNotes={this.state.heldNotes}
        notes={this.state.notes}
        keySignature={this.state.keySignature}
        noteWidth={this.state.noteWidth}
        noteShaking={this.state.noteShaking}
        scale={this.context.scale}
      />
    }

    return this.state.currentStaff.render.call(this, {
      heldNotes: this.state.heldNotes,
      notes: this.state.notes,
      keySignature: this.state.keySignature,
      noteWidth: this.state.noteWidth,
      noteShaking: this.state.noteShaking,
      scale: this.context.scale,
      showHands: this.state.handHints.hands,
      showFingers: this.state.handHints.fingers,
    })
  }
}
