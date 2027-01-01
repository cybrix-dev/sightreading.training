import * as React from "react"
import * as types from "prop-types"
import classNames from "classnames"

import ExerciseLayout from "st/components/exercise_layout"
import Hotkeys from "st/components/hotkeys"
import Keyboard from "st/components/keyboard"
import KeyboardSettings from "st/components/keyboard_settings"
import LayoutSettings from "st/components/layout_settings"
import LevelBar from "st/components/level_bar"
import LevelMessage from "st/components/level_message"
import RhythmFeedback from "st/components/rhythm_feedback"
import RhythmStaff from "st/components/rhythm_staff"
import PracticeWeakSetting from "st/components/practice_weak_setting"
import Select from "st/components/select"
import TempoMessage from "st/components/tempo_message"
import TempoSlider from "st/components/tempo_slider"

import RhythmClock from "st/rhythm_clock"
import {NoOutputError} from "st/rhythm_output"
import {RhythmRecorder, judgeLine} from "st/rhythm_timing"
import {LATENCY_LINE, LATENCY_BPM, measureLatency, loadLatency, saveLatency} from "st/rhythm_latency"
import RhythmResults, {LineTries} from "st/rhythm_results"
import {practiceWeight, loadPracticeWeak, savePracticeWeak} from "st/practice_weights"
import LevelProgress from "st/level_progress"
import TempoProgress from "st/tempo_progress"
import {loadAutoLevel, saveAutoLevel} from "st/levels"
import {
  RHYTHM_EXERCISES, RHYTHM_LEVELS, RHYTHM_NOTE_LEVELS, LEVEL_UP_COUNT, MIN_BPM, MAX_BPM, DEFAULT_BPM, BEAT,
  randomLine, rhythmLevelName, loadRhythmSettings, saveRhythmSettings
} from "st/rhythms"
import {loadShowComputerKeys, saveShowComputerKeys} from "st/keyboard_input"
import {parseMidiMessage, MidiChannel} from "st/midi"
import {trigger} from "st/events"
import {setTitle} from "st/globals"
import {t} from "st/i18n"

import layoutStyles from "st/components/exercise_layout.module.css"
import settingsPanelStyles from "st/components/settings_panel.module.css"
import styles from "./rhythm_page.module.css"

// the last note can be late too, in milliseconds
const LAST_NOTE_TIME = 300

// how long the message about an automatic level change is shown
const LEVEL_CHANGE_MESSAGE_TIME = 8000

let levelsFor = exercise => exercise == "notes" ? RHYTHM_NOTE_LEVELS : RHYTHM_LEVELS
let levelNumber = (level, exercise) => levelsFor(exercise).indexOf(level) + 1

class SettingsPanel extends React.PureComponent {
  static propTypes = {
    close: types.func.isRequired,
    exercise: types.string.isRequired,
    setExercise: types.func.isRequired,
    levels: types.array.isRequired,
    level: types.object.isRequired,
    setLevel: types.func.isRequired,
    autoLevel: types.bool.isRequired,
    setAutoLevel: types.func.isRequired,
    practiceWeak: types.bool.isRequired,
    setPracticeWeak: types.func.isRequired,
    inSession: types.bool,
    showCounting: types.bool.isRequired,
    setShowCounting: types.func.isRequired,
    showCursor: types.bool.isRequired,
    setShowCursor: types.func.isRequired,
    showDurationBars: types.bool.isRequired,
    setShowDurationBars: types.func.isRequired,
    showFingers: types.bool.isRequired,
    setShowFingers: types.func.isRequired,
    latency: types.number, // in milliseconds, if it has been measured
    startMeasuring: types.func.isRequired,
    showComputerKeys: types.bool.isRequired,
    setShowComputerKeys: types.func.isRequired,
  }

  render() {
    let {exercise, setExercise, levels, level, setLevel, latency, startMeasuring} = this.props

    let checkbox = (label, checked, onChange) => <label className={settingsPanelStyles.checkbox_row}>
      <input type="checkbox" checked={checked} onChange={e => onChange(e.target.checked)} />
      {" "}
      {label}
    </label>

    return <section className={settingsPanelStyles.settings_panel}>
      <div className={settingsPanelStyles.settings_header}>
        <h3>{t("common.settings")}</h3>
        <button type="button" onClick={this.props.close}>{t("common.close")}</button>
      </div>

      <section className={settingsPanelStyles.settings_group}>
        <h4>{t("rhythm.exercises")}</h4>
        <div className={settingsPanelStyles.button_group}>
          {RHYTHM_EXERCISES.map(name =>
            <button
              key={name}
              type="button"
              className={classNames(settingsPanelStyles.toggle_option, {
                [settingsPanelStyles.active]: exercise == name
              })}
              onClick={() => setExercise(name)}>
              {t(`rhythm.exercise.${name}`)}
            </button>
          )}
        </div>
      </section>

      <section className={settingsPanelStyles.settings_group}>
        <h4>{t("settings.level")}</h4>
        <Select
          className={settingsPanelStyles.level_select}
          value={levels.indexOf(level)}
          onChange={idx => setLevel(levels[idx])}
          options={levels.map((level, idx) => ({
            name: `${idx + 1}. ${rhythmLevelName(level)}`, value: idx
          }))} />
        {checkbox(t("settings.auto_level"), this.props.autoLevel, this.props.setAutoLevel)}
        <PracticeWeakSetting
          inSession={this.props.inSession}
          practiceWeak={this.props.practiceWeak}
          setPracticeWeak={this.props.setPracticeWeak} />
      </section>

      <section className={settingsPanelStyles.settings_group}>
        <h4>{t("rhythm.hints")}</h4>
        {checkbox(t("rhythm.show_counting"), this.props.showCounting, this.props.setShowCounting)}
        {checkbox(t("rhythm.show_cursor"), this.props.showCursor, this.props.setShowCursor)}
        {checkbox(t("rhythm.show_duration_bars"), this.props.showDurationBars, this.props.setShowDurationBars)}
        {exercise == "notes" && checkbox(t("settings.show_fingers"), this.props.showFingers, this.props.setShowFingers)}
      </section>

      <section className={classNames(settingsPanelStyles.settings_group, styles.latency_settings)}>
        <h4>{t("rhythm.latency")}</h4>
        <span>{latency == null ? t("rhythm.latency_unknown") : t("rhythm.latency_value", { ms: latency })}</span>
        <button type="button" onClick={startMeasuring}>{t("rhythm.measure")}</button>
      </section>

      <LayoutSettings />

      <KeyboardSettings
        showComputerKeys={this.props.showComputerKeys}
        setShowComputerKeys={this.props.setShowComputerKeys} />
    </section>
  }
}

// Reading rhythms: four measures to play along with a metronome, or to listen to
export default class RhythmPage extends React.PureComponent {
  constructor(props) {
    super(props)

    let {exercise, level, notesLevel, bpm, showCounting, showCursor, showFingers, showDurationBars} = loadRhythmSettings()
    let currentLevel = exercise == "notes" ? notesLevel : level
    let practiceWeak = loadPracticeWeak("rhythm")

    this.results = new RhythmResults()

    this.state = {
      exercise,
      level,
      notesLevel,
      bpm,
      showCounting,
      showCursor,
      showFingers,
      showDurationBars,
      line: this.createLine(currentLevel, null, practiceWeak),
      feedback: null, // how the line was played, see judgeLine
      notCounted: null, // why the feedback made no difference for the level, "known" or "wrong"

      autoLevel: loadAutoLevel("rhythm"),
      practiceWeak,
      suggestedLevel: null, // one that fits better, see betterLevel
      startedLevel: null, // while there's a message about it, { level, isHarder }
      suggestedBpm: null, // a tempo that fits better, see st/tempo_progress
      stats: { streak: 0, hits: 0, misses: 0 }, // of the measures

      running: null, // "playing" for the user, "listening" when it's the app
      countIn: null, // the beat that's heard before the line starts
      soundError: null, // "failed", or the reason of a NoOutputError

      latency: loadLatency(this.midiChannel), // of the output, null if it's unknown
      measuring: null, // there's another line to measure it: "ready", "failed" or "done"

      heldNotes: {},
      showComputerKeys: loadShowComputerKeys(),
    }

    this.tries = new LineTries() // of the current line
    this.levelProgress = new LevelProgress()
    this.tempoProgress = new TempoProgress()
    this.startProgress(currentLevel, exercise)

    this.staff = React.createRef()
    this.clock = new RhythmClock({
      onUpdate: ticks => this.showPosition(ticks),
      onEnd: () => this.finish(),
    })

    this.keyMap = {
      " ": event => {
        // it scrolls the page otherwise
        event.preventDefault()
        this.goOn()
      },
      "right": () => this.next(),
      "esc": event => {
        if (!this.state.running) { return }
        event.preventDefault()
        this.stop()
      },
    }

    // see st/midi_buttons
    this.midiButtons = {
      play: () => this.toggle("listening"),
      stop: () => this.stop(),
      record: () => this.goOn(),
      next: () => this.next(),
    }

    this.setExercise = this.setExercise.bind(this)
    this.setLevel = this.setLevel.bind(this)
    this.setAutoLevel = this.setAutoLevel.bind(this)
    this.setPracticeWeak = this.setPracticeWeak.bind(this)
    this.setBpm = this.setBpm.bind(this)
    this.setShowCounting = this.setShowCounting.bind(this)
    this.setShowCursor = this.setShowCursor.bind(this)
    this.setShowDurationBars = this.setShowDurationBars.bind(this)
    this.setShowFingers = this.setShowFingers.bind(this)
    this.setShowComputerKeys = this.setShowComputerKeys.bind(this)
    this.startMeasuring = this.startMeasuring.bind(this)
    this.next = this.next.bind(this)
    this.pickMidi = this.pickMidi.bind(this)
    this.pressNote = this.pressNote.bind(this)
    this.releaseNote = this.releaseNote.bind(this)
  }

  get currentLevel() {
    return this.state.exercise == "notes" ? this.state.notesLevel : this.state.level
  }

  // previous: the line before, if there was one
  createLine(level, previous, practiceWeak=this.state.practiceWeak) {
    let eventWeight = practiceWeak || this.props.inSession ? name => practiceWeight(this.results.get(name)) : undefined
    return randomLine(level, previous, undefined, eventWeight)
  }

  // null if the browser plays the sounds
  get midiChannel() {
    let {midiOutput} = this.props
    return midiOutput instanceof MidiChannel ? midiOutput : null
  }

  // the line that's shown
  get line() {
    return this.state.measuring ? LATENCY_LINE : this.state.line
  }

  componentDidMount() {
    setTitle(t("nav.rhythm"))

    // It takes a moment, this way it's done when it's needed. If it doesn't work there's
    // another try then
    this.clock.load().catch(() => {})
  }

  componentDidUpdate(prevProps, prevState) {
    if (["exercise", "level", "notesLevel", "bpm", "showCounting", "showCursor", "showFingers", "showDurationBars"]
      .some(name => prevState[name] != this.state[name])
    ) {
      saveRhythmSettings(this.state)
    }

    if (prevProps.midiOutput != this.props.midiOutput) {
      this.stop()
      this.setState({ latency: loadLatency(this.midiChannel) })
    }
  }

  componentWillUnmount() {
    clearTimeout(this.startedLevelTimeout)
    this.clock.close()
  }

  onMidiMessage(message) {
    let [type, note] = parseMidiMessage(message) || []

    if (type == "noteOn" && !document.hidden) { // ignore when the browser tab isn't active
      this.pressNote(note, message.timeStamp)
    }

    if (type == "noteOff") {
      this.releaseNote(note, message.timeStamp)
    }
  }

  // time: of the event, like performance.now()
  pressNote(note, time) {
    if (this.recorder && this.clock.isRunning) {
      this.recorder.press(note, this.clock.ticksAt(time))
    }

    this.setState(({heldNotes}) => ({ heldNotes: {...heldNotes, [note]: true} }))
  }

  releaseNote(note, time) {
    if (this.recorder && this.clock.isRunning) {
      this.recorder.release(note, this.clock.ticksAt(time))
    }

    this.setState(({heldNotes: {[note]: released, ...heldNotes}}) => ({ heldNotes }))
  }

  setExercise(exercise) {
    if (exercise == this.state.exercise) { return }
    let level = exercise == "notes" ? this.state.notesLevel : this.state.level

    this.stop()
    this.tries = new LineTries()
    this.startProgress(level, exercise)
    this.resetTempoProgress()
    this.setState({
      exercise,
      line: this.createLine(level),
      feedback: null,
      measuring: null,
      suggestedLevel: null,
      startedLevel: null,
      stats: { streak: 0, hits: 0, misses: 0 },
    })
  }

  setLevel(level) {
    let {exercise} = this.state
    let key = exercise == "notes" ? "notesLevel" : "level"

    this.stop()
    this.tries = new LineTries()
    this.startProgress(level, exercise)
    this.resetTempoProgress()
    this.setState({ [key]: level, line: this.createLine(level), feedback: null, measuring: null, suggestedLevel: null })
  }

  setAutoLevel(autoLevel) {
    saveAutoLevel("rhythm", autoLevel)
    this.setState({ autoLevel })
  }

  // it's for the next line, the current one stays
  setPracticeWeak(practiceWeak) {
    savePracticeWeak("rhythm", practiceWeak)
    this.setState({ practiceWeak })
  }

  startProgress(level, exercise=this.state.exercise) {
    let levels = levelsFor(exercise)
    let number = levelNumber(level, exercise)

    this.levelProgress.reset({
      hasPrevious: number > 1,
      hasNext: number < levels.length,
      streakCount: LEVEL_UP_COUNT,
    })
  }

  // the level that fits the last measures, undefined if it's the current one
  betterLevel() {
    let levels = levelsFor(this.state.exercise)
    let idx = levels.indexOf(this.currentLevel)

    if (this.levelProgress.isReady()) {
      return levels[idx + 1]
    }

    if (this.levelProgress.isStruggling()) {
      return levels[idx - 1]
    }
  }

  // called with the feedback of the tries that count, see LineTries
  count({measures}) {
    let {exercise, autoLevel, suggestedLevel} = this.state
    let level = this.currentLevel

    // It only changes by itself when the line is left. Until then the mistakes can be made up
    // for, and it doesn't get easier
    if (autoLevel && suggestedLevel && levelNumber(suggestedLevel, exercise) < levelNumber(level, exercise)) {
      suggestedLevel = null
    }

    // otherwise it stays until it's answered, or until the other direction fits better
    for (let isRight of measures) {
      this.levelProgress.add(isRight)
      suggestedLevel = this.betterLevel() || suggestedLevel
    }

    this.setState(({stats}) => ({
      suggestedLevel,
      stats: measures.reduce(({streak, hits, misses}, isRight) => isRight ?
        { streak: streak + 1, hits: hits + 1, misses } :
        { streak: 0, hits, misses: misses + 1 }, stats),
    }))
  }

  // another line, or back to the one from before when the latency was measured
  next() {
    let {exercise, measuring, autoLevel, suggestedLevel} = this.state
    let level = this.currentLevel

    if (measuring) {
      this.stop()
      this.setState({ measuring: null })
      return
    }

    // the feedback was still about the level before
    if (autoLevel && suggestedLevel) {
      this.setLevel(suggestedLevel)
      this.setState({
        startedLevel: {
          level: suggestedLevel,
          isHarder: levelNumber(suggestedLevel, exercise) > levelNumber(level, exercise),
        }
      })

      clearTimeout(this.startedLevelTimeout)
      this.startedLevelTimeout = setTimeout(() => {
        this.setState({ startedLevel: null })
      }, LEVEL_CHANGE_MESSAGE_TIME)
      return
    }

    this.stop()
    this.tries = new LineTries()
    this.setState(({line}) => ({ line: this.createLine(level, line), feedback: null }))
  }

  setBpm(bpm) {
    // it would be out of sync otherwise
    this.stop()
    this.resetTempoProgress()
    this.setState({ bpm, feedback: null })
  }

  // a line that's done isn't repeated, like when going on without another tempo
  acceptBpm(bpm) {
    let {isDone} = this
    this.setBpm(bpm)
    if (isDone) { this.next() }
  }

  setShowCounting(showCounting) {
    this.setState({ showCounting })
  }

  setShowCursor(showCursor) {
    this.setState({ showCursor })
  }

  setShowDurationBars(showDurationBars) {
    this.setState({ showDurationBars })
  }

  setShowFingers(showFingers) {
    this.setState({ showFingers })
  }

  setShowComputerKeys(showComputerKeys) {
    saveShowComputerKeys(showComputerKeys)
    this.setState({ showComputerKeys })
  }

  startMeasuring() {
    this.stop()
    this.setState({ measuring: "ready", feedback: null })
  }

  // running: "playing" or "listening"
  toggle(running) {
    if (this.state.running == running) {
      this.stop()
    } else {
      this.start(running)
    }
  }

  // if there's nothing left to do for the line. A level that was too hard isn't practiced
  // any longer
  get isDone() {
    let {measuring, feedback, autoLevel, suggestedLevel} = this.state
    return measuring == "done" || !!feedback?.isPerfect || !!feedback && autoLevel && !!suggestedLevel
  }

  // Does what's next, that's enough to practice line after line without the mouse: play the
  // line, again if there was a mistake, and get another one
  goOn() {
    if (!this.state.running && this.isDone) {
      this.next()
    } else {
      this.toggle("playing")
    }
  }

  start(running) {
    let {bpm, latency, measuring} = this.state
    let isPlaying = running == "playing"

    this.stop()
    this.recorder = isPlaying ?
      new RhythmRecorder(measuring ? LATENCY_BPM : bpm, { withNotes: !!this.line.clef }) :
      null
    this.setState({ running, soundError: null })

    if (isPlaying) {
      this.setState({ feedback: null, measuring: measuring && "ready" })
    }

    this.clock.start(this.line, {
      bpm: measuring ? LATENCY_BPM : bpm,
      latency: measuring ? 0 : latency || 0,
      // the sounds of the app are only used if there's no midi device
      midiChannel: this.midiChannel,
      withNotes: !isPlaying,
      extraTime: isPlaying ? LAST_NOTE_TIME : 0,
    }).catch(error => {
      console.error(error)
      this.stop()
      this.setState({ soundError: error instanceof NoOutputError ? error.reason : "failed" })
    })
  }

  stop() {
    this.clock.stop()
    this.recorder = null
    this.staff.current?.setPosition(null)
    this.setState({ running: null, countIn: null })
  }

  // the line is over
  finish() {
    let {recorder, line} = this
    let {bpm, measuring} = this.state
    this.stop()

    if (!recorder) { return }

    if (!measuring) {
      let feedback = judgeLine(line, recorder.hits, bpm)

      // what's difficult to read only shows the first time
      if (this.tries.isNew) {
        this.results.add(line, feedback)
      }

      let isCounted = this.tries.add(feedback.isPerfect)
      if (isCounted) {
        this.count(feedback)
      }

      // every try counts for the tempo, unless there was nobody playing
      if (recorder.hits.length) {
        this.tempoProgress.add(feedback.isPerfect)
      }

      this.setState({
        suggestedBpm: this.tempoProgress.betterBpm(bpm),
        feedback,
        notCounted: isCounted ? null : this.tries.isMissed ? "wrong" : "known",
      })
      return
    }

    let latency = measureLatency(recorder.hits)

    if (latency == null) {
      this.setState({ measuring: "failed" })
    } else {
      saveLatency(this.midiChannel, latency)
      this.setState({ measuring: "done", latency })
    }
  }

  pickMidi() {
    this.setState({ soundError: null })
    trigger(this, "pickMidi")
  }

  showPosition(ticks) {
    let {running, showCursor, measuring} = this.state

    // the latency is only about what's heard
    let isHidden = running == "playing" && (!showCursor || measuring)
    this.staff.current?.setPosition(isHidden ? null : ticks)

    if (running == "listening" && ticks >= 0) {
      this.tries.hear()
    }

    let beat = Math.floor(ticks / BEAT) + this.line.beats + 1
    let countIn = ticks < 0 && beat > 0 ? beat : null

    if (countIn != this.state.countIn) {
      this.setState({ countIn })
    }
  }

  render() {
    let isLeft = this.line.hand == "left"

    return <ExerciseLayout
      className={styles.rhythm_page}
      title={this.renderTitle()}
      stats={this.state.stats}
      statsTitle={t("rhythm.stats")}
      toolbar={this.renderToolbar()}
      keyboard={<Keyboard
        lower={isLeft ? "C4" : undefined}
        upper={isLeft ? "B5" : undefined}
        computerKeysRoot={isLeft ? "C4" : undefined}
        midiOutput={this.props.midiOutput}
        heldNotes={this.state.heldNotes}
        showComputerKeys={this.state.showComputerKeys}
        onKeyDown={this.pressNote}
        onKeyUp={this.releaseNote} />}
      renderSettings={close => this.renderSettings(close)}
    >
      {this.renderSoundError()}
      <RhythmStaff
        ref={this.staff}
        line={this.line}
        showCounting={this.state.showCounting}
        showFingers={this.state.showFingers}
        showDurationBars={this.state.showDurationBars}
        countIn={this.state.countIn}
        feedback={this.state.feedback} />
      <div className={styles.message} role="status">{this.renderMessage()}</div>
      <Hotkeys keyMap={this.keyMap} />
    </ExerciseLayout>
  }

  renderTitle() {
    let {exercise, measuring} = this.state

    if (measuring) {
      return <strong>{t("rhythm.measure_latency")}</strong>
    }

    let level = this.currentLevel
    let levels = levelsFor(exercise)
    let number = levelNumber(level, exercise)

    return <>
      <strong>{t("levels.level", { number })}</strong>
      {" "}
      <span className={layoutStyles.title_details}>{rhythmLevelName(level)}</span>
      <LevelBar
        position={this.levelProgress.position}
        remaining={this.levelProgress.remaining(true)}
        previous={number > 1 ? number - 1 : undefined}
        next={number < levels.length ? number + 1 : undefined} />
    </>
  }

  // below the notes, how it went or what to do
  renderMessage() {
    let {exercise, running, measuring, feedback, notCounted, latency} = this.state

    if (running == "playing") { return }

    if (measuring) {
      return <span>{t(`rhythm.measuring.${measuring}`, { ms: latency })}</span>
    }

    let suggestion = this.renderLevelMessage() || this.renderTempoMessage()

    if (feedback) {
      return <>
        <RhythmFeedback feedback={feedback} />
        {notCounted && <span className={styles.not_counted}>{t(`rhythm.not_counted.${notCounted}`)}</span>}
        {suggestion}
      </>
    }

    if (latency == null) {
      return <>
        <span>{t("rhythm.latency_needed")}</span>
        <button type="button" onClick={this.startMeasuring}>{t("rhythm.measure")}</button>
      </>
    }

    return suggestion || <span>{exercise == "notes" ? t("rhythm.hint_notes") : t("rhythm.hint")}</span>
  }

  renderLevelMessage() {
    let {exercise, autoLevel, suggestedLevel, startedLevel} = this.state
    let level = this.currentLevel

    let started = startedLevel?.level == level && startedLevel
    let suggested = !autoLevel && suggestedLevel

    return (started || suggested) && <LevelMessage
      started={started ? { number: levelNumber(level, exercise), isHarder: started.isHarder } : null}
      suggested={suggested ? {
        number: levelNumber(suggested, exercise),
        isHarder: levelNumber(suggested, exercise) > levelNumber(level, exercise),
        name: rhythmLevelName(suggested),
      } : null}
      onStart={() => this.setLevel(suggested)}
      onDismiss={() => {
        this.startProgress(level, exercise)
        this.setState({ suggestedLevel: null })
      }} />
  }

  // another level is more important, it's only shown when there's no message about that
  renderTempoMessage() {
    let {bpm, autoLevel, suggestedLevel, suggestedBpm} = this.state
    if (!suggestedBpm || autoLevel && suggestedLevel) { return }

    return <TempoMessage
      bpm={bpm}
      suggestedBpm={suggestedBpm}
      onAccept={() => this.acceptBpm(suggestedBpm)}
      onDismiss={() => this.resetTempoProgress()} />
  }

  resetTempoProgress() {
    this.tempoProgress.reset()
    this.setState({ suggestedBpm: null })
  }

  renderToolbar() {
    let {running, measuring, feedback, bpm} = this.state

    // the buttons always have the same place, the one that's usually next stands out
    let button = (text, isNext, onClick) => <button
      type="button"
      className={classNames(styles.tool, { outline: !isNext })}
      onClick={onClick}>{text}</button>

    let {isDone} = this
    let play = measuring == "ready" ? t("rhythm.start") :
      measuring || feedback ? t("rhythm.again") : t("rhythm.play")

    return <>
      <div className={styles.buttons}>
        {button(
          running == "playing" ? t("rhythm.stop") : play,
          running == "playing" || !running && !isDone,
          () => this.toggle("playing")
        )}
        {!measuring && button(
          running == "listening" ? t("rhythm.stop") : t("rhythm.listen"),
          running == "listening",
          () => this.toggle("listening")
        )}
        {button(
          measuring ? t("rhythm.to_exercise") : feedback ? t("rhythm.next") : t("rhythm.new_line"),
          !running && isDone,
          this.next
        )}
      </div>

      <TempoSlider
        isBpm
        min={MIN_BPM}
        max={MAX_BPM}
        defaultValue={DEFAULT_BPM}
        onChange={this.setBpm}
        disabled={!!measuring}
        value={measuring ? LATENCY_BPM : bpm} />
    </>
  }

  // above the notes, the space below them can be outside of the window
  renderSoundError() {
    let {soundError} = this.state
    if (!soundError) { return }

    return <div className={styles.sound_error} role="alert">
      <span>{t(`rhythm.sound_error.${soundError}`)}</span>
      {soundError == "blocked" && this.props.midi &&
        <button type="button" onClick={this.pickMidi}>{t("midi.select_device")}</button>}
    </div>
  }

  renderSettings(close) {
    return <SettingsPanel
      close={close}
      exercise={this.state.exercise}
      setExercise={this.setExercise}
      levels={levelsFor(this.state.exercise)}
      level={this.currentLevel}
      setLevel={this.setLevel}
      autoLevel={this.state.autoLevel}
      setAutoLevel={this.setAutoLevel}
      practiceWeak={this.state.practiceWeak}
      inSession={this.props.inSession}
      setPracticeWeak={this.setPracticeWeak}
      showCounting={this.state.showCounting}
      setShowCounting={this.setShowCounting}
      showCursor={this.state.showCursor}
      setShowCursor={this.setShowCursor}
      showDurationBars={this.state.showDurationBars}
      setShowDurationBars={this.setShowDurationBars}
      showFingers={this.state.showFingers}
      setShowFingers={this.setShowFingers}
      latency={this.state.latency}
      startMeasuring={this.startMeasuring}
      showComputerKeys={this.state.showComputerKeys}
      setShowComputerKeys={this.setShowComputerKeys} />
  }
}
