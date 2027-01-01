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
import PostureChecklist from "st/components/posture_checklist"
import RhythmStaff from "st/components/rhythm_staff"
import Select from "st/components/select"
import TempoMessage from "st/components/tempo_message"
import TempoSlider from "st/components/tempo_slider"
import TechniqueFeedback from "st/components/technique_feedback"
import TechniqueStaff from "st/components/technique_staff"

import RhythmClock from "st/rhythm_clock"
import {NoOutputError} from "st/rhythm_output"
import {RhythmRecorder} from "st/rhythm_timing"
import {LATENCY_LINE, LATENCY_BPM, measureLatency, loadLatency, saveLatency} from "st/rhythm_latency"
import {BEAT, MIN_BPM, MAX_BPM} from "st/rhythms"
import LevelProgress from "st/level_progress"
import TempoProgress from "st/tempo_progress"
import {loadAutoLevel, saveAutoLevel} from "st/levels"
import {
  DEFAULT_TECHNIQUE_BPM,
  TECHNIQUE_EXERCISES,
  TECHNIQUE_LEVEL_UP_COUNT,
  techniqueExerciseName,
  techniqueFocusText,
  techniqueStageName,
  keyboardRangeForExercise,
  loadTechniqueSettings,
  saveTechniqueSettings,
} from "st/technique"
import {TechniqueRecorder, judgeTechnique} from "st/technique_timing"
import TechniqueResults from "st/technique_results"
import {loadShowComputerKeys, saveShowComputerKeys} from "st/keyboard_input"
import {parseMidiMessage, MidiChannel} from "st/midi"
import {trigger} from "st/events"
import {setTitle} from "st/globals"
import {t} from "st/i18n"

import layoutStyles from "st/components/exercise_layout.module.css"
import settingsPanelStyles from "st/components/settings_panel.module.css"
import styles from "./technique_page.module.css"

const LAST_NOTE_TIME = 300
const LEVEL_CHANGE_MESSAGE_TIME = 8000

let exerciseNumber = exercise => TECHNIQUE_EXERCISES.indexOf(exercise) + 1

class SettingsPanel extends React.PureComponent {
  static propTypes = {
    close: types.func.isRequired,
    exercise: types.object.isRequired,
    setExercise: types.func.isRequired,
    autoLevel: types.bool.isRequired,
    setAutoLevel: types.func.isRequired,
    showCursor: types.bool.isRequired,
    setShowCursor: types.func.isRequired,
    showFingers: types.bool.isRequired,
    setShowFingers: types.func.isRequired,
    latency: types.number,
    startMeasuring: types.func.isRequired,
    showComputerKeys: types.bool.isRequired,
    setShowComputerKeys: types.func.isRequired,
  }

  render() {
    let {exercise, setExercise, latency, startMeasuring} = this.props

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
        <h4>{t("technique.exercise")}</h4>
        <Select
          className={settingsPanelStyles.level_select}
          value={TECHNIQUE_EXERCISES.indexOf(exercise)}
          onChange={idx => setExercise(TECHNIQUE_EXERCISES[idx])}
          options={TECHNIQUE_EXERCISES.map((item, idx) => ({
            name: `${idx + 1}. ${techniqueExerciseName(item)}`,
            value: idx,
          }))} />
        <div className={settingsPanelStyles.level_keys}>
          {techniqueStageName(exercise.stage)}
        </div>
        {checkbox(t("settings.auto_level"), this.props.autoLevel, this.props.setAutoLevel)}
      </section>

      <section className={settingsPanelStyles.settings_group}>
        <h4>{t("rhythm.hints")}</h4>
        {checkbox(t("rhythm.show_cursor"), this.props.showCursor, this.props.setShowCursor)}
        {checkbox(t("settings.show_fingers"), this.props.showFingers, this.props.setShowFingers)}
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

// Piano technique practice page: 14 curated single-hand and two-hand exercises with
// posture checklist, slow metronome play-along, per-finger timing & velocity evaluation,
// and level progression
export default class TechniquePage extends React.PureComponent {
  constructor(props) {
    super(props)

    let {exercise, bpm, showCursor, showFingers} = loadTechniqueSettings()

    this.state = {
      exercise,
      bpm,
      showCursor,
      showFingers,

      feedback: null, // see judgeTechnique in st/technique_timing
      autoLevel: loadAutoLevel("technique"),
      suggestedExercise: null,
      startedExercise: null, // { exercise, isHarder }
      suggestedBpm: null, // a tempo that fits better, see st/tempo_progress
      stats: { streak: 0, hits: 0, misses: 0 },

      running: null, // "playing" or "listening"
      countIn: null,
      soundError: null,

      latency: loadLatency(this.midiChannel),
      measuring: null, // null, "ready", "failed", or "done"

      heldNotes: {},
      showComputerKeys: loadShowComputerKeys(),
    }

    this.results = new TechniqueResults()
    this.levelProgress = new LevelProgress()
    this.tempoProgress = new TempoProgress()
    this.startProgress(exercise)

    this.staff = React.createRef()
    this.clock = new RhythmClock({
      onUpdate: ticks => this.showPosition(ticks),
      onEnd: () => this.finish(),
    })

    this.keyMap = {
      " ": event => {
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

    this.midiButtons = {
      play: () => this.toggle("listening"),
      stop: () => this.stop(),
      record: () => this.goOn(),
      next: () => this.next(),
    }

    this.setExercise = this.setExercise.bind(this)
    this.setAutoLevel = this.setAutoLevel.bind(this)
    this.setBpm = this.setBpm.bind(this)
    this.setShowCursor = this.setShowCursor.bind(this)
    this.setShowFingers = this.setShowFingers.bind(this)
    this.setShowComputerKeys = this.setShowComputerKeys.bind(this)
    this.startMeasuring = this.startMeasuring.bind(this)
    this.next = this.next.bind(this)
    this.pickMidi = this.pickMidi.bind(this)
    this.pressNote = this.pressNote.bind(this)
    this.releaseNote = this.releaseNote.bind(this)
  }

  get midiChannel() {
    let {midiOutput} = this.props
    return midiOutput instanceof MidiChannel ? midiOutput : null
  }

  get line() {
    return this.state.measuring ? LATENCY_LINE : this.state.exercise
  }

  get exerciseIndex() {
    return TECHNIQUE_EXERCISES.indexOf(this.state.exercise)
  }

  get hasNextExercise() {
    return this.exerciseIndex < TECHNIQUE_EXERCISES.length - 1
  }

  // Space advances to the next exercise once latency is calibrated or auto-level is ready
  get isDone() {
    let {measuring, autoLevel, suggestedExercise} = this.state
    return measuring == "done" || (autoLevel && !!suggestedExercise)
  }

  componentDidMount() {
    setTitle(t("nav.technique"))
    this.clock.load().catch(() => {})
  }

  componentDidUpdate(prevProps, prevState) {
    if (["exercise", "bpm", "showCursor", "showFingers"]
      .some(name => prevState[name] != this.state[name])
    ) {
      saveTechniqueSettings(this.state)
    }

    if (prevProps.midiOutput != this.props.midiOutput) {
      this.stop()
      this.setState({ latency: loadLatency(this.midiChannel) })
    }
  }

  componentWillUnmount() {
    clearTimeout(this.startedExerciseTimeout)
    this.clock.close()
  }

  onMidiMessage(message) {
    let [type, note, , velocity] = parseMidiMessage(message) || []

    if (type == "noteOn" && !document.hidden) {
      this.pressNote(note, message.timeStamp, velocity)
    }

    if (type == "noteOff") {
      this.releaseNote(note, message.timeStamp)
    }
  }

  pressNote(note, time, velocity = null) {
    if (this.recorder && this.clock.isRunning) {
      this.recorder.press(note, this.clock.ticksAt(time), velocity)
    }

    this.setState(({heldNotes}) => ({ heldNotes: { ...heldNotes, [note]: true } }))
  }

  releaseNote(note, time) {
    if (this.recorder && this.clock.isRunning) {
      this.recorder.release(note, this.clock.ticksAt(time))
    }

    this.setState(({heldNotes: { [note]: released, ...heldNotes }}) => ({ heldNotes }))
  }

  startProgress(exercise = this.state.exercise) {
    let number = exerciseNumber(exercise)
    this.levelProgress.reset({
      hasPrevious: number > 1,
      hasNext: number < TECHNIQUE_EXERCISES.length,
      streakCount: TECHNIQUE_LEVEL_UP_COUNT,
    })
  }

  betterExercise() {
    let idx = this.exerciseIndex
    if (this.levelProgress.isReady()) {
      return TECHNIQUE_EXERCISES[idx + 1]
    }
    if (this.levelProgress.isStruggling()) {
      return TECHNIQUE_EXERCISES[idx - 1]
    }
  }

  count(feedback) {
    if (feedback.playedCount == 0) { return }

    this.levelProgress.add(feedback.isClean)
    let suggestedExercise = this.betterExercise() || this.state.suggestedExercise

    this.setState(({stats}) => ({
      suggestedExercise,
      stats: feedback.isClean ?
        { streak: stats.streak + 1, hits: stats.hits + 1, misses: stats.misses } :
        { streak: 0, hits: stats.hits, misses: stats.misses + 1 },
    }))
  }

  setExercise(exercise) {
    this.stop()
    this.startProgress(exercise)
    this.resetTempoProgress()
    this.setState({
      exercise,
      measuring: null,
      feedback: null,
      suggestedExercise: null,
    })
    document.activeElement?.blur()
  }

  setAutoLevel(autoLevel) {
    saveAutoLevel("technique", autoLevel)
    this.setState({ autoLevel })
  }

  setBpm(bpm) {
    this.stop()
    this.resetTempoProgress()
    this.setState({ bpm, feedback: null })
  }

  setShowCursor(showCursor) {
    this.setState({ showCursor })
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

  next() {
    let {measuring, autoLevel, suggestedExercise, exercise} = this.state

    if (measuring) {
      this.stop()
      this.setState({ measuring: null })
      return
    }

    if (autoLevel && suggestedExercise) {
      let target = suggestedExercise
      this.setExercise(target)
      this.setState({
        startedExercise: {
          exercise: target,
          isHarder: exerciseNumber(target) > exerciseNumber(exercise),
        },
      })

      clearTimeout(this.startedExerciseTimeout)
      this.startedExerciseTimeout = setTimeout(() => {
        this.setState({ startedExercise: null })
      }, LEVEL_CHANGE_MESSAGE_TIME)
      return
    }

    if (this.hasNextExercise) {
      this.setExercise(TECHNIQUE_EXERCISES[this.exerciseIndex + 1])
    }
  }

  toggle(running) {
    if (this.state.running == running) {
      this.stop()
    } else {
      this.start(running)
    }
  }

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
      (measuring ? new RhythmRecorder(LATENCY_BPM) : new TechniqueRecorder()) :
      null
    this.setState({ running, soundError: null })

    if (isPlaying) {
      this.setState({ feedback: null, measuring: measuring && "ready" })
    }

    this.clock.start(this.line, {
      bpm: measuring ? LATENCY_BPM : bpm,
      latency: measuring ? 0 : latency || 0,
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

  finish() {
    let {recorder} = this
    let {exercise, bpm, running, measuring} = this.state
    this.stop()

    if (!recorder) { return }

    if (measuring) {
      let latency = measureLatency(recorder.hits)
      if (latency == null) {
        this.setState({ measuring: "failed" })
      } else {
        saveLatency(this.midiChannel, latency)
        this.setState({ measuring: "done", latency })
      }
      return
    }

    if (running == "playing") {
      let feedback = judgeTechnique(exercise, recorder.hits, bpm)
      this.results.add(exercise, feedback, bpm)
      this.count(feedback)

      if (feedback.playedCount > 0) {
        this.tempoProgress.add(feedback.isClean)
      }

      this.setState({ feedback, suggestedBpm: this.tempoProgress.betterBpm(bpm) })
    }
  }

  pickMidi() {
    this.setState({ soundError: null })
    trigger(this, "pickMidi")
  }

  showPosition(ticks) {
    let {running, showCursor, measuring} = this.state
    let isHidden = running == "playing" && (!showCursor || measuring)
    this.staff.current?.setPosition(isHidden ? null : ticks)

    let beat = Math.floor(ticks / BEAT) + this.line.beats + 1
    let countIn = ticks < 0 && beat > 0 ? beat : null

    if (countIn != this.state.countIn) {
      this.setState({ countIn })
    }
  }

  render() {
    let {exercise, measuring, showFingers, countIn, feedback} = this.state
    let range = keyboardRangeForExercise(exercise)

    return <ExerciseLayout
      className={styles.technique_page}
      title={this.renderTitle()}
      stats={this.state.stats}
      statsTitle={t("technique.stats")}
      toolbar={this.renderToolbar()}
      keyboard={<Keyboard
        lower={range.lower}
        upper={range.upper}
        computerKeysRoot={range.computerKeysRoot}
        midiOutput={this.props.midiOutput}
        heldNotes={this.state.heldNotes}
        showComputerKeys={this.state.showComputerKeys}
        onKeyDown={this.pressNote}
        onKeyUp={this.releaseNote} />}
      renderSettings={close => this.renderSettings(close)}
    >
      {this.renderSoundError()}
      {!measuring && <PostureChecklist className={styles.checklist} />}
      {!measuring && <div className={styles.focus_cue}>
        <strong>{t("technique.focus_label")}</strong>
        {" "}
        <span>{techniqueFocusText(exercise)}</span>
      </div>}

      {measuring ?
        <RhythmStaff
          ref={this.staff}
          line={LATENCY_LINE}
          showCounting={false}
          showFingers={false}
          countIn={countIn} /> :
        <TechniqueStaff
          ref={this.staff}
          line={exercise}
          showFingers={showFingers}
          countIn={countIn}
          feedback={feedback} />}

      <div className={styles.message} role="status">{this.renderMessage()}</div>
      <Hotkeys keyMap={this.keyMap} />
    </ExerciseLayout>
  }

  renderTitle() {
    let {exercise, measuring} = this.state

    if (measuring) {
      return <strong>{t("rhythm.measure_latency")}</strong>
    }

    let number = exerciseNumber(exercise)

    return <>
      <strong>{t("technique.exercise_number", { number })}</strong>
      {" "}
      <span className={layoutStyles.title_details}>{techniqueExerciseName(exercise)}</span>
      <LevelBar
        position={this.levelProgress.position}
        remaining={this.levelProgress.remaining(true)}
        previous={number > 1 ? number - 1 : undefined}
        next={number < TECHNIQUE_EXERCISES.length ? number + 1 : undefined} />
    </>
  }

  renderMessage() {
    let {exercise, running, measuring, feedback, latency} = this.state

    if (running == "playing") { return }

    if (measuring) {
      return <span>{t(`rhythm.measuring.${measuring}`, { ms: latency })}</span>
    }

    let suggestion = this.renderLevelMessage() || this.renderTempoMessage()

    if (feedback) {
      return <>
        <TechniqueFeedback exercise={exercise} feedback={feedback} />
        {suggestion}
      </>
    }

    if (latency == null) {
      return <>
        <span>{t("rhythm.latency_needed")}</span>
        <button type="button" onClick={this.startMeasuring}>{t("rhythm.measure")}</button>
      </>
    }

    return suggestion || <span>{t("technique.hint")}</span>
  }

  renderLevelMessage() {
    let {exercise, autoLevel, suggestedExercise, startedExercise} = this.state

    let started = startedExercise?.exercise == exercise && startedExercise
    let suggested = !autoLevel && suggestedExercise

    return (started || suggested) && <LevelMessage
      started={started ? { number: exerciseNumber(exercise), isHarder: started.isHarder } : null}
      suggested={suggested ? {
        number: exerciseNumber(suggested),
        isHarder: exerciseNumber(suggested) > exerciseNumber(exercise),
        name: techniqueExerciseName(suggested),
      } : null}
      onStart={() => this.setExercise(suggested)}
      onDismiss={() => {
        this.startProgress(exercise)
        this.setState({ suggestedExercise: null })
      }} />
  }

  // another level is more important, it's only shown when there's no message about that
  renderTempoMessage() {
    let {bpm, autoLevel, suggestedExercise, suggestedBpm} = this.state
    if (!suggestedBpm || autoLevel && suggestedExercise) { return }

    return <TempoMessage
      bpm={bpm}
      suggestedBpm={suggestedBpm}
      onAccept={() => this.setBpm(suggestedBpm)}
      onDismiss={() => this.resetTempoProgress()} />
  }

  resetTempoProgress() {
    this.tempoProgress.reset()
    this.setState({ suggestedBpm: null })
  }

  renderToolbar() {
    let {running, measuring, feedback, bpm} = this.state

    let button = (text, isNext, onClick, disabled = false) => <button
      type="button"
      className={classNames(styles.tool, { outline: !isNext })}
      disabled={disabled}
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
          measuring ? t("rhythm.to_exercise") : t("technique.next_exercise"),
          !running && isDone,
          this.next,
          !measuring && !this.hasNextExercise && !(this.state.autoLevel && this.state.suggestedExercise)
        )}
      </div>

      <TempoSlider
        isBpm
        min={MIN_BPM}
        max={MAX_BPM}
        defaultValue={DEFAULT_TECHNIQUE_BPM}
        onChange={this.setBpm}
        disabled={!!measuring}
        value={measuring ? LATENCY_BPM : bpm} />
    </>
  }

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
      autoLevel={this.state.autoLevel}
      setAutoLevel={this.setAutoLevel}
      showCursor={this.state.showCursor}
      setShowCursor={this.setShowCursor}
      showFingers={this.state.showFingers}
      setShowFingers={this.setShowFingers}
      latency={this.state.latency}
      startMeasuring={this.startMeasuring}
      showComputerKeys={this.state.showComputerKeys}
      setShowComputerKeys={this.setShowComputerKeys} />
  }
}
