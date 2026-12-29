import * as React from "react"
import * as types from "prop-types"
import classNames from "classnames"

import ExerciseLayout from "st/components/exercise_layout"
import Hotkeys from "st/components/hotkeys"
import Keyboard from "st/components/keyboard"
import KeyboardSettings from "st/components/keyboard_settings"
import RhythmFeedback from "st/components/rhythm_feedback"
import RhythmStaff from "st/components/rhythm_staff"
import Select from "st/components/select"
import Slider from "st/components/slider"

import RhythmClock from "st/rhythm_clock"
import {NoOutputError} from "st/rhythm_output"
import {RhythmRecorder, judgeLine} from "st/rhythm_timing"
import {LATENCY_LINE, LATENCY_BPM, measureLatency, loadLatency, saveLatency} from "st/rhythm_latency"
import {
  RHYTHM_LEVELS, MIN_BPM, MAX_BPM, BEAT,
  randomLine, rhythmLevelName, loadRhythmSettings, saveRhythmSettings
} from "st/rhythms"
import {loadShowComputerKeys, saveShowComputerKeys} from "st/keyboard_input"
import {parseMidiMessage, MidiChannel} from "st/midi"
import {trigger} from "st/events"
import {setTitle} from "st/globals"
import {t} from "st/i18n"

import layoutStyles from "st/components/exercise_layout.module.css"
import settingsPanelStyles from "st/components/settings_panel.module.css"
import sliderStyles from "st/components/slider.module.css"
import styles from "./rhythm_page.module.css"

// the last note can be late too, in milliseconds
const LAST_NOTE_TIME = 300

class SettingsPanel extends React.PureComponent {
  static propTypes = {
    close: types.func.isRequired,
    level: types.object.isRequired,
    setLevel: types.func.isRequired,
    showCounting: types.bool.isRequired,
    setShowCounting: types.func.isRequired,
    showCursor: types.bool.isRequired,
    setShowCursor: types.func.isRequired,
    latency: types.number, // in milliseconds, if it has been measured
    startMeasuring: types.func.isRequired,
    showComputerKeys: types.bool.isRequired,
    setShowComputerKeys: types.func.isRequired,
  }

  render() {
    let {level, setLevel, latency, startMeasuring} = this.props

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
        <h4>{t("settings.level")}</h4>
        <Select
          className={settingsPanelStyles.level_select}
          value={RHYTHM_LEVELS.indexOf(level)}
          onChange={idx => setLevel(RHYTHM_LEVELS[idx])}
          options={RHYTHM_LEVELS.map((level, idx) => ({
            name: `${idx + 1}. ${rhythmLevelName(level)}`, value: idx
          }))} />
      </section>

      <section className={settingsPanelStyles.settings_group}>
        <h4>{t("rhythm.hints")}</h4>
        {checkbox(t("rhythm.show_counting"), this.props.showCounting, this.props.setShowCounting)}
        {checkbox(t("rhythm.show_cursor"), this.props.showCursor, this.props.setShowCursor)}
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

// Reading rhythms: four measures to play along with a metronome, or to listen to
export default class RhythmPage extends React.PureComponent {
  constructor(props) {
    super(props)

    let {level, bpm, showCounting, showCursor} = loadRhythmSettings()

    this.state = {
      level,
      bpm,
      showCounting,
      showCursor,
      line: randomLine(level),
      feedback: null, // how the line was played, see judgeLine

      running: null, // "playing" for the user, "listening" when it's the app
      countIn: null, // the beat that's heard before the line starts
      soundError: null, // "failed", or the reason of a NoOutputError

      latency: loadLatency(this.midiChannel), // of the output, null if it's unknown
      measuring: null, // there's another line to measure it: "ready", "failed" or "done"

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
        // it scrolls the page otherwise
        event.preventDefault()
        this.goOn()
      },
    }

    // see st/midi_buttons
    this.midiButtons = {
      play: () => this.toggle("listening"),
      stop: () => this.stop(),
      record: () => this.goOn(),
    }

    this.setLevel = this.setLevel.bind(this)
    this.setBpm = this.setBpm.bind(this)
    this.setShowCounting = this.setShowCounting.bind(this)
    this.setShowCursor = this.setShowCursor.bind(this)
    this.setShowComputerKeys = this.setShowComputerKeys.bind(this)
    this.startMeasuring = this.startMeasuring.bind(this)
    this.next = this.next.bind(this)
    this.pickMidi = this.pickMidi.bind(this)
    this.pressNote = this.pressNote.bind(this)
    this.releaseNote = this.releaseNote.bind(this)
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
    document.addEventListener("click", this.releaseFocus)

    // It takes a moment, this way it's done when it's needed. If it doesn't work there's
    // another try then
    this.clock.load().catch(() => {})
  }

  componentDidUpdate(prevProps, prevState) {
    if (["level", "bpm", "showCounting", "showCursor"].some(name => prevState[name] != this.state[name])) {
      saveRhythmSettings(this.state)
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

  // The space key is for playing, but a button that was clicked before would get it. Doesn't
  // change anything for those who use the keyboard to get there
  releaseFocus(event) {
    let isMouse = event.detail > 0
    if (isMouse && document.activeElement?.matches("button, input[type=checkbox]")) {
      document.activeElement.blur()
    }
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

  setLevel(level) {
    this.stop()
    this.setState({ level, line: randomLine(level), feedback: null, measuring: null })

    // the list has the focus otherwise, see releaseFocus
    document.activeElement?.blur()
  }

  // another line, or back to the one from before when the latency was measured
  next() {
    this.stop()
    this.setState(({level, line, measuring}) => ({
      line: measuring ? line : randomLine(level, line),
      feedback: null,
      measuring: null,
    }))
  }

  setBpm(bpm) {
    // it would be out of sync otherwise
    this.stop()
    this.setState({ bpm, feedback: null })
  }

  setShowCounting(showCounting) {
    this.setState({ showCounting })
  }

  setShowCursor(showCursor) {
    this.setState({ showCursor })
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

  // Does what's next, that's enough to practice line after line without the mouse: play the
  // line, again if there was a mistake, and get another one
  goOn() {
    let {running, measuring, feedback} = this.state

    if (!running && (measuring == "done" || feedback?.isPerfect)) {
      this.next()
    } else {
      this.toggle("playing")
    }
  }

  start(running) {
    let {bpm, latency, measuring} = this.state
    let isPlaying = running == "playing"

    this.stop()
    this.recorder = isPlaying ? new RhythmRecorder(measuring ? LATENCY_BPM : bpm) : null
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
      this.setState({ feedback: judgeLine(line, recorder.hits, bpm) })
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

    let beat = Math.floor(ticks / BEAT) + this.line.beats + 1
    let countIn = ticks < 0 && beat > 0 ? beat : null

    if (countIn != this.state.countIn) {
      this.setState({ countIn })
    }
  }

  render() {
    return <ExerciseLayout
      className={styles.rhythm_page}
      title={this.renderTitle()}
      toolbar={this.renderToolbar()}
      keepToolbar={true}
      keyboard={<Keyboard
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
        countIn={this.state.countIn}
        feedback={this.state.feedback} />
      <div className={styles.message} role="status">{this.renderMessage()}</div>
      <Hotkeys keyMap={this.keyMap} />
    </ExerciseLayout>
  }

  renderTitle() {
    let {level, measuring} = this.state

    if (measuring) {
      return <strong>{t("rhythm.measure_latency")}</strong>
    }

    return <>
      <strong>{t("levels.level", { number: RHYTHM_LEVELS.indexOf(level) + 1 })}</strong>
      {" "}
      <span className={layoutStyles.title_details}>{rhythmLevelName(level)}</span>
    </>
  }

  // below the notes, how it went or what to do
  renderMessage() {
    let {running, measuring, feedback, latency} = this.state

    if (running == "playing") { return }

    if (measuring) {
      return <span>{t(`rhythm.measuring.${measuring}`, { ms: latency })}</span>
    }

    if (feedback) {
      return <RhythmFeedback feedback={feedback} />
    }

    if (latency == null) {
      return <>
        <span>{t("rhythm.latency_needed")}</span>
        <button type="button" onClick={this.startMeasuring}>{t("rhythm.measure")}</button>
      </>
    }

    return <span>{t("rhythm.hint")}</span>
  }

  renderToolbar() {
    let {running, measuring, feedback, bpm} = this.state

    // the buttons always have the same place, the one that's usually next stands out
    let button = (text, isNext, onClick) => <button
      type="button"
      className={classNames(styles.tool, { outline: !isNext })}
      onClick={onClick}>{text}</button>

    let isDone = measuring == "done" || !!feedback?.isPerfect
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
      level={this.state.level}
      setLevel={this.setLevel}
      showCounting={this.state.showCounting}
      setShowCounting={this.setShowCounting}
      showCursor={this.state.showCursor}
      setShowCursor={this.setShowCursor}
      latency={this.state.latency}
      startMeasuring={this.startMeasuring}
      showComputerKeys={this.state.showComputerKeys}
      setShowComputerKeys={this.setShowComputerKeys} />
  }
}
