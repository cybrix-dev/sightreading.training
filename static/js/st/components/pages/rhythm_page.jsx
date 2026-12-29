import * as React from "react"
import * as types from "prop-types"
import classNames from "classnames"

import ExerciseLayout from "st/components/exercise_layout"
import Keyboard from "st/components/keyboard"
import KeyboardSettings from "st/components/keyboard_settings"
import RhythmStaff from "st/components/rhythm_staff"
import Select from "st/components/select"
import Slider from "st/components/slider"

import RhythmClock from "st/rhythm_clock"
import {NoOutputError} from "st/rhythm_output"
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

class SettingsPanel extends React.PureComponent {
  static propTypes = {
    close: types.func.isRequired,
    level: types.object.isRequired,
    setLevel: types.func.isRequired,
    showCounting: types.bool.isRequired,
    setShowCounting: types.func.isRequired,
    showComputerKeys: types.bool.isRequired,
    setShowComputerKeys: types.func.isRequired,
  }

  render() {
    let {level, setLevel, showCounting, setShowCounting} = this.props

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
        <h4>{t("rhythm.counting")}</h4>
        <label className={settingsPanelStyles.checkbox_row}>
          <input
            type="checkbox"
            checked={showCounting}
            onChange={e => setShowCounting(e.target.checked)} />
          {" "}
          {t("rhythm.show_counting")}
        </label>
      </section>

      <KeyboardSettings
        showComputerKeys={this.props.showComputerKeys}
        setShowComputerKeys={this.props.setShowComputerKeys} />
    </section>
  }
}

// Reading rhythms: four measures that can be listened to with a metronome
export default class RhythmPage extends React.PureComponent {
  constructor(props) {
    super(props)

    let {level, bpm, showCounting} = loadRhythmSettings()

    this.state = {
      level,
      bpm,
      showCounting,
      line: randomLine(level),

      isPlaying: false,
      countIn: null, // the beat that's heard before the line starts
      soundError: null, // "failed", or the reason of a NoOutputError

      heldNotes: {},
      showComputerKeys: loadShowComputerKeys(),
    }

    this.staff = React.createRef()
    this.clock = new RhythmClock({
      onUpdate: ticks => this.showPosition(ticks),
      onEnd: () => this.stop(),
    })

    // see st/midi_buttons
    this.midiButtons = {
      play: () => this.togglePlaying(),
      stop: () => this.stop(),
    }

    this.setLevel = this.setLevel.bind(this)
    this.setBpm = this.setBpm.bind(this)
    this.setShowCounting = this.setShowCounting.bind(this)
    this.setShowComputerKeys = this.setShowComputerKeys.bind(this)
    this.togglePlaying = this.togglePlaying.bind(this)
    this.pickMidi = this.pickMidi.bind(this)
    this.nextLine = this.nextLine.bind(this)
    this.pressNote = this.pressNote.bind(this)
    this.releaseNote = this.releaseNote.bind(this)
  }

  componentDidMount() {
    setTitle(t("nav.rhythm"))

    // It takes a moment, this way it's done when it's needed. If it doesn't work there's
    // another try then
    this.clock.load().catch(() => {})
  }

  componentDidUpdate(prevProps, prevState) {
    if (["level", "bpm", "showCounting"].some(name => prevState[name] != this.state[name])) {
      saveRhythmSettings(this.state)
    }
  }

  componentWillUnmount() {
    this.clock.close()
  }

  onMidiMessage(message) {
    let [type, note] = parseMidiMessage(message) || []

    if (type == "noteOn" && !document.hidden) { // ignore when the browser tab isn't active
      this.pressNote(note)
    }

    if (type == "noteOff") {
      this.releaseNote(note)
    }
  }

  pressNote(note) {
    this.setState(({heldNotes}) => ({ heldNotes: {...heldNotes, [note]: true} }))
  }

  releaseNote(note) {
    this.setState(({heldNotes: {[note]: released, ...heldNotes}}) => ({ heldNotes }))
  }

  setLevel(level) {
    this.stop()
    this.setState({ level, line: randomLine(level) })
  }

  nextLine() {
    this.stop()
    this.setState(({level, line}) => ({ line: randomLine(level, line) }))
  }

  setBpm(bpm) {
    // it would be out of sync otherwise
    this.stop()
    this.setState({ bpm })
  }

  setShowCounting(showCounting) {
    this.setState({ showCounting })
  }

  setShowComputerKeys(showComputerKeys) {
    saveShowComputerKeys(showComputerKeys)
    this.setState({ showComputerKeys })
  }

  togglePlaying() {
    if (this.state.isPlaying) {
      this.stop()
      return
    }

    let {line, bpm} = this.state
    let {midiOutput} = this.props

    this.setState({ isPlaying: true, soundError: null })

    // the sounds of the app are only used if there's no midi device
    this.clock.start(line, bpm, midiOutput instanceof MidiChannel ? midiOutput : null).catch(error => {
      console.error(error)
      this.stop()
      this.setState({ soundError: error instanceof NoOutputError ? error.reason : "failed" })
    })
  }

  pickMidi() {
    this.setState({ soundError: null })
    trigger(this, "pickMidi")
  }

  stop() {
    this.clock.stop()
    this.staff.current?.setPosition(null)
    this.setState({ isPlaying: false, countIn: null })
  }

  showPosition(ticks) {
    this.staff.current?.setPosition(ticks)

    let {beats} = this.state.line
    let beat = Math.floor(ticks / BEAT) + beats + 1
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
        line={this.state.line}
        showCounting={this.state.showCounting}
        countIn={this.state.countIn} />
    </ExerciseLayout>
  }

  renderTitle() {
    let {level} = this.state

    return <>
      <strong>{t("levels.level", { number: RHYTHM_LEVELS.indexOf(level) + 1 })}</strong>
      {" "}
      <span className={layoutStyles.title_details}>{rhythmLevelName(level)}</span>
    </>
  }

  renderToolbar() {
    let {isPlaying, bpm} = this.state

    return <>
      <div className={styles.buttons}>
        <button type="button" className={styles.play_button} onClick={this.togglePlaying}>
          {isPlaying ? t("rhythm.stop") : t("rhythm.listen")}
        </button>
        <button type="button" className="outline" onClick={this.nextLine}>{t("rhythm.new_line")}</button>
      </div>

      <span className={classNames(sliderStyles.slider_input, "slider_input")} title={t("rhythm.bpm")}>
        <span className={sliderStyles.slider_label}>{t("practice.speed")}</span>
        <Slider min={MIN_BPM} max={MAX_BPM} onChange={this.setBpm} value={bpm} />
        <span className={sliderStyles.slider_value}>{bpm}</span>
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
      showComputerKeys={this.state.showComputerKeys}
      setShowComputerKeys={this.setShowComputerKeys} />
  }
}
