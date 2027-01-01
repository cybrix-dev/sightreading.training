import * as React from "react"
import * as types from "prop-types"
import classNames from "classnames"
import {Link} from "react-router-dom"

import ExerciseLayout from "st/components/exercise_layout"
import Hotkeys from "st/components/hotkeys"
import Keyboard from "st/components/keyboard"
import KeyboardSettings from "st/components/keyboard_settings"
import LayoutSettings from "st/components/layout_settings"
import Select from "st/components/select"
import Slider from "st/components/slider"
import {GStaff, FStaff, GrandStaff} from "st/components/staves"

import {KeySignature} from "st/music"
import {MidiInput} from "st/midi"
import {resolveLatencyChannel} from "st/play_along_timing"
import {loadLatency} from "st/rhythm_latency"
import {loadShowComputerKeys, saveShowComputerKeys} from "st/keyboard_input"
import {setTitle} from "st/globals"
import {t} from "st/i18n"

import {
  BEATS_PER_MEASURE,
  NOTE_RUN_TRACKS,
  NOTE_RUN_STAGES,
  stageLabel,
  keyboardRangeForTrack,
} from "st/note_run_levels"
import {
  FAILURE_MODES,
  DEFAULT_NOTE_RUN_PIXELS_PER_BEAT,
  MIN_NOTE_RUN_PIXELS_PER_BEAT,
  MAX_NOTE_RUN_PIXELS_PER_BEAT,
  DEFAULT_NOTE_RUN_METRONOME_VOLUME,
  loadNoteRunSettings,
  saveNoteRunSettings,
  loadNoteRunRecord,
  hasAnyNoteRunRecords,
  updateNoteRunRecord,
  resetNoteRunRecords,
} from "st/note_run_storage"
import {PEAK_STAGE_HOLD_MEASURES} from "st/note_run_engine"
import NoteRunStream, {lookaheadFor} from "st/note_run_stream"

import layoutStyles from "st/components/exercise_layout.module.css"
import settingsPanelStyles from "st/components/settings_panel.module.css"
import staffStyles from "st/components/staff.module.css"
import styles from "./note_run_page.module.css"

// how far the playhead is from the edge of the white area, in pixels
const PLAYHEAD_LEFT = 260

const TIME_BAR = <div className={staffStyles.time_bar}></div>
const C_MAJOR = KeySignature.forCount(0)
const STREAM_METADATA = { beatsPerMeasure: BEATS_PER_MEASURE, keySignature: 0 }

function formatBestRecord(stage, score) {
  if (stage > 0) {
    return t("note_run.best_summary", { stage, score })
  }
  if (score > 0) {
    return t("note_run.best_score_only", { score })
  }
  return t("note_run.best_empty")
}

class NoteRunSettingsPanel extends React.PureComponent {
  static propTypes = {
    close: types.func.isRequired,
    track: types.string.isRequired,
    setTrack: types.func.isRequired,
    mode: types.string.isRequired,
    setMode: types.func.isRequired,
    startStage: types.number.isRequired,
    setStartStage: types.func.isRequired,
    notationMode: types.oneOf(["notes", "bars"]).isRequired,
    setNotationMode: types.func.isRequired,
    pixelsPerBeat: types.number.isRequired,
    setPixelsPerBeat: types.func.isRequired,
    metronomeEnabled: types.bool.isRequired,
    setMetronomeEnabled: types.func.isRequired,
    metronomeVolume: types.number.isRequired,
    setMetronomeVolume: types.func.isRequired,
    countInEnabled: types.bool.isRequired,
    setCountInEnabled: types.func.isRequired,
    latency: types.number,
    record: types.object.isRequired,
    hasAnyRecords: types.bool.isRequired,
    confirmReset: types.oneOf(["current", "all"]),
    onRequestResetCurrent: types.func.isRequired,
    onRequestResetAll: types.func.isRequired,
    showComputerKeys: types.bool.isRequired,
    setShowComputerKeys: types.func.isRequired,
  }

  render() {
    let {
      close,
      track,
      setTrack,
      mode,
      setMode,
      startStage,
      setStartStage,
      notationMode,
      setNotationMode,
      pixelsPerBeat,
      setPixelsPerBeat,
      metronomeEnabled,
      setMetronomeEnabled,
      metronomeVolume,
      setMetronomeVolume,
      countInEnabled,
      setCountInEnabled,
      latency,
      record,
      hasAnyRecords,
      confirmReset,
      onRequestResetCurrent,
      onRequestResetAll,
      showComputerKeys,
      setShowComputerKeys,
    } = this.props

    let checkbox = (label, checked, onChange) => (
      <label className={settingsPanelStyles.checkbox_row}>
        <input type="checkbox" checked={checked} onChange={e => onChange(e.target.checked)} />
        {" "}
        {label}
      </label>
    )

    return (
      <section className={settingsPanelStyles.settings_panel}>
        <div className={settingsPanelStyles.settings_header}>
          <h3>{t("common.settings")}</h3>
          <button type="button" onClick={close}>{t("common.close")}</button>
        </div>

        <section className={settingsPanelStyles.settings_group}>
          <h4>{t("note_run.track_section")}</h4>
          <div className={settingsPanelStyles.button_list}>
            {NOTE_RUN_TRACKS.map(name => (
              <button
                key={name}
                type="button"
                className={classNames(settingsPanelStyles.toggle_option, {
                  [settingsPanelStyles.active]: track === name,
                })}
                onClick={() => setTrack(name)}
              >
                {t(`note_run.track.${name}`)}
              </button>
            ))}
          </div>
        </section>

        <section className={settingsPanelStyles.settings_group}>
          <h4>{t("note_run.mode_section")}</h4>
          <div className={settingsPanelStyles.button_list}>
            {FAILURE_MODES.map(name => (
              <button
                key={name}
                type="button"
                className={classNames(settingsPanelStyles.toggle_option, {
                  [settingsPanelStyles.active]: mode === name,
                })}
                onClick={() => setMode(name)}
              >
                {t(`note_run.mode.${name}`)}
              </button>
            ))}
          </div>
          <div className={styles.settings_hint}>{t(`note_run.mode_hint.${mode}`)}</div>
        </section>

        <section className={settingsPanelStyles.settings_group}>
          <h4>{t("note_run.start_stage")}</h4>
          <Select
            className={settingsPanelStyles.level_select}
            value={startStage}
            onChange={val => setStartStage(Number(val))}
            options={NOTE_RUN_STAGES.map(spec => ({
              name: `${spec.stage}. ${stageLabel(spec.stage)} (${spec.baseBpm} BPM)`,
              value: spec.stage,
            }))}
          />
        </section>

        <section className={settingsPanelStyles.settings_group}>
          <h4>{t("play.section_display")}</h4>
          <div className={settingsPanelStyles.button_group}>
            <button
              type="button"
              className={classNames(settingsPanelStyles.toggle_option, {
                [settingsPanelStyles.active]: notationMode === "notes",
              })}
              onClick={() => setNotationMode("notes")}
            >
              {t("play.notation_notes")}
            </button>
            <button
              type="button"
              className={classNames(settingsPanelStyles.toggle_option, {
                [settingsPanelStyles.active]: notationMode === "bars",
              })}
              onClick={() => setNotationMode("bars")}
            >
              {t("play.notation_bars")}
            </button>
          </div>

          <div
            className={styles.settings_slider_row}
            onDoubleClick={() => setPixelsPerBeat(DEFAULT_NOTE_RUN_PIXELS_PER_BEAT)}
          >
            <div className={styles.slider_label_row}>
              <span>{t("play.ppb_short")}</span>
              <span>{pixelsPerBeat}</span>
            </div>
            <Slider
              min={MIN_NOTE_RUN_PIXELS_PER_BEAT}
              max={MAX_NOTE_RUN_PIXELS_PER_BEAT}
              defaultValue={DEFAULT_NOTE_RUN_PIXELS_PER_BEAT}
              onChange={val => setPixelsPerBeat(Math.round(val))}
              value={pixelsPerBeat}
            />
          </div>
        </section>

        <section className={settingsPanelStyles.settings_group}>
          <h4>{t("play.section_metronome")}</h4>
          {checkbox(t("play.metronome_enabled"), metronomeEnabled, setMetronomeEnabled)}
          {checkbox(t("play.count_in_enabled"), countInEnabled, setCountInEnabled)}

          <div
            className={styles.settings_slider_row}
            onDoubleClick={() => setMetronomeVolume(DEFAULT_NOTE_RUN_METRONOME_VOLUME)}
          >
            <div className={styles.slider_label_row}>
              <span>{t("play.metronome_volume")}</span>
              <span>{metronomeVolume}%</span>
            </div>
            <Slider
              min={0}
              max={100}
              defaultValue={DEFAULT_NOTE_RUN_METRONOME_VOLUME}
              onChange={val => setMetronomeVolume(Math.round(val))}
              value={metronomeVolume}
            />
          </div>
        </section>

        <section className={settingsPanelStyles.settings_group}>
          <h4>{t("rhythm.latency")}</h4>
          <div className={styles.latency_row}>
            <span>
              {latency == null
                ? t("rhythm.latency_unknown")
                : t("rhythm.latency_value", { ms: latency })}
            </span>
            <Link to="/rhythm">{t("note_run.latency_calibrate_link")}</Link>
          </div>
        </section>

        <section className={settingsPanelStyles.settings_group}>
          <h4>{t("note_run.records_section")}</h4>
          <div className={styles.settings_record_box}>
            <div>
              {formatBestRecord(record.bestStage, record.bestScore)}
            </div>
            {(record.bestStage > 0 || record.bestScore > 0) && (
              <button
                type="button"
                className={classNames("outline", {
                  [styles.reset_confirm_btn]: confirmReset === "current",
                })}
                onClick={onRequestResetCurrent}
              >
                {confirmReset === "current"
                  ? t("note_run.reset_records_confirm")
                  : t("note_run.reset_records")}
              </button>
            )}
            {hasAnyRecords && (
              <button
                type="button"
                className={classNames("outline", {
                  [styles.reset_confirm_btn]: confirmReset === "all",
                })}
                onClick={onRequestResetAll}
              >
                {confirmReset === "all"
                  ? t("note_run.reset_records_confirm")
                  : t("note_run.reset_all_records")}
              </button>
            )}
          </div>
        </section>

        <LayoutSettings />

        <KeyboardSettings
          showComputerKeys={showComputerKeys}
          setShowComputerKeys={setShowComputerKeys}
        />
      </section>
    )
  }
}

export default class NoteRunPage extends React.Component {
  constructor(props) {
    super(props)

    let saved = loadNoteRunSettings()
    let record = loadNoteRunRecord(saved.track, saved.mode)

    this.staffRef = React.createRef()
    this.staffWrapper = React.createRef()

    this.stream = new NoteRunStream({
      onBeat: (beat, opts) => {
        if (this.staffRef.current && this.staffRef.current.setBeat) {
          this.staffRef.current.setBeat(beat, opts)
        }
      },
      onStreamChange: ({ song, rests, measureMarkers }) => {
        this.setState({ song, rests, measureMarkers })
      },
      onLiveResults: liveNoteResults => {
        this.setState({ liveNoteResults })
      },
      onLiveRestResults: liveRestResults => {
        this.setState({ liveRestResults })
      },
      onExtraHits: extraHits => {
        this.setState({ extraHits })
      },
      onEngineUpdate: engine => {
        this.setState({ engine })
      },
      onCountIn: countIn => {
        this.setState({ countIn })
      },
      onGameOver: snapshot => {
        this.finalizeRunRecord(snapshot)
      },
    })

    this.stream.configure({
      midiOutput: props.midiOutput,
      metronomeEnabled: saved.metronomeEnabled,
      metronomeVolume: saved.metronomeVolume,
      countInEnabled: saved.countInEnabled,
    })

    this.midiInput = new MidiInput({
      sustainPedalEnabled: true,
      noteOn: note => {
        if (!document.hidden) {
          this.pressNote(note)
        }
      },
      noteOff: note => this.releaseNote(note),
    })

    this.state = {
      ...saved,
      record,
      hasAnyRecords: hasAnyNoteRunRecords(),
      confirmReset: null,
      recordUpdate: null,
      song: this.stream.song,
      rests: this.stream.rests,
      measureMarkers: {},
      liveNoteResults: {},
      liveRestResults: {},
      extraHits: [],
      engine: {
        ...this.stream.engine.getSnapshot(),
        liveBpm: this.stream.currentBpm,
      },
      countIn: null,
      heldNotes: {},
      heldSongNotes: {},
      latency: loadLatency(resolveLatencyChannel(props.midiOutput)),
      showComputerKeys: loadShowComputerKeys(),
    }

    this.pressNote = this.pressNote.bind(this)
    this.releaseNote = this.releaseNote.bind(this)
    this.releaseFocus = this.releaseFocus.bind(this)
    this.toggleRun = this.toggleRun.bind(this)
    this.stopRun = this.stopRun.bind(this)
    this.setTrack = this.setTrack.bind(this)
    this.setMode = this.setMode.bind(this)
    this.setStartStage = this.setStartStage.bind(this)
    this.setNotationMode = this.setNotationMode.bind(this)
    this.setPixelsPerBeat = this.setPixelsPerBeat.bind(this)
    this.setMetronomeEnabled = this.setMetronomeEnabled.bind(this)
    this.setMetronomeVolume = this.setMetronomeVolume.bind(this)
    this.setCountInEnabled = this.setCountInEnabled.bind(this)
    this.setShowComputerKeys = this.setShowComputerKeys.bind(this)
    this.requestResetCurrent = this.requestResetCurrent.bind(this)
    this.requestResetAll = this.requestResetAll.bind(this)
    this.confirmResetTimer = null

    this.keyMap = {
      " ": event => {
        event.preventDefault()
        this.toggleRun()
      },
      "esc": event => {
        // nothing else happens then, see st/components/exercise_layout
        if (this.stream.running) {
          event.preventDefault()
          this.stopRun()
        } else if (this.state.confirmReset) {
          event.preventDefault()
          this.clearConfirmReset()
        }
      },
    }

    this.midiButtons = {
      play: () => this.toggleRun(),
      record: () => this.toggleRun(),
      stop: () => this.stream.running && this.stopRun(),
      metronome: () => this.setMetronomeEnabled(!this.state.metronomeEnabled),
    }
  }

  componentDidMount() {
    setTitle(t("nav.note_run"))
    document.addEventListener("click", this.releaseFocus)
    this.preparePreview(this.state.track, this.state.mode, this.state.startStage, this.state.record)

    this.observer = new ResizeObserver(([{target}]) => {
      this.staffWidth = target.offsetWidth
      this.refreshLookahead()
    })
    this.observer.observe(this.staffWrapper.current)
  }

  // wide windows show more measures
  refreshLookahead() {
    if (!this.staffWidth) { return }
    this.stream.setLookahead(lookaheadFor(this.staffWidth - PLAYHEAD_LEFT, this.state.pixelsPerBeat))
  }

  componentDidUpdate(prevProps, prevState) {
    if (prevState.pixelsPerBeat !== this.state.pixelsPerBeat) {
      this.refreshLookahead()
    }

    if (
      prevState.track !== this.state.track ||
      prevState.mode !== this.state.mode ||
      prevState.startStage !== this.state.startStage ||
      prevState.notationMode !== this.state.notationMode ||
      prevState.pixelsPerBeat !== this.state.pixelsPerBeat ||
      prevState.metronomeEnabled !== this.state.metronomeEnabled ||
      prevState.metronomeVolume !== this.state.metronomeVolume ||
      prevState.countInEnabled !== this.state.countInEnabled
    ) {
      saveNoteRunSettings(this.state)
      this.stream.configure({
        midiOutput: this.props.midiOutput,
        metronomeEnabled: this.state.metronomeEnabled,
        metronomeVolume: this.state.metronomeVolume,
        countInEnabled: this.state.countInEnabled,
      })
    }

    if (prevProps.midiOutput !== this.props.midiOutput) {
      this.stream.configure({ midiOutput: this.props.midiOutput })
      this.setState({ latency: loadLatency(resolveLatencyChannel(this.props.midiOutput)) })
    }
  }

  componentWillUnmount() {
    this.observer.disconnect()
    document.removeEventListener("click", this.releaseFocus)
    if (this.confirmResetTimer) {
      window.clearTimeout(this.confirmResetTimer)
      this.confirmResetTimer = null
    }
    if (this.stream.running) {
      let snapshot = this.stream.engine.getSnapshot()
      if (snapshot.hitsCount > 0) {
        updateNoteRunRecord(this.state.track, this.state.mode, snapshot)
      }
    }
    this.stream.destroy()
  }

  releaseFocus(event) {
    let isMouse = event.detail > 0
    if (isMouse && document.activeElement?.matches("button, input[type=checkbox], select")) {
      document.activeElement.blur()
    }
  }

  onMidiMessage(message) {
    this.midiInput.onMidiMessage(message)
  }

  preparePreview(track, mode, startStage, record) {
    this.stream.prepare({
      track,
      mode,
      startStage,
      initialRecord: record,
    })
  }

  finalizeRunRecord(snapshot) {
    let update = updateNoteRunRecord(this.state.track, this.state.mode, snapshot)
    this.setState({
      record: update.record,
      hasAnyRecords: hasAnyNoteRunRecords(),
      recordUpdate: update,
      heldSongNotes: {},
    })
  }

  startRun() {
    this.clearConfirmReset()
    let { track, mode, startStage, record } = this.state
    let reusePreview = this.state.engine.status === "idle"
    this.setState({
      recordUpdate: null,
      heldSongNotes: {},
    })
    this.stream.start({
      track,
      mode,
      startStage,
      initialRecord: record,
      reusePreview,
    })
  }

  stopRun() {
    if (!this.stream.running) {
      return
    }
    let snapshot = this.stream.stop()
    this.finalizeRunRecord(snapshot)
  }

  toggleRun() {
    if (this.stream.running) {
      this.stopRun()
    } else {
      this.startRun()
    }
  }

  switchSetup(nextTrack, nextMode, nextStartStage) {
    this.clearConfirmReset()
    if (this.stream.running) {
      let snapshot = this.stream.stop()
      if (snapshot.hitsCount > 0) {
        updateNoteRunRecord(this.state.track, this.state.mode, snapshot)
      }
    }

    let nextRecord = loadNoteRunRecord(nextTrack, nextMode)
    this.setState(
      {
        track: nextTrack,
        mode: nextMode,
        startStage: nextStartStage,
        record: nextRecord,
        hasAnyRecords: hasAnyNoteRunRecords(),
        recordUpdate: null,
        heldSongNotes: {},
      },
      () => {
        this.preparePreview(nextTrack, nextMode, nextStartStage, nextRecord)
      }
    )
  }

  setTrack(track) {
    if (track === this.state.track) { return }
    this.switchSetup(track, this.state.mode, this.state.startStage)
  }

  setMode(mode) {
    if (mode === this.state.mode) { return }
    this.switchSetup(this.state.track, mode, this.state.startStage)
  }

  setStartStage(startStage) {
    if (startStage === this.state.startStage) { return }
    this.switchSetup(this.state.track, this.state.mode, startStage)
  }

  setNotationMode(notationMode) {
    this.setState({ notationMode })
  }

  setPixelsPerBeat(pixelsPerBeat) {
    this.setState({ pixelsPerBeat })
  }

  setMetronomeEnabled(metronomeEnabled) {
    this.setState({ metronomeEnabled })
  }

  setMetronomeVolume(metronomeVolume) {
    this.setState({ metronomeVolume })
  }

  setCountInEnabled(countInEnabled) {
    this.setState({ countInEnabled })
  }

  setShowComputerKeys(showComputerKeys) {
    saveShowComputerKeys(showComputerKeys)
    this.setState({ showComputerKeys })
  }

  clearConfirmReset() {
    if (this.confirmResetTimer) {
      window.clearTimeout(this.confirmResetTimer)
      this.confirmResetTimer = null
    }
    if (this.state.confirmReset != null) {
      this.setState({ confirmReset: null })
    }
  }

  armConfirmReset(scope) {
    if (this.confirmResetTimer) {
      window.clearTimeout(this.confirmResetTimer)
    }
    this.setState({ confirmReset: scope })
    this.confirmResetTimer = window.setTimeout(() => {
      this.confirmResetTimer = null
      this.setState({ confirmReset: null })
    }, 8000)
  }

  applyRecordReset(empty) {
    this.clearConfirmReset()
    let hasAnyRecords = hasAnyNoteRunRecords()
    if (this.stream.running) {
      let snapshot = this.stream.engine.setInitialRecord(empty)
      this.setState({
        record: empty,
        hasAnyRecords,
        recordUpdate: null,
        engine: {
          ...snapshot,
          liveBpm: this.stream.currentBpm,
        },
      })
      return
    }

    this.setState(
      {
        record: empty,
        hasAnyRecords,
        recordUpdate: null,
      },
      () => {
        this.preparePreview(this.state.track, this.state.mode, this.state.startStage, empty)
      }
    )
  }

  requestResetCurrent() {
    if (this.state.confirmReset !== "current") {
      this.armConfirmReset("current")
      return
    }
    let empty = resetNoteRunRecords(this.state.track, this.state.mode)
    this.applyRecordReset(empty)
  }

  requestResetAll() {
    if (this.state.confirmReset !== "all") {
      this.armConfirmReset("all")
      return
    }
    let empty = resetNoteRunRecords()
    this.applyRecordReset(empty)
  }

  pressNote(note) {
    let matchedNote = null
    if (this.stream.running) {
      let res = this.stream.pressNote(note, performance.now())
      matchedNote = res.matchedNote
    }

    this.setState(prev => {
      let heldNotes = { ...prev.heldNotes, [note]: { songNote: matchedNote } }
      let heldSongNotes = prev.heldSongNotes
      if (matchedNote) {
        heldSongNotes = { ...heldSongNotes, [matchedNote.id]: matchedNote }
      }
      return { heldNotes, heldSongNotes }
    })
  }

  releaseNote(note) {
    this.stream.releaseNote(note)

    this.setState(prev => {
      let held = prev.heldNotes[note]
      if (!held) {
        return null
      }
      let heldNotes = { ...prev.heldNotes }
      delete heldNotes[note]

      let heldSongNotes = prev.heldSongNotes
      if (held.songNote) {
        heldSongNotes = { ...heldSongNotes }
        delete heldSongNotes[held.songNote.id]
      }
      return { heldNotes, heldSongNotes }
    })
  }

  renderTitle() {
    let { track, mode } = this.state
    return (
      <>
        <strong>{t("nav.note_run")}</strong>
        {" "}
        <span className={layoutStyles.title_details}>
          {t(`note_run.track.${track}`)} · {t(`note_run.mode.${mode}`)}
        </span>
      </>
    )
  }

  renderLivesCard() {
    let { mode, engine } = this.state

    if (mode === "lives") {
      let max = engine.maxLives || 3
      let lives = Math.max(0, Math.min(max, engine.lives))
      return (
        <div
          className={classNames(styles.hud_card, styles.hud_lives)}
          aria-label={t("note_run.lives_aria", { lives, max })}
        >
          <span className={styles.hud_label}>{t("note_run.mode.lives")}</span>
          <div className={styles.hearts}>
            {Array.from({ length: max }, (_, idx) => (
              <span
                key={idx}
                className={classNames(styles.heart, {
                  [styles.heart_lost]: idx >= lives,
                })}
              >
                ♥
              </span>
            ))}
          </div>
        </div>
      )
    }

    if (mode === "sudden_death") {
      let alive = engine.lives > 0
      return (
        <div className={classNames(styles.hud_card, styles.hud_lives)}>
          <span className={styles.hud_label}>{t("note_run.mode.sudden_death")}</span>
          <span
            className={classNames(styles.mode_badge, styles.mode_sudden_death, {
              [styles.mode_dead]: !alive,
            })}
          >
            {t("note_run.lives_sudden_death")}
          </span>
        </div>
      )
    }

    return (
      <div className={classNames(styles.hud_card, styles.hud_lives)}>
        <span className={styles.hud_label}>{t("note_run.mode_section")}</span>
        <span className={styles.mode_badge}>{t("note_run.lives_adaptive")}</span>
      </div>
    )
  }

  renderHud() {
    let { engine, record, confirmReset } = this.state
    let liveBpm = engine.liveBpm || engine.bpm
    let trend = engine.status === "running" ? engine.trend : null
    let isUpTrend = trend === "speed_up" || trend === "stage_up"
    let isDownTrend = trend === "slow_down" || trend === "stage_down"

    let displayedBestStage = Math.max(record.bestStage, engine.peakStage || 0)
    let displayedBestScore = Math.max(record.bestScore, engine.hitsCount > 0 ? engine.score : 0)
    let hasSavedRecord = record.bestStage > 0 || record.bestScore > 0
    let beatingRecord = Boolean(engine.newBestStage || engine.newBestScore)
    let showHoldTag = engine.status === "running" && !engine.stageConfirmed
    let holdTarget = engine.stageHoldTarget || PEAK_STAGE_HOLD_MEASURES
    let durationMode = engine.durationRule?.mode || "off"

    return (
      <div className={styles.hud}>
        <div className={classNames(styles.hud_card, styles.hud_stage)}>
          <div className={styles.hud_stage_top}>
            <span className={styles.stage_badge}>
              {t("note_run.stage_badge", { stage: engine.stage })}
            </span>
            <span className={styles.stage_name}>{stageLabel(engine.stage)}</span>
            {durationMode !== "off" ? (
              <span
                className={styles.duration_tag}
                title={t(`note_run.duration_tooltip.${durationMode}`)}
              >
                {t(`note_run.duration_badge.${durationMode}`)}
              </span>
            ) : null}
            {showHoldTag ? (
              <span className={styles.hold_tag}>
                {t("note_run.stage_hold_progress", {
                  done: engine.stageHoldCount || 0,
                  total: holdTarget,
                })}
              </span>
            ) : null}
            {trend ? (
              <span
                className={classNames(styles.trend_tag, {
                  [styles.trend_up]: isUpTrend,
                  [styles.trend_down]: isDownTrend,
                })}
              >
                {t(`note_run.trend.${trend}`)}
              </span>
            ) : null}
            <span className={styles.bpm_pill}>
              {t("note_run.bpm_badge", { bpm: liveBpm })}
            </span>
          </div>
          <div className={styles.progress_track}>
            <div
              className={styles.progress_fill}
              style={{ width: `${Math.round((engine.stageProgress || 0) * 100)}%` }}
            />
          </div>
        </div>

        <div className={classNames(styles.hud_card, styles.hud_score)}>
          <span className={styles.hud_label}>{t("note_run.score_label")}</span>
          <div className={styles.score_row}>
            <span className={styles.score_value}>{engine.score}</span>
            {engine.comboMultiplier > 1 ? (
              <span className={styles.combo_badge}>
                {t("note_run.combo_badge", { multiplier: engine.comboMultiplier })}
              </span>
            ) : null}
          </div>
        </div>

        {this.renderLivesCard()}

        <div
          className={classNames(styles.hud_card, styles.hud_best, {
            [styles.new_record_card]: beatingRecord,
          })}
        >
          <div className={styles.best_top}>
            <span className={styles.hud_label}>{t("note_run.best_label")}</span>
            <div className={styles.best_actions}>
              {beatingRecord ? (
                <span className={styles.new_record_tag}>{t("note_run.new_record")}</span>
              ) : null}
              {hasSavedRecord ? (
                <button
                  type="button"
                  className={classNames(styles.best_reset_btn, {
                    [styles.reset_confirm_btn]: confirmReset === "current",
                  })}
                  onClick={this.requestResetCurrent}
                  title={t("note_run.reset_records")}
                  aria-label={
                    confirmReset === "current"
                      ? t("note_run.reset_records_confirm")
                      : t("note_run.reset_records")
                  }
                >
                  {confirmReset === "current" ? t("note_run.reset_records_confirm") : "↺"}
                </button>
              ) : null}
            </div>
          </div>
          <div className={styles.best_value}>
            {formatBestRecord(displayedBestStage, displayedBestScore)}
          </div>
        </div>
      </div>
    )
  }

  renderStaff() {
    let {
      track,
      song,
      rests,
      measureMarkers,
      heldNotes,
      heldSongNotes,
      liveNoteResults,
      liveRestResults,
      extraHits,
      engine,
      countIn,
      pixelsPerBeat,
      notationMode,
    } = this.state

    let showPressedOverlay = engine.status !== "running" || countIn != null

    let staffProps = {
      ref: this.staffRef,
      notes: song,
      rests,
      extraHits,
      pressedNotes: showPressedOverlay ? heldNotes : null,
      measureMarkers,
      heldNotes: heldSongNotes,
      noteResults: liveNoteResults,
      restResults: liveRestResults,
      keySignature: C_MAJOR,
      metadata: STREAM_METADATA,
      pixelsPerBeat,
      notationMode,
      viewMode: "scroll",
      children: TIME_BAR,
    }

    if (track === "left") {
      return <FStaff {...staffProps} />
    }
    if (track === "both") {
      return <GrandStaff {...staffProps} />
    }
    return <GStaff {...staffProps} />
  }

  renderSummary() {
    let { engine, recordUpdate } = this.state
    let isGameOver = engine.status === "gameover"
    let isStoppedWithActivity =
      engine.status === "stopped" && (engine.hitsCount > 0 || engine.missesCount > 0)

    if (!isGameOver && !isStoppedWithActivity) {
      if (engine.status === "idle") {
        return <div className={styles.idle_hint}>{t("note_run.idle_hint")}</div>
      }
      return null
    }

    return (
      <div
        className={classNames(styles.summary_card, {
          [styles.summary_gameover]: isGameOver,
        })}
        role="status"
        aria-live="polite"
      >
        <div className={styles.summary_header}>
          <h3>{isGameOver ? t("note_run.summary.gameover") : t("note_run.summary.stopped")}</h3>
          <div className={styles.summary_badges}>
            {recordUpdate?.isNewBestStage ? (
              <span className={styles.summary_record_badge}>{t("note_run.new_best_stage")}</span>
            ) : null}
            {recordUpdate?.isNewBestScore ? (
              <span className={styles.summary_record_badge}>{t("note_run.new_best_score")}</span>
            ) : null}
          </div>
          <button
            type="button"
            className={styles.summary_action}
            onClick={this.toggleRun}
          >
            {t("note_run.play_again")}
          </button>
        </div>

        <div className={styles.summary_grid}>
          <div className={styles.summary_stat}>
            <span className={styles.summary_stat_value}>
              {engine.peakStage > 0
                ? t("note_run.stage_badge", { stage: engine.peakStage })
                : "—"}
            </span>
            <span className={styles.summary_stat_label}>{t("note_run.summary.peak_stage")}</span>
          </div>
          <div className={styles.summary_stat}>
            <span className={styles.summary_stat_value}>
              {engine.peakBpm > 0 ? `${engine.peakBpm} BPM` : "—"}
            </span>
            <span className={styles.summary_stat_label}>{t("note_run.summary.peak_bpm")}</span>
          </div>
          <div className={styles.summary_stat}>
            <span className={styles.summary_stat_value}>{engine.score}</span>
            <span className={styles.summary_stat_label}>{t("note_run.summary.score")}</span>
          </div>
          <div className={styles.summary_stat}>
            <span className={styles.summary_stat_value}>
              {engine.accuracy != null ? `${engine.accuracy} %` : "—"}
            </span>
            <span className={styles.summary_stat_label}>{t("note_run.summary.accuracy")}</span>
          </div>
          <div className={styles.summary_stat}>
            <span className={styles.summary_stat_value}>{engine.maxStreak}</span>
            <span className={styles.summary_stat_label}>{t("note_run.summary.max_streak")}</span>
          </div>
          <div className={styles.summary_stat}>
            <span className={styles.summary_stat_value}>{engine.cleanMeasures}</span>
            <span className={styles.summary_stat_label}>{t("note_run.summary.clean_measures")}</span>
          </div>
        </div>
        {engine.counts && (engine.counts.short > 0 || engine.counts.ringing > 0) ? (
          <div className={styles.summary_hint}>
            {t("note_run.summary.duration_hint", {
              short: engine.counts.short || 0,
              ringing: engine.counts.ringing || 0,
            })}
          </div>
        ) : null}
        {engine.peakStage <= 0 ? (
          <div className={styles.summary_hint}>
            {t("note_run.summary.unconfirmed_hint", {
              measures: engine.stageHoldTarget || PEAK_STAGE_HOLD_MEASURES,
            })}
          </div>
        ) : null}
      </div>
    )
  }

  renderToolbar() {
    let { track, mode, metronomeEnabled, engine } = this.state
    let isRunning = engine.status === "running"
    let primaryLabel = isRunning
      ? t("note_run.stop")
      : engine.status === "gameover" || engine.status === "stopped"
        ? t("note_run.play_again")
        : t("note_run.start")

    return (
      <div className={styles.toolbar_row}>
        <button
          type="button"
          className={styles.primary_btn}
          onClick={this.toggleRun}
        >
          {primaryLabel}
        </button>

        <div className={styles.segmented} role="group" aria-label={t("note_run.mode_section")}>
          {FAILURE_MODES.map(name => (
            <button
              key={name}
              type="button"
              className={classNames(styles.seg_btn, { [styles.active]: mode === name })}
              onClick={() => this.setMode(name)}
            >
              {t(`note_run.mode.${name}`)}
            </button>
          ))}
        </div>

        <div className={styles.segmented} role="group" aria-label={t("note_run.track_section")}>
          {NOTE_RUN_TRACKS.map(name => (
            <button
              key={name}
              type="button"
              className={classNames(styles.seg_btn, { [styles.active]: track === name })}
              onClick={() => this.setTrack(name)}
            >
              {t(`note_run.track_short.${name}`)}
            </button>
          ))}
        </div>

        <button
          type="button"
          className={classNames(styles.metronome_btn, {
            [styles.active]: metronomeEnabled,
            outline: !metronomeEnabled,
          })}
          aria-pressed={metronomeEnabled}
          onClick={() => this.setMetronomeEnabled(!metronomeEnabled)}
        >
          {t("play.metronome")}
        </button>
      </div>
    )
  }

  renderSettings(close) {
    return (
      <NoteRunSettingsPanel
        close={close}
        track={this.state.track}
        setTrack={this.setTrack}
        mode={this.state.mode}
        setMode={this.setMode}
        startStage={this.state.startStage}
        setStartStage={this.setStartStage}
        notationMode={this.state.notationMode}
        setNotationMode={this.setNotationMode}
        pixelsPerBeat={this.state.pixelsPerBeat}
        setPixelsPerBeat={this.setPixelsPerBeat}
        metronomeEnabled={this.state.metronomeEnabled}
        setMetronomeEnabled={this.setMetronomeEnabled}
        metronomeVolume={this.state.metronomeVolume}
        setMetronomeVolume={this.setMetronomeVolume}
        countInEnabled={this.state.countInEnabled}
        setCountInEnabled={this.setCountInEnabled}
        latency={this.state.latency}
        record={this.state.record}
        hasAnyRecords={this.state.hasAnyRecords}
        confirmReset={this.state.confirmReset}
        onRequestResetCurrent={this.requestResetCurrent}
        onRequestResetAll={this.requestResetAll}
        showComputerKeys={this.state.showComputerKeys}
        setShowComputerKeys={this.setShowComputerKeys}
      />
    )
  }

  render() {
    let { track, engine, countIn, heldNotes, showComputerKeys } = this.state
    let range = keyboardRangeForTrack(track)

    return (
      <ExerciseLayout
        className={styles.note_run_page}
        title={this.renderTitle()}
        stats={{
          streak: engine.streak,
          hits: engine.hitsCount,
          misses: engine.missesCount,
        }}
        statsTitle={t("note_run.stats_title")}
        toolbar={this.renderToolbar()}
        keyboard={
          <Keyboard
            lower={range.lower}
            upper={range.upper}
            computerKeysRoot={range.computerKeysRoot}
            midiOutput={this.props.midiOutput}
            heldNotes={heldNotes}
            showComputerKeys={showComputerKeys}
            onKeyDown={this.pressNote}
            onKeyUp={this.releaseNote}
          />
        }
        renderSettings={close => this.renderSettings(close)}
      >
        {this.renderHud()}

        <div
          ref={this.staffWrapper}
          className={classNames(staffStyles.staff_wrapper, styles.staff_wrapper)}
        >
          {countIn != null ? (
            <div className={styles.count_in_overlay} role="status" aria-live="polite">
              <span className={styles.count_in_number}>{countIn}</span>
            </div>
          ) : null}
          {this.renderStaff()}
        </div>

        {this.renderSummary()}
        <Hotkeys keyMap={this.keyMap} />
      </ExerciseLayout>
    )
  }
}
