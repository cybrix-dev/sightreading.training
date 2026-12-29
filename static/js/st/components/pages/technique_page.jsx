import * as React from "react"
import * as types from "prop-types"
import classNames from "classnames"

import ExerciseLayout from "st/components/exercise_layout"
import Hotkeys from "st/components/hotkeys"
import Keyboard from "st/components/keyboard"
import KeyboardSettings from "st/components/keyboard_settings"
import PostureChecklist from "st/components/posture_checklist"
import RhythmStaff from "st/components/rhythm_staff"
import Select from "st/components/select"
import Slider from "st/components/slider"
import TechniqueStaff from "st/components/technique_staff"

import RhythmClock from "st/rhythm_clock"
import {NoOutputError} from "st/rhythm_output"
import {RhythmRecorder} from "st/rhythm_timing"
import {LATENCY_LINE, LATENCY_BPM, measureLatency, loadLatency, saveLatency} from "st/rhythm_latency"
import {BEAT, MIN_BPM, MAX_BPM} from "st/rhythms"
import {
  TECHNIQUE_EXERCISES,
  techniqueExerciseName,
  techniqueFocusText,
  techniqueStageName,
  keyboardRangeForExercise,
  loadTechniqueSettings,
  saveTechniqueSettings,
} from "st/technique"
import {loadShowComputerKeys, saveShowComputerKeys} from "st/keyboard_input"
import {parseMidiMessage, MidiChannel} from "st/midi"
import {trigger} from "st/events"
import {setTitle} from "st/globals"
import {t} from "st/i18n"

import layoutStyles from "st/components/exercise_layout.module.css"
import settingsPanelStyles from "st/components/settings_panel.module.css"
import sliderStyles from "st/components/slider.module.css"
import styles from "./technique_page.module.css"

const LAST_NOTE_TIME = 300

class SettingsPanel extends React.PureComponent {
  static propTypes = {
    close: types.func.isRequired,
    exercise: types.object.isRequired,
    setExercise: types.func.isRequired,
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

      <KeyboardSettings
        showComputerKeys={this.props.showComputerKeys}
        setShowComputerKeys={this.props.setShowComputerKeys} />
    </section>
  }
}

// Piano technique practice page: 14 curated single-hand and two-hand exercises with
// posture checklist, slow metronome play-along, and preview playback
export default class TechniquePage extends React.PureComponent {
  constructor(props) {
    super(props)

    let {exercise, bpm, showCursor, showFingers} = loadTechniqueSettings()

    this.state = {
      exercise,
      bpm,
      showCursor,
      showFingers,

      running: null, // "playing" or "listening"
      countIn: null,
      finishedRun: false,
      soundError: null,

      latency: loadLatency(this.midiChannel),
      measuring: null, // null, "ready", "failed", or "done"

      heldNotes: {},
      showComputerKeys: loadShowComputerKeys(),
    }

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
    }

    this.midiButtons = {
      play: () => this.toggle("listening"),
      stop: () => this.stop(),
      record: () => this.goOn(),
      next: () => this.next(),
    }

    this.setExercise = this.setExercise.bind(this)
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

  componentDidMount() {
    setTitle(t("nav.technique"))
    document.addEventListener("click", this.releaseFocus)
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
    document.removeEventListener("click", this.releaseFocus)
    this.clock.close()
  }

  releaseFocus(event) {
    let isMouse = event.detail > 0
    if (isMouse && document.activeElement?.matches("button, input[type=checkbox]")) {
      document.activeElement.blur()
    }
  }

  onMidiMessage(message) {
    let [type, note] = parseMidiMessage(message) || []

    if (type == "noteOn" && !document.hidden) {
      this.pressNote(note, message.timeStamp)
    }

    if (type == "noteOff") {
      this.releaseNote(note, message.timeStamp)
    }
  }

  pressNote(note, time) {
    if (this.recorder && this.clock.isRunning) {
      this.recorder.press(note, this.clock.ticksAt(time))
    }

    this.setState(({heldNotes}) => ({ heldNotes: { ...heldNotes, [note]: true } }))
  }

  releaseNote(note, time) {
    if (this.recorder && this.clock.isRunning) {
      this.recorder.release(note, this.clock.ticksAt(time))
    }

    this.setState(({heldNotes: { [note]: released, ...heldNotes }}) => ({ heldNotes }))
  }

  setExercise(exercise) {
    this.stop()
    this.setState({ exercise, measuring: null, finishedRun: false })
    document.activeElement?.blur()
  }

  setBpm(bpm) {
    this.stop()
    this.setState({ bpm, finishedRun: false })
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
    this.setState({ measuring: "ready", finishedRun: false })
  }

  next() {
    if (this.state.measuring) {
      this.stop()
      this.setState({ measuring: null })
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
    if (!this.state.running && this.state.measuring == "done") {
      this.next()
    } else {
      this.toggle("playing")
    }
  }

  start(running) {
    let {bpm, latency, measuring} = this.state
    let isPlaying = running == "playing"

    this.stop()
    this.recorder = isPlaying && measuring ? new RhythmRecorder(LATENCY_BPM) : null
    this.setState({ running, soundError: null })

    if (isPlaying) {
      this.setState({ finishedRun: false, measuring: measuring && "ready" })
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
    let {running, measuring} = this.state
    this.stop()

    if (measuring) {
      let latency = recorder ? measureLatency(recorder.hits) : null
      if (latency == null) {
        this.setState({ measuring: "failed" })
      } else {
        saveLatency(this.midiChannel, latency)
        this.setState({ measuring: "done", latency })
      }
      return
    }

    if (running == "playing") {
      this.setState({ finishedRun: true })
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
    let {exercise, measuring, showFingers, countIn} = this.state
    let range = keyboardRangeForExercise(exercise)

    return <ExerciseLayout
      className={styles.technique_page}
      title={this.renderTitle()}
      toolbar={this.renderToolbar()}
      keepToolbar={true}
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
          countIn={countIn} />}

      <div className={styles.message} role="status">{this.renderMessage()}</div>
      <Hotkeys keyMap={this.keyMap} />
    </ExerciseLayout>
  }

  renderTitle() {
    let {exercise, measuring} = this.state

    if (measuring) {
      return <strong>{t("rhythm.measure_latency")}</strong>
    }

    let number = this.exerciseIndex + 1

    return <>
      <strong>{t("technique.exercise_number", { number })}</strong>
      {" "}
      <span className={layoutStyles.title_details}>{techniqueExerciseName(exercise)}</span>
    </>
  }

  renderMessage() {
    let {running, measuring, finishedRun, latency} = this.state

    if (running == "playing") { return }

    if (measuring) {
      return <span>{t(`rhythm.measuring.${measuring}`, { ms: latency })}</span>
    }

    if (finishedRun) {
      return <span className={styles.finished}>{t("technique.finished_run")}</span>
    }

    if (latency == null) {
      return <>
        <span>{t("rhythm.latency_needed")}</span>
        <button type="button" onClick={this.startMeasuring}>{t("rhythm.measure")}</button>
      </>
    }

    return <span>{t("technique.hint")}</span>
  }

  renderToolbar() {
    let {running, measuring, finishedRun, bpm} = this.state

    let button = (text, isNext, onClick, disabled=false) => <button
      type="button"
      className={classNames(styles.tool, { outline: !isNext })}
      disabled={disabled}
      onClick={onClick}>{text}</button>

    let isDone = measuring == "done"
    let play = measuring == "ready" ? t("rhythm.start") :
      measuring || finishedRun ? t("rhythm.again") : t("rhythm.play")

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
          !measuring && !this.hasNextExercise
        )}
      </div>

      <span className={classNames(sliderStyles.slider_input, styles.tempo)} title={t("rhythm.bpm")}>
        <span className={sliderStyles.slider_label}>{t("practice.speed")}</span>
        <Slider
          min={MIN_BPM}
          max={MAX_BPM}
          onChange={this.setBpm}
          disabled={!!measuring}
          value={measuring ? LATENCY_BPM : bpm} />
        <span className={sliderStyles.slider_value}>{measuring ? LATENCY_BPM : bpm}</span>
      </span>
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
