import * as React from "react"
import * as types from "prop-types"
import classNames from "classnames"
import {TransitionGroup, CSSTransition} from "react-transition-group"
import {Link, useNavigate, useParams} from "react-router-dom"

import Keyboard from "st/components/keyboard"
import KeyboardSettings from "st/components/keyboard_settings"
import LayoutSettings from "st/components/layout_settings"
import StaffSongNotes from "st/components/staff_song_notes"
import Slider from "st/components/slider"
import PositionField from "st/components/position_field"
import Hotkeys from "st/components/hotkeys"
import Draggable from "st/components/draggable"
import SongEditor from "st/components/song_editor"
import RhythmFeedback from "st/components/rhythm_feedback"
import {IconRewind, IconShuffle} from "st/components/icons"

import SongParser from "st/song_parser"
import SongTimer from "st/song_timer"
import {KeySignature, parseNote} from "st/music"
import {MidiInput} from "st/midi"
import {AutoChords} from "st/auto_chords"
import {dispatch, trigger} from "st/events"
import {STAVES} from "st/data"
import NoteStats from "st/note_stats"
import {setTitle} from "st/globals"
import {t} from "st/i18n"
import {getSession} from "st/app"
import {loadShowComputerKeys, saveShowComputerKeys} from "st/keyboard_input"
import {parseMidiFile} from "st/midi_file"
import {
  fetchOnlineCatalog,
  fetchOnlineMidiBuffer,
  findSongAndLevel,
  pickRandomSong,
} from "st/midi_catalog"
import {
  findLocalEntry,
  loadSavedLocalDirectories,
  reconnectLocalDirectory,
  readLocalEntryBuffer,
  recordRecentMidi,
} from "st/midi_local"
import {
  TRACK_MODES,
  DEFAULT_METRONOME_VOLUME,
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
  getCountInBeats,
  computeCountInDisplay,
} from "st/play_along_tracks"
import {
  COUNT_IN_GRACE_BEATS,
  PlayAlongRecorder,
  collectPracticeNotes,
  judgePlayAlong,
  evaluateLiveHit,
  collectNewlyMissedNotes,
  getFinishGraceBeats,
  resolveLatencyChannel,
} from "st/play_along_timing"
import {loadLatency} from "st/rhythm_latency"
import {formatGradeLabel, formatLevelShortLabel} from "st/components/pages/songs"

import staffStyles from "st/components/staff.module.css"
import sliderStyles from "st/components/slider.module.css"
import settingsPanelStyles from "st/components/settings_panel.module.css"
import styles from "./play_along_page.module.css"

const TimeBar = <div className={staffStyles.time_bar}></div>
const MIN_WIDTH_FOR_SETTINGS = 900

class PlayAlongSettingsPanel extends React.PureComponent {
  static propTypes = {
    close: types.func.isRequired,
    isExternalMidi: types.bool.isRequired,

    notationMode: types.oneOf(["bars", "notes"]).isRequired,
    setNotationMode: types.func.isRequired,
    viewMode: types.oneOf(["scroll", "page"]).isRequired,
    setViewMode: types.func.isRequired,
    fullWidth: types.bool.isRequired,
    setFullWidth: types.func.isRequired,
    pixelsPerBeat: types.number.isRequired,
    setPixelsPerBeat: types.func.isRequired,

    playNotes: types.bool.isRequired,
    setPlayNotes: types.func.isRequired,
    enablePauseOnMiss: types.bool.isRequired,
    setEnablePauseOnMiss: types.func.isRequired,
    loopEnabled: types.bool.isRequired,
    setLoopEnabled: types.func.isRequired,
    loopLeft: types.number.isRequired,
    loopRight: types.number.isRequired,
    songStop: types.number.isRequired,
    setLoopLeft: types.func.isRequired,
    setLoopRight: types.func.isRequired,

    metronomeEnabled: types.bool.isRequired,
    setMetronomeEnabled: types.func.isRequired,
    countInEnabled: types.bool.isRequired,
    setCountInEnabled: types.func.isRequired,
    metronomeVolume: types.number.isRequired,
    setMetronomeVolume: types.func.isRequired,
    metronomeMultiplier: types.number.isRequired,
    setMetronomeMultiplier: types.func.isRequired,

    showComputerKeys: types.bool.isRequired,
    setShowComputerKeys: types.func.isRequired,

    autoChordType: types.number.isRequired,
    chordMinSpacing: types.number,
    autochordsRate: types.number,
  }

  constructor(props) {
    super(props)
    this.setMinChordSpacing = value => trigger(this, "setMinChordSpacing", value)
    this.setAutochordsRate = value => trigger(this, "setAutochordsRate", value)
  }

  render() {
    let {
      close,
      isExternalMidi,
      notationMode,
      setNotationMode,
      viewMode,
      setViewMode,
      fullWidth,
      setFullWidth,
      pixelsPerBeat,
      setPixelsPerBeat,
      playNotes,
      setPlayNotes,
      enablePauseOnMiss,
      setEnablePauseOnMiss,
      loopEnabled,
      setLoopEnabled,
      loopLeft,
      loopRight,
      songStop,
      setLoopLeft,
      setLoopRight,
      metronomeEnabled,
      setMetronomeEnabled,
      countInEnabled,
      setCountInEnabled,
      metronomeVolume,
      setMetronomeVolume,
      metronomeMultiplier,
      setMetronomeMultiplier,
      showComputerKeys,
      setShowComputerKeys,
    } = this.props

    let chordMinSpacing = this.props.chordMinSpacing || 0
    let autochordsRate = this.props.autochordsRate || 1
    let defaultPpb = StaffSongNotes.defaultPixelsPerBeat

    return (
      <section className={settingsPanelStyles.settings_panel}>
        <div className={settingsPanelStyles.settings_header}>
          <h3>{t("common.settings")}</h3>
          <button type="button" onClick={close}>{t("common.close")}</button>
        </div>

        <section className={settingsPanelStyles.settings_group}>
          <h4>{t("play.section_display")}</h4>

          <div className={styles.settings_subsection_label}>{t("play.notation_mode")}</div>
          <div className={settingsPanelStyles.button_group}>
            <button
              type="button"
              onClick={() => setNotationMode("bars")}
              className={classNames(settingsPanelStyles.toggle_option, {
                [settingsPanelStyles.active]: notationMode === "bars",
              })}
            >
              {t("play.notation_bars")}
            </button>
            <button
              type="button"
              onClick={() => setNotationMode("notes")}
              className={classNames(settingsPanelStyles.toggle_option, {
                [settingsPanelStyles.active]: notationMode === "notes",
              })}
            >
              {t("play.notation_notes")}
            </button>
          </div>

          <div className={styles.settings_subsection_label}>{t("play.view_mode")}</div>
          <div className={settingsPanelStyles.button_group}>
            <button
              type="button"
              onClick={() => setViewMode("scroll")}
              className={classNames(settingsPanelStyles.toggle_option, {
                [settingsPanelStyles.active]: viewMode === "scroll",
              })}
            >
              {t("play.view_scroll")}
            </button>
            <button
              type="button"
              onClick={() => setViewMode("page")}
              className={classNames(settingsPanelStyles.toggle_option, {
                [settingsPanelStyles.active]: viewMode === "page",
              })}
            >
              {t("play.view_page")}
            </button>
          </div>

          <label className={classNames(settingsPanelStyles.checkbox_row, styles.settings_checkbox)}>
            <input
              type="checkbox"
              checked={fullWidth}
              onChange={e => setFullWidth(e.target.checked)}
            />
            {" "}
            {t("play.full_width")}
          </label>

          <label
            className={styles.settings_label}
            title={t("play.ppb")}
            onDoubleClick={() => setPixelsPerBeat(defaultPpb)}
          >
            <div className={styles.input_label}>{t("play.ppb_short")}</div>
            <div className={styles.slider_row}>
              <Slider
                min={50}
                max={300}
                defaultValue={defaultPpb}
                onChange={setPixelsPerBeat}
                value={+pixelsPerBeat}
              />
              <span className={styles.current_value}>{pixelsPerBeat}</span>
            </div>
          </label>
        </section>

        <section className={settingsPanelStyles.settings_group}>
          <h4>{t("play.section_practice")}</h4>

          <label className={classNames(settingsPanelStyles.checkbox_row, styles.settings_checkbox)}>
            <input
              type="checkbox"
              checked={playNotes}
              onChange={e => setPlayNotes(e.target.checked)}
            />
            {" "}
            {t("play.play_practice_tracks")}
          </label>
          <div className={styles.settings_hint}>
            {t("play.play_practice_tracks_hint")}
          </div>

          <label className={classNames(settingsPanelStyles.checkbox_row, styles.settings_checkbox)}>
            <input
              type="checkbox"
              checked={enablePauseOnMiss}
              onChange={e => setEnablePauseOnMiss(e.target.checked)}
            />
            {" "}
            {t("play.pause_on_miss")}
          </label>

          <label className={classNames(settingsPanelStyles.checkbox_row, styles.settings_checkbox)}>
            <input
              type="checkbox"
              checked={loopEnabled}
              onChange={e => setLoopEnabled(e.target.checked)}
            />
            {" "}
            {t("play.loop_enabled")}
          </label>

          <div className={styles.sidebar_loop_row}>
            <span className={styles.input_label}>{t("play.loop")}</span>
            <div className={styles.sidebar_loop_fields}>
              <PositionField
                min={0}
                max={loopRight}
                resetValue={0}
                value={loopLeft}
                title={t("play.loop_left")}
                onUpdate={setLoopLeft}
              />
              <span className={styles.loop_dash}>–</span>
              <PositionField
                min={loopLeft}
                max={songStop}
                resetValue={songStop}
                value={loopRight}
                title={t("play.loop_right")}
                onUpdate={setLoopRight}
              />
            </div>
          </div>
        </section>

        <section className={settingsPanelStyles.settings_group}>
          <h4>{t("play.section_metronome")}</h4>

          <label className={classNames(settingsPanelStyles.checkbox_row, styles.settings_checkbox)}>
            <input
              type="checkbox"
              checked={metronomeEnabled}
              onChange={e => setMetronomeEnabled(e.target.checked)}
            />
            {" "}
            {t("play.metronome_enabled")}
          </label>

          <label className={classNames(settingsPanelStyles.checkbox_row, styles.settings_checkbox)}>
            <input
              type="checkbox"
              checked={countInEnabled}
              onChange={e => setCountInEnabled(e.target.checked)}
            />
            {" "}
            {t("play.count_in_enabled")}
          </label>

          <label
            className={styles.settings_label}
            title={t("play.metronome_volume")}
            onDoubleClick={() => setMetronomeVolume(DEFAULT_METRONOME_VOLUME)}
          >
            <div className={styles.input_label}>{t("play.metronome_volume")}</div>
            <div className={styles.slider_row}>
              <Slider
                min={0}
                max={100}
                defaultValue={DEFAULT_METRONOME_VOLUME}
                onChange={setMetronomeVolume}
                value={+metronomeVolume}
              />
              <span className={styles.current_value}>{metronomeVolume}%</span>
            </div>
          </label>

          <div
            className={styles.sidebar_inline_row}
            onDoubleClick={() => setMetronomeMultiplier(1)}
          >
            <span className={styles.input_label}>{t("play.metronome_multiplier")}</span>
            <PositionField
              min={1}
              max={10}
              resetValue={1}
              title={t("play.metronome_multiplier")}
              value={metronomeMultiplier}
              onUpdate={setMetronomeMultiplier}
            />
          </div>
        </section>

        <LayoutSettings />

        <KeyboardSettings
          showComputerKeys={showComputerKeys}
          setShowComputerKeys={setShowComputerKeys}
        />

        {!isExternalMidi ? (
          <section className={settingsPanelStyles.settings_group}>
            <h4>{t("play.autochords")}</h4>
            <label
              className={styles.settings_label}
              onDoubleClick={() => this.setMinChordSpacing(0)}
            >
              <div className={styles.input_label}>{t("play.note_spacing")}</div>
              <div className={styles.slider_row}>
                <Slider
                  min={-5}
                  max={10}
                  defaultValue={0}
                  onChange={this.setMinChordSpacing}
                  value={chordMinSpacing}
                />
                <span className={styles.current_value}>{chordMinSpacing}</span>
              </div>
            </label>

            <label
              className={styles.settings_label}
              onDoubleClick={() => this.setAutochordsRate(1)}
            >
              <div className={styles.input_label}>{t("play.multiplier")}</div>
              <div className={styles.slider_row}>
                <Slider
                  min={1}
                  max={4}
                  defaultValue={1}
                  onChange={this.setAutochordsRate}
                  value={autochordsRate}
                />
                <span className={styles.current_value}>{autochordsRate}</span>
              </div>
            </label>

            {this.renderAutochords()}
          </section>
        ) : null}
      </section>
    )
  }

  renderAutochords() {
    return (
      <div className={settingsPanelStyles.button_group}>
        {AutoChords.allGenerators.map((type, idx) => {
          let name = type.displayName
          return (
            <button
              type="button"
              onClick={() => trigger(this, "setAutochords", idx)}
              className={classNames(settingsPanelStyles.toggle_option, {
                [settingsPanelStyles.active]: idx == this.props.autoChordType,
              })}
              key={name}
            >
              {t(`autochords.${name}`)}
            </button>
          )
        })}
      </div>
    )
  }
}

export class PlayAlongPage extends React.Component {
  constructor(props) {
    super(props)

    this.songEditorRef = React.createRef()
    this.currentBeatFieldRef = React.createRef()

    this.loadRequestId = 0
    this.loadAbortController = null
    this.noteTrackMap = new Map()
    this.soundingNotes = new Set()
    this.pausedOnMiss = false
    this.lastCountInNum = null

    let saved = loadPlayAlongSettings()

    this.state = {
      heldNotes: {}, // notes by name, for the keyboard
      heldSongNotes: {},
      bpm: 60,
      defaultBpm: 60,
      pixelsPerBeat: StaffSongNotes.defaultPixelsPerBeat,
      loopLeft: 0,
      loopRight: 0,
      loopEnabled: saved.loopEnabled,
      playNotes: saved.playNotes,
      metronomeEnabled: saved.metronomeEnabled,
      metronomeVolume: saved.metronomeVolume,
      countInEnabled: saved.countInEnabled,
      metronomeMultiplier: 1,
      notationMode: saved.notationMode,
      viewMode: saved.viewMode,
      fullWidth: saved.fullWidth,
      countIn: null,
      autoChordType: 0,
      enableEditor: this.props.editorOpen || false,
      enablePauseOnMiss: false,
      trackModes: {},
      externalMeta: null,
      localReconnectSources: [],
      settingsPanelOpen: typeof window !== "undefined" ? window.innerWidth >= MIN_WIDTH_FOR_SETTINGS : false,
      keyboardOpen: saved.keyboardOpen,
      showComputerKeys: loadShowComputerKeys(),
      metronome: props.midiOutput ? props.midiOutput.getMetronome() : null,
      liveNoteResults: null,
      feedback: null,
      feedbackIsLoop: false,
    }

    const session = getSession()
    this.stats = new NoteStats(session.currentUser)

    this.resetHitNotes()
    this.resetEvaluationState()

    this.midiInput = new MidiInput({
      sustainPedalEnabled: true,
      noteOn: note => this.pressNote(note),
      noteOff: note => this.releaseNote(note),
    })

    this.pressNote = this.pressNote.bind(this)
    this.releaseNote = this.releaseNote.bind(this)
    this.releaseFocus = this.releaseFocus.bind(this)
    this.setPlayNotes = this.setPlayNotes.bind(this)
    this.setShowComputerKeys = this.setShowComputerKeys.bind(this)
    this.toggleSettings = this.toggleSettings.bind(this)
    this.toggleKeyboard = this.toggleKeyboard.bind(this)
    this.handleReplayRun = this.handleReplayRun.bind(this)
    this.clearFeedback = this.clearFeedback.bind(this)

    this.seekBpm = pos => {
      if (!this.state.songTimer) return
      this.pausedOnMiss = false
      this.lastCountInNum = null
      this.state.songTimer.seek(pos)
      if (this.state.songTimer.running) {
        this.startEvaluationRun(this.state.songTimer.beat, { clearFeedback: false })
      }
    }

    this.keyMap = {
      " ": e => {
        e.preventDefault()
        this.togglePlay()
      },
      "esc": () => this.stopOrRewind(),
      "left": () => {
        if (!this.state.songTimer) return
        this.pausedOnMiss = false
        this.state.songTimer.scrub(-1)
        if (this.state.songTimer.running) {
          this.startEvaluationRun(this.state.songTimer.beat, { clearFeedback: false })
        }
      },
      "right": () => {
        if (!this.state.songTimer) return
        this.pausedOnMiss = false
        this.state.songTimer.scrub(1)
        if (this.state.songTimer.running) {
          this.startEvaluationRun(this.state.songTimer.beat, { clearFeedback: false })
        }
      },
    }

    // see st/midi_buttons
    this.midiButtons = {
      play: () => this.togglePlayWithAudio(true),
      stop: () => this.stopOrRewind(),
      record: () => this.togglePlayWithAudio(false),
      next: () => this.handleNextReadingPiece(),
      metronome: () => this.setState(s => ({ metronomeEnabled: !s.metronomeEnabled })),
      loop: () => this.setState(s => ({ loopEnabled: !s.loopEnabled })),
    }
  }

  resetHitNotes() {
    this.hitNotes = new Set()
  }

  resetEvaluationState() {
    this.recorder = null
    this.runPracticeNotes = []
    this.liveNoteResultsMap = {}
    this.liveEvaluationActive = false
  }

  startEvaluationRun(startBeat, { clearFeedback = true } = {}) {
    if (!this.state.song) {
      this.resetEvaluationState()
      return
    }

    let latencyMs = loadLatency(resolveLatencyChannel(this.props.midiOutput)) || 0
    this.recorder = new PlayAlongRecorder({
      startBeat,
      bpm: this.state.bpm,
      latencyMs,
    })
    this.runPracticeNotes = collectPracticeNotes(
      this.state.song,
      this.state.trackModes,
      startBeat,
      this.state.loopRight
    )
    this.liveNoteResultsMap = {}
    // In display-only mode ("Nur anzeigen" / MIDI Record), evaluate from the start;
    // in audio-on mode ("Ton an" / MIDI Play), activate on the first key pressed so
    // pure listening leaves the score uncolored.
    this.liveEvaluationActive = !this.state.playNotes

    let nextState = { liveNoteResults: {} }
    if (clearFeedback) {
      nextState.feedback = null
      nextState.feedbackIsLoop = false
    }
    this.setState(nextState)
  }

  finalizeEvaluation({ endBeat, isLoop = false, keepLive = false } = {}) {
    let recorder = this.recorder
    if (!this.state.song || !recorder) {
      if (!keepLive) {
        this.liveNoteResultsMap = {}
        this.setState({ liveNoteResults: null })
      }
      return null
    }

    let hadActivity = this.liveEvaluationActive || recorder.hits.length > 0
    if (!hadActivity) {
      this.liveNoteResultsMap = {}
      this.setState({ liveNoteResults: null })
      return null
    }

    let rangeStart = recorder.startBeat
    let rangeEnd = endBeat != null ? endBeat : this.state.loopRight
    let practiceNotes = collectPracticeNotes(
      this.state.song,
      this.state.trackModes,
      rangeStart,
      rangeEnd
    )

    if (!practiceNotes.length) {
      if (!keepLive) {
        this.liveNoteResultsMap = {}
        this.setState({ liveNoteResults: null })
      }
      return null
    }

    let result = judgePlayAlong(practiceNotes, recorder.hits, {
      bpm: this.state.bpm,
      beatsPerMeasure: this.getBeatsPerMeasure(),
      startBeat: rangeStart,
      endBeat: rangeEnd,
    })

    let nextState = {
      feedback: result,
      feedbackIsLoop: isLoop,
    }
    if (!keepLive) {
      this.liveNoteResultsMap = {}
      nextState.liveNoteResults = null
    }
    this.setState(nextState)
    return result
  }

  clearFeedback() {
    this.liveNoteResultsMap = {}
    this.setState({
      feedback: null,
      feedbackIsLoop: false,
      liveNoteResults: this.state.songTimer?.running ? {} : null,
    })
  }

  handleReplayRun() {
    let timer = this.state.songTimer
    if (!timer) { return }

    this.pausedOnMiss = false
    this.lastCountInNum = null
    if (timer.running) {
      timer.pause()
    }

    let startBeat = this.state.loopLeft || 0
    let countInBeats = this.state.countInEnabled ? this.getBeatsPerMeasure() : 0
    this.resetHitNotes()
    if (countInBeats === 0) {
      timer.seek(startBeat)
    }
    this.startEvaluationRun(startBeat, { clearFeedback: true })
    timer.start(this.state.bpm, {
      countInBeats,
      targetBeat: startBeat,
    })
    this.forceUpdate()
  }

  getSetter(name) {
    if (!this.setters) {
      this.setters = {}
    }

    if (!this.setters[name]) {
      this.setters[name] = val => this.setState({ [name]: val })
    }

    return this.setters[name]
  }

  toggleSettings() {
    this.setState(({ settingsPanelOpen }) => ({ settingsPanelOpen: !settingsPanelOpen }))
  }

  toggleKeyboard() {
    this.setState(({ keyboardOpen }) => ({ keyboardOpen: !keyboardOpen }))
  }

  setShowComputerKeys(showComputerKeys) {
    saveShowComputerKeys(showComputerKeys)
    this.setState({ showComputerKeys })
  }

  setPlayNotes(playNotes, callback) {
    if (!playNotes && this.state.songTimer) {
      this.state.songTimer.clearPlayingNotes(note => {
        let idx = this.noteTrackMap.get(note)
        return getTrackMode(this.state.trackModes, idx) === "practice"
      })
      if (this.state.songTimer.running && this.recorder) {
        this.liveEvaluationActive = true
      }
    }
    this.setState({ playNotes }, callback)
  }

  togglePlayWithAudio(playNotes) {
    let timer = this.state.songTimer
    if (!timer) { return }

    if (timer.running) {
      if (this.state.playNotes === playNotes) {
        this.togglePlay()
      } else {
        this.setPlayNotes(playNotes)
      }
      return
    }

    this.setPlayNotes(playNotes, () => {
      if (!this.unmounted && this.state.songTimer === timer && !timer.running) {
        this.togglePlay()
      }
    })
  }

  setTrackModes(nextModes) {
    if (this.state.songTimer) {
      this.state.songTimer.clearPlayingNotes(note => {
        let idx = this.noteTrackMap.get(note)
        let mode = getTrackMode(nextModes, idx)
        return !shouldPlayTrackAudio(mode, this.state.playNotes)
      })
    }
    let nextState = { trackModes: nextModes }
    if (this.state.songTimer?.running && this.recorder) {
      this.runPracticeNotes = collectPracticeNotes(
        this.state.song,
        nextModes,
        this.recorder.startBeat,
        this.state.loopRight
      )
    } else if (this.state.feedback || this.state.liveNoteResults) {
      this.liveNoteResultsMap = {}
      nextState.feedback = null
      nextState.feedbackIsLoop = false
      nextState.liveNoteResults = null
    }
    this.setState(nextState, () => this.syncTrackPositions())
  }

  setSingleTrackMode(trackIdx, mode) {
    let nextModes = { ...this.state.trackModes, [trackIdx]: mode }
    this.setTrackModes(nextModes)
  }

  handleBulkTrackMode(targetRole) {
    let tracks = getActiveTracks(this.state.song)
    let nextModes = toggleAllTracksMode(this.state.trackModes, tracks.length, targetRole)
    this.setTrackModes(nextModes)
  }

  songParserParams() {
    let autoChordIdx = this.state.autoChordType % AutoChords.allGenerators.length

    return {
      autoChords: AutoChords.allGenerators[autoChordIdx],
      autoChordsSettings: {
        chordMinSpacing: this.state.chordMinSpacing,
        rate: this.state.autochordsRate,
      },
    }
  }

  // re-render the song with new autochords
  refreshSong() {
    let code = this.state.currentSongCode
    try {
      let song = SongParser.load(code, this.songParserParams())
      this.setSong(song)
    } catch (e) {
      this.setState({
        songError: e.message,
      })
    }
  }

  loadSong() {
    if (this.state.loading) {
      return
    }

    this.setState({ loading: true })
    let request = new XMLHttpRequest()
    let songId = this.props.params.song_id

    if (!songId) {
      console.error("no song id to load")
    }

    request.open("GET", `/songs/${songId}.json`)
    request.onload = () => {
      try {
        let res = JSON.parse(request.responseText)
        this.setState({
          songModel: res.song,
          currentSongCode: res.song.song,
        })

        this.stats.setTimerUrl(`/songs/${res.song.id}/stats.json`)
      } catch (e) {
        this.setState({
          songError: t("play.fetch_failed"),
        })
      }
    }

    request.send()
  }

  cancelPendingLoad() {
    if (this.loadAbortController) {
      this.loadAbortController.abort()
      this.loadAbortController = null
    }
  }

  async loadExternalMidi() {
    const source = this.props.midiSource
    const params = this.props.params || {}
    const requestId = ++this.loadRequestId

    this.cancelPendingLoad()
    const abortController = typeof AbortController !== "undefined" ? new AbortController() : null
    this.loadAbortController = abortController

    if (this.state.songTimer) {
      this.state.songTimer.reset()
    }

    this.resetEvaluationState()
    this.setState({
      loading: true,
      songError: null,
      countIn: null,
      localReconnectSources: [],
      feedback: null,
      feedbackIsLoop: false,
      liveNoteResults: null,
    })

    try {
      if (source === "online" || source === "reading") {
        let songId = decodeURIComponent(params.song_id || "")
        let catalog = await fetchOnlineCatalog(source)
        if (this.unmounted || requestId !== this.loadRequestId) return

        let requestedLevel = source === "online" ? params.level : 1
        let found = findSongAndLevel(catalog.songs, songId, requestedLevel)
        if (!found) {
          throw new Error(t("play.midi_not_found"))
        }

        let { song: catalogSong, level } = found
        let buffer = await fetchOnlineMidiBuffer(level.midiUrl, {
          signal: abortController?.signal,
        })
        if (this.unmounted || requestId !== this.loadRequestId) return

        let parsed = parseMidiFile(buffer)
        let startBpm = parsed.metadata?.bpm || level.tempoBpm || 60
        let url = source === "reading"
          ? `/play-along/reading/${encodeURIComponent(catalogSong.id)}`
          : `/play-along/online/${encodeURIComponent(catalogSong.id)}/${level.level}`

        recordRecentMidi({
          key: `${source}:${catalogSong.id}:${level.level}`,
          source,
          url,
          title: catalogSong.title,
          subtitle: source === "reading" ? catalogSong.key : catalogSong.composer,
          gradeBand: catalogSong.gradeBand,
          levelLabel: source === "online" ? formatLevelShortLabel(level) : null,
        })

        setTitle(`${catalogSong.title} — ${t("nav.play_along")}`)

        this.setState({
          songModel: { title: catalogSong.title },
          externalMeta: {
            source,
            title: catalogSong.title,
            fullTitle: catalogSong.fullTitle,
            composer: source === "reading" ? "" : catalogSong.composer,
            gradeBand: catalogSong.gradeBand,
            difficulty: level.difficulty,
            key: catalogSong.key,
            timeSignature: catalogSong.timeSignature,
            license: catalogSong.license,
            attribution: catalogSong.attribution,
            sourceUrl: catalogSong.sourceUrl,
            catalogSong,
            activeLevel: level,
            catalogSongs: catalog.songs,
          },
        })

        this.setSong(parsed, { resetPosition: true, bpm: startBpm })
        return
      }

      if (source === "local") {
        let entryId = decodeURIComponent(params.entry_id || "")
        let entry = findLocalEntry(entryId)
        if (!entry) {
          let snap = await loadSavedLocalDirectories()
          if (this.unmounted || requestId !== this.loadRequestId) return
          entry = findLocalEntry(entryId)
          if (!entry) {
            let locked = snap.sources.filter(s => s.needsPermission)
            this.setState({
              loading: false,
              songError: t("play.local_not_loaded"),
              localReconnectSources: locked,
            })
            return
          }
        }

        let buffer = await readLocalEntryBuffer(entry)
        if (this.unmounted || requestId !== this.loadRequestId) return

        let parsed = parseMidiFile(buffer)
        let startBpm = parsed.metadata?.bpm || 120
        let subtitle = [entry.sourceName, entry.folder].filter(Boolean).join(" / ")

        recordRecentMidi({
          key: `local:${entry.id}`,
          source: "local",
          url: `/play-along/local/${encodeURIComponent(entry.id)}`,
          title: entry.title,
          subtitle,
        })

        setTitle(`${entry.title} — ${t("nav.play_along")}`)

        this.setState({
          songModel: { title: entry.title },
          externalMeta: {
            source: "local",
            title: entry.title,
            subtitle,
            fileName: entry.fileName,
          },
        })

        this.setSong(parsed, { resetPosition: true, bpm: startBpm })
      }
    } catch (err) {
      if (this.unmounted || requestId !== this.loadRequestId) return
      if (err && err.name === "AbortError") return
      this.setState({
        loading: false,
        songError: err?.message || t("play.fetch_failed"),
      })
    }
  }

  async handleReconnectLocalSource(sourceId) {
    try {
      await reconnectLocalDirectory(sourceId)
      if (!this.unmounted) {
        this.loadExternalMidi()
      }
    } catch (err) {
      if (!this.unmounted) {
        this.setState({
          songError: err?.message || t("songs.local_scan_failed"),
        })
      }
    }
  }

  handleNextReadingPiece() {
    let meta = this.state.externalMeta
    if (!meta || meta.source !== "reading" || !meta.catalogSongs) {
      return
    }
    let sameGrade = meta.catalogSongs.filter(s => s.gradeBand === meta.gradeBand)
    let picked = pickRandomSong(sameGrade.length ? sameGrade : meta.catalogSongs, meta.catalogSong?.id)
    if (picked && this.props.navigate) {
      this.props.navigate(`/play-along/reading/${encodeURIComponent(picked.id)}`)
    }
  }

  setSong(song, opts = {}) {
    let resetPosition = !!opts.resetPosition
    let targetBeat = resetPosition ? 0 : (this.currentBeat || 0)
    let nextBpm = opts.bpm != null ? opts.bpm : this.state.bpm

    if (this.state.songTimer) {
      this.state.songTimer.reset()
    }

    this.noteTrackMap = buildNoteTrackMap(song)
    this.soundingNotes = new Set()
    this.pausedOnMiss = false
    this.lastCountInNum = null

    let timer = new SongTimer({
      onUpdate: this.updateBeat.bind(this),
      onNoteStart: this.onNoteStart.bind(this),
      onNoteStop: this.onNoteStop.bind(this),
      song,
    })
    timer.setBpm(nextBpm)

    let nextState = {
      loading: false,
      songError: null,
      countIn: null,
      song,
      bpm: nextBpm,
      defaultBpm: resetPosition ? nextBpm : this.state.defaultBpm,
      loopLeft: 0,
      loopRight: song.getStopInBeats(),
      songTimer: timer,
    }

    if (resetPosition) {
      this.resetHitNotes()
      this.resetEvaluationState()
      this.trackRefs = []
      nextState.trackModes = {}
      nextState.heldNotes = {}
      nextState.heldSongNotes = {}
      nextState.feedback = null
      nextState.feedbackIsLoop = false
      nextState.liveNoteResults = null
    }

    this.setState(nextState, () => {
      this.state.songTimer.beat = targetBeat
      this.updateBeat(targetBeat)
    })
  }

  onNoteStart(note) {
    let noteStart = note.getStart()
    if (noteStart >= this.state.loopRight || noteStart < this.state.loopLeft) {
      return
    }

    let trackIdx = this.noteTrackMap.get(note)
    let mode = getTrackMode(this.state.trackModes, trackIdx)

    if (shouldPlayTrackAudio(mode, this.state.playNotes) && this.props.midiOutput) {
      this.soundingNotes.add(note)
      this.props.midiOutput.noteOn(parseNote(note.note), 100)
    }

    if (this.state.enablePauseOnMiss && isTrackChecked(mode)) {
      let currentSong = this.state.song
      if (!this.hitNotes.has(note)) {
        window.setTimeout(() => {
          if (this.unmounted || this.state.song !== currentSong) {
            return
          }

          if (!this.state.songTimer || !this.state.songTimer.running) {
            return
          }

          let latestMode = getTrackMode(this.state.trackModes, trackIdx)
          if (!isTrackChecked(latestMode)) {
            return
          }

          if (this.hitNotes.has(note)) {
            return
          }

          if (noteStart > this.currentBeat) {
            return
          }

          this.pausedOnMiss = true
          this.state.songTimer.pause()
          this.state.songTimer.seek(noteStart)
          this.forceUpdate()
        }, 100)
      }
    }
  }

  onNoteStop(note) {
    if (this.soundingNotes.has(note)) {
      this.soundingNotes.delete(note)
      if (this.props.midiOutput) {
        this.props.midiOutput.noteOff(parseNote(note.note), 100)
      }
    }
  }

  componentDidMount() {
    setTitle(t("nav.play_along"))
    document.addEventListener("click", this.releaseFocus)
    this.updateBeat(0)
    if (this.props.midiSource) {
      this.loadExternalMidi()
    } else if (!this.props.newSong) {
      this.loadSong()
    }

    dispatch(this, {
      setMinChordSpacing: (e, value) => {
        this.setState({ chordMinSpacing: value }, () => this.refreshSong())
      },
      setAutochordsRate: (e, value) => {
        this.setState({ autochordsRate: value }, () => this.refreshSong())
      },
      setAutochords: (e, autoChordType) => {
        this.setState({ autoChordType }, () => this.refreshSong())
      },
    })
  }

  componentWillUnmount() {
    this.unmounted = true
    document.removeEventListener("click", this.releaseFocus)
    this.cancelPendingLoad()
    if (this.state.songTimer) {
      this.state.songTimer.reset()
    }
  }

  // Clicking a button/checkbox shouldn't steal Space from Play/Pause
  releaseFocus(event) {
    let isMouse = event.detail > 0
    if (isMouse && document.activeElement?.matches("button, input[type=checkbox]")) {
      document.activeElement.blur()
    }
  }

  componentDidUpdate(prevProps, prevState) {
    if (prevProps.midiOutput !== this.props.midiOutput) {
      this.setState({
        metronome: this.props.midiOutput ? this.props.midiOutput.getMetronome() : null,
      })
    }

    if (prevState.bpm !== this.state.bpm) {
      if (this.state.songTimer) {
        this.state.songTimer.setBpm(this.state.bpm)
      }
      if (this.recorder) {
        this.recorder.setBpm(this.state.bpm)
      }
    }

    if (
      (prevState.loopLeft !== this.state.loopLeft ||
        prevState.loopRight !== this.state.loopRight) &&
      this.state.song &&
      this.state.songTimer?.running &&
      this.recorder
    ) {
      this.runPracticeNotes = collectPracticeNotes(
        this.state.song,
        this.state.trackModes,
        this.recorder.startBeat,
        this.state.loopRight
      )
    }

    if (
      prevState.notationMode !== this.state.notationMode ||
      prevState.viewMode !== this.state.viewMode ||
      prevState.fullWidth !== this.state.fullWidth ||
      prevState.playNotes !== this.state.playNotes ||
      prevState.loopEnabled !== this.state.loopEnabled ||
      prevState.metronomeEnabled !== this.state.metronomeEnabled ||
      prevState.metronomeVolume !== this.state.metronomeVolume ||
      prevState.countInEnabled !== this.state.countInEnabled ||
      prevState.keyboardOpen !== this.state.keyboardOpen
    ) {
      savePlayAlongSettings(this.state)
    }

    if (
      prevState.viewMode !== this.state.viewMode ||
      prevState.pixelsPerBeat !== this.state.pixelsPerBeat ||
      prevState.notationMode !== this.state.notationMode
    ) {
      this.syncTrackPositions()
    }

    if (this.props.midiSource) {
      let prevParams = prevProps.params || {}
      let curParams = this.props.params || {}
      if (
        prevProps.midiSource !== this.props.midiSource ||
        prevParams.song_id !== curParams.song_id ||
        prevParams.level !== curParams.level ||
        prevParams.entry_id !== curParams.entry_id
      ) {
        this.loadExternalMidi()
      }
    }

    if (prevState.currentSongCode !== this.state.currentSongCode) {
      this.refreshSong()
    }
  }

  getBeatsPerMeasure() {
    return getCountInBeats(this.state.song?.metadata?.beatsPerMeasure)
  }

  syncTrackPositions() {
    if (!this.trackRefs) return
    let timer = this.state.songTimer
    let countInTargetBeat = timer && timer.isCountingIn() ? timer.countInTargetBeat : null
    let beat = this.currentBeat || 0

    this.trackRefs.forEach(r => {
      if (r && r.current && r.current.setBeat) {
        r.current.setBeat(beat, { countInTargetBeat })
      }
    })
  }

  updateBeat(beat) {
    let timer = this.state.songTimer
    let countingIn = Boolean(timer && timer.isCountingIn())
    let countInTargetBeat = countingIn ? timer.countInTargetBeat : null
    let beatsPerMeasure = this.getBeatsPerMeasure()

    if (this.state.song && timer && timer.running && !countingIn) {
      if (this.recorder) {
        this.recorder.advanceBeat(beat)
      }

      if (this.liveEvaluationActive && this.runPracticeNotes?.length) {
        let newlyMissed = collectNewlyMissedNotes(
          this.runPracticeNotes,
          this.liveNoteResultsMap,
          beat,
          this.state.bpm
        )
        if (newlyMissed.length) {
          let nextLive = { ...this.liveNoteResultsMap }
          for (let note of newlyMissed) {
            nextLive[note.uid] = { result: "missed" }
          }
          this.liveNoteResultsMap = nextLive
          this.setState({ liveNoteResults: nextLive })
        }
      }

      let finishBeat = this.state.loopRight + getFinishGraceBeats(this.state.bpm)
      if (beat >= finishBeat) {
        if (this.state.loopEnabled) {
          this.finalizeEvaluation({
            endBeat: this.state.loopRight,
            isLoop: true,
            keepLive: true,
          })
          this.resetHitNotes()
          this.startEvaluationRun(this.state.loopLeft, { clearFeedback: false })
          timer.seek(this.state.loopLeft)
          return
        }

        // Full song finished: auto-stop cleanly and show evaluation summary
        this.lastCountInNum = null
        timer.pause()
        timer.beat = this.state.loopRight
        this.currentBeat = this.state.loopRight
        this.syncTrackPositions()
        if (this.currentBeatFieldRef.current) {
          this.currentBeatFieldRef.current.setDisplayValue(this.state.loopRight)
        }
        if (this.state.countIn !== null) {
          this.setState({ countIn: null })
        }
        this.finalizeEvaluation({
          endBeat: this.state.loopRight,
          isLoop: false,
        })
        this.forceUpdate()
        return
      }
    }

    if (this.trackRefs) {
      this.trackRefs.forEach(r => {
        if (r && r.current && r.current.setBeat) {
          r.current.setBeat(beat, { countInTargetBeat })
        }
      })
    }

    let volumeFraction = (this.state.metronomeVolume || 0) / 100

    if (countingIn) {
      let countInNum = computeCountInDisplay(beat, countInTargetBeat, beatsPerMeasure)
      if (countInNum !== this.lastCountInNum) {
        this.lastCountInNum = countInNum
        if (this.state.countIn !== countInNum) {
          this.setState({ countIn: countInNum })
        }
        if (this.state.metronome && volumeFraction > 0) {
          if (countInNum === 1) {
            this.state.metronome.tick(volumeFraction)
          } else {
            this.state.metronome.tock(volumeFraction)
          }
        }
      }
    } else {
      if (this.lastCountInNum !== null || this.state.countIn !== null) {
        this.lastCountInNum = null
        if (this.state.countIn !== null) {
          this.setState({ countIn: null })
        }
      }

      if (
        timer &&
        timer.running &&
        beat < this.state.loopRight &&
        this.state.metronomeEnabled &&
        this.state.metronome &&
        volumeFraction > 0 &&
        "currentBeat" in this
      ) {
        let mm = this.state.metronomeMultiplier || 1
        if (Math.floor(this.currentBeat * mm) < Math.floor(beat * mm)) {
          let m = Math.floor(beat * mm)
          if (m % beatsPerMeasure === 0) {
            this.state.metronome.tick(volumeFraction)
          } else {
            this.state.metronome.tock(volumeFraction)
          }
        }
      }
    }

    this.currentBeat = beat

    if (this.currentBeatFieldRef.current) {
      let displayBeat = countingIn ? countInTargetBeat : beat
      this.currentBeatFieldRef.current.setDisplayValue(displayBeat)
    }
  }

  getTrackRef(idx) {
    if (!this.trackRefs) {
      this.trackRefs = []
    }

    if (!this.trackRefs[idx]) {
      this.trackRefs[idx] = React.createRef()
    }

    return this.trackRefs[idx]
  }

  getTrackTitle(track, idx) {
    if (track.trackName) {
      return track.trackName
    }
    if (track.hand === "right") {
      return t("play.right_hand")
    }
    if (track.hand === "left") {
      return t("play.left_hand")
    }
    return t("play.track", { number: idx + 1 })
  }

  togglePlay() {
    let timer = this.state.songTimer
    if (!timer) { return }

    this.pausedOnMiss = false

    if (timer.running) {
      this.lastCountInNum = null
      let wasCountingIn = timer.isCountingIn()
      timer.pause()
      if (!wasCountingIn && this.recorder && this.recorder.hits.length > 0) {
        let partialEnd = Math.min(
          this.state.loopRight,
          Math.max(this.recorder.startBeat + 0.25, this.recorder.maxBeat + 0.1)
        )
        this.finalizeEvaluation({ endBeat: partialEnd, isLoop: false })
      } else {
        this.liveNoteResultsMap = {}
        this.setState({ liveNoteResults: null })
      }
      if (this.state.countIn !== null) {
        this.setState({ countIn: null })
      }
    } else {
      this.resetHitNotes()
      let countInBeats = this.state.countInEnabled ? this.getBeatsPerMeasure() : 0
      let startBeat = timer.beat
      if (startBeat < this.state.loopLeft || startBeat >= this.state.loopRight - 0.05) {
        startBeat = this.state.loopLeft || 0
      }
      this.lastCountInNum = null
      if (countInBeats === 0 && timer.beat !== startBeat) {
        timer.seek(startBeat)
      }
      this.startEvaluationRun(startBeat, { clearFeedback: true })
      timer.start(this.state.bpm, {
        countInBeats,
        targetBeat: startBeat,
      })
    }

    this.forceUpdate()
  }

  // goes back to the beginning if it's stopped already
  stopOrRewind() {
    let timer = this.state.songTimer
    if (!timer) { return }

    this.pausedOnMiss = false
    this.lastCountInNum = null

    if (timer.running) {
      let wasCountingIn = timer.isCountingIn()
      timer.pause()
      if (!wasCountingIn && this.recorder && this.recorder.hits.length > 0) {
        let partialEnd = Math.min(
          this.state.loopRight,
          Math.max(this.recorder.startBeat + 0.25, this.recorder.maxBeat + 0.1)
        )
        this.finalizeEvaluation({ endBeat: partialEnd, isLoop: false })
      } else {
        this.liveNoteResultsMap = {}
        this.setState({ liveNoteResults: null })
      }
    } else {
      this.resetEvaluationState()
      this.setState({
        feedback: null,
        feedbackIsLoop: false,
        liveNoteResults: null,
      })
      timer.reset(this.state.loopLeft || 0)
    }

    if (this.state.countIn !== null) {
      this.setState({ countIn: null })
    }
    this.forceUpdate()
  }

  pressNote(note) {
    if (!this.state.song) return

    if (this.songEditorRef.current) {
      this.songEditorRef.current.pressNote(note)
      return
    }

    let timer = this.state.songTimer
    let inCountInGrace =
      Boolean(timer && timer.running && timer.isCountingIn()) &&
      timer.countInTargetBeat - this.currentBeat <= COUNT_IN_GRACE_BEATS

    // Playing keys while stopped (or early during count-in) highlights the keyboard without
    // auto-starting, except resuming when paused by enablePauseOnMiss or catching a slightly
    // early downbeat at the tail end of count-in.
    if (
      !timer ||
      (!timer.running && !this.pausedOnMiss) ||
      (timer.isCountingIn() && !inCountInGrace)
    ) {
      let heldNotes = { ...this.state.heldNotes, [note]: {} }
      this.setState({ heldNotes })
      return
    }

    if (this.pausedOnMiss) {
      let songNote = matchPracticeTrackNote(
        this.state.song,
        this.state.trackModes,
        note,
        this.currentBeat,
        this.state.loopRight,
        this.state.loopLeft
      )
      let heldNotes = { ...this.state.heldNotes, [note]: { songNote } }
      let heldSongNotes = this.state.heldSongNotes
      let nextState = { heldNotes, heldSongNotes }

      if (songNote && Math.abs(songNote.start - this.currentBeat) < 0.75) {
        this.hitNotes.add(songNote)
        this.stats.hitNotes([songNote.note])
        if (this.recorder) {
          let hit = this.recorder.press(note, this.currentBeat)
          if (hit) {
            this.liveEvaluationActive = true
            let liveMatch = evaluateLiveHit(
              this.runPracticeNotes,
              this.liveNoteResultsMap,
              hit,
              this.state.bpm
            )
            if (liveMatch) {
              this.liveNoteResultsMap = {
                ...this.liveNoteResultsMap,
                [liveMatch.note.uid]: liveMatch.entry,
              }
              nextState.liveNoteResults = this.liveNoteResultsMap
            }
          }
        }
        nextState.heldSongNotes = { ...heldSongNotes, [songNote.id]: songNote }
        this.pausedOnMiss = false
        timer.start(this.state.bpm)
      }

      this.setState(nextState)
      return
    }

    let matchedSongNote = null
    let liveResultsUpdated = false

    if (this.recorder) {
      let hit = this.recorder.press(note, this.currentBeat)
      if (hit) {
        this.liveEvaluationActive = true
        let liveMatch = evaluateLiveHit(
          this.runPracticeNotes,
          this.liveNoteResultsMap,
          hit,
          this.state.bpm
        )
        if (liveMatch) {
          this.liveNoteResultsMap = {
            ...this.liveNoteResultsMap,
            [liveMatch.note.uid]: liveMatch.entry,
          }
          liveResultsUpdated = true

          if (liveMatch.entry.result !== "wrong") {
            matchedSongNote = liveMatch.note
            this.hitNotes.add(liveMatch.note)
            this.stats.hitNotes([liveMatch.note.note])
          } else {
            this.stats.missNotes([liveMatch.note.note])
          }
        } else {
          this.stats.missNotes([])
        }
      }
    }

    let heldNotes = { ...this.state.heldNotes, [note]: { songNote: matchedSongNote } }
    let heldSongNotes = this.state.heldSongNotes

    if (matchedSongNote) {
      heldSongNotes = { ...heldSongNotes, [matchedSongNote.id]: matchedSongNote }
    }

    let nextState = { heldNotes, heldSongNotes }
    if (liveResultsUpdated) {
      nextState.liveNoteResults = this.liveNoteResultsMap
    }

    this.setState(nextState)
  }

  releaseNote(note) {
    if (this.recorder && this.state.songTimer?.running) {
      this.recorder.release(note, this.currentBeat)
    }

    let held = this.state.heldNotes[note]
    if (!held) return

    let heldNotes = { ...this.state.heldNotes }
    delete heldNotes[note]

    let heldSongNotes = this.state.heldSongNotes
    if (held.songNote) {
      heldSongNotes = { ...heldSongNotes }
      delete heldSongNotes[held.songNote.id]
    }

    this.setState({ heldNotes, heldSongNotes })
  }

  onMidiMessage(message) {
    this.midiInput.onMidiMessage(message)
  }

  renderTracks() {
    if (!this.state.song) {
      return null
    }

    let keySignature = KeySignature.forCount(0)
    if (this.state.song.metadata) {
      keySignature = KeySignature.forCount(this.state.song.metadata.keySignature)
    }

    let tracks = getActiveTracks(this.state.song)
    let visibleEntries = []
    let accompanyCount = 0

    tracks.forEach((track, idx) => {
      let mode = getTrackMode(this.state.trackModes, idx)
      if (mode === "accompany") {
        accompanyCount += 1
      }
      if (!isTrackVisible(mode)) {
        return
      }
      let staff = track.fittingStaff()
      let staffType = STAVES.find(s => s.name == staff)
      if (!staffType) {
        return
      }
      visibleEntries.push({ track, idx, staffType })
    })

    if (!visibleEntries.length) {
      return (
        <div className={styles.empty_tracks}>
          {accompanyCount > 0 ? t("play.all_tracks_accompany") : t("play.no_tracks")}
        </div>
      )
    }

    let showTrackLabels = visibleEntries.length > 1
    let activeNoteResults = this.state.songTimer?.running
      ? this.state.liveNoteResults
      : this.state.feedback?.noteResults || null

    return (
      <Draggable
        className={styles.draggable}
        onDrag={dx => {
          if (!this.state.songTimer) return
          this.pausedOnMiss = false
          this.state.songTimer.scrub(-dx / this.state.pixelsPerBeat)
          if (this.state.songTimer.running) {
            this.startEvaluationRun(this.state.songTimer.beat, { clearFeedback: false })
          }
        }}
      >
        {visibleEntries.map(({ track, idx, staffType }) => {
          let staffProps = {
            ref: this.getTrackRef(idx),
            key: `track-${idx}`,
            metadata: this.state.song.metadata,
            notes: track,
            heldNotes: this.state.heldSongNotes,
            noteResults: activeNoteResults,
            keySignature,
            pixelsPerBeat: this.state.pixelsPerBeat,
            notationMode: this.state.notationMode,
            viewMode: this.state.viewMode,
            children: this.state.viewMode === "scroll" ? TimeBar : null,
            loopLeft: this.state.loopLeft,
            loopRight: this.state.loopRight,
          }

          return (
            <div key={`track-wrap-${idx}`} className={styles.track_staff_block}>
              {showTrackLabels ? (
                <div className={styles.track_staff_label}>
                  {this.getTrackTitle(track, idx)}
                </div>
              ) : null}
              {staffType.render.call(this, staffProps)}
            </div>
          )
        })}
      </Draggable>
    )
  }

  renderHeader() {
    const source = this.props.midiSource
    const meta = this.state.externalMeta
    const backUrl = source === "reading"
      ? "/play-along/reading"
      : source === "local"
        ? "/play-along/local"
        : "/play-along/online"

    return (
      <div className={styles.page_header}>
        <div className={styles.header_top_row}>
          <div className={styles.header_actions_left}>
            <button
              type="button"
              onClick={this.toggleSettings}
              className="settings_toggle"
            >
              {t("practice.configure")}
            </button>

            {source ? (
              <Link to={backUrl} className={styles.back_link}>
                ← {t("play.back_to_library")}
              </Link>
            ) : (
              <button
                type="button"
                className="outline"
                onClick={() => this.setState({ enableEditor: !this.state.enableEditor })}
              >
                {t("play.editor")}
              </button>
            )}
          </div>

          {meta?.source === "reading" ? (
            <button
              type="button"
              className={classNames("outline", styles.next_reading_button)}
              onClick={() => this.handleNextReadingPiece()}
            >
              <IconShuffle width={14} />
              {t("play.next_reading_piece")}
            </button>
          ) : null}
        </div>

        {meta ? (
          <div className={styles.header_meta_block}>
            <div className={styles.external_title_row}>
              <h2>{meta.title}</h2>
              {meta.gradeBand != null ? (
                <span className={styles.header_grade_badge}>
                  {formatGradeLabel(meta.gradeBand)}
                </span>
              ) : null}
              {meta.key ? <span className={styles.header_meta_tag}>{meta.key}</span> : null}
              {meta.timeSignature ? <span className={styles.header_meta_tag}>{meta.timeSignature}</span> : null}
            </div>

            {meta.composer ? (
              <div className={styles.external_subtitle}>{meta.composer}</div>
            ) : meta.subtitle ? (
              <div className={styles.external_subtitle}>{meta.subtitle}</div>
            ) : null}

            {meta.source === "online" && meta.catalogSong?.levels?.length > 1 ? (
              <div className={styles.level_switcher}>
                <span className={styles.level_switcher_label}>{t("play.difficulty_level")}</span>
                {meta.catalogSong.levels.map(lvl => {
                  let active = meta.activeLevel?.level === lvl.level
                  return (
                    <Link
                      key={lvl.level}
                      to={`/play-along/online/${encodeURIComponent(meta.catalogSong.id)}/${lvl.level}`}
                      className={classNames(styles.level_switch_pill, {
                        [styles.active]: active,
                      })}
                    >
                      {lvl.level}. {formatLevelShortLabel(lvl)}
                    </Link>
                  )
                })}
              </div>
            ) : null}

            {meta.license || meta.attribution ? (
              <div className={styles.attribution_bar}>
                {meta.license ? <span>{meta.license}</span> : null}
                {meta.attribution ? <span> · {meta.attribution}</span> : null}
                {meta.sourceUrl ? (
                  <>
                    {" · "}
                    <a href={meta.sourceUrl} target="_blank" rel="noreferrer">
                      {t("play.source_link")}
                    </a>
                  </>
                ) : null}
              </div>
            ) : null}
          </div>
        ) : this.state.songModel ? (
          <div className={styles.header_meta_block}>
            <div className={styles.external_title_row}>
              <h2>{this.state.songModel.title}</h2>
            </div>
          </div>
        ) : null}
      </div>
    )
  }

  renderSongTrackTools() {
    let tracks = getActiveTracks(this.state.song)
    if (tracks.length <= 1) {
      return null
    }

    return (
      <div className={styles.song_tracks_bar}>
        <div className={styles.bulk_track_controls}>
          <span className={styles.bulk_label}>{t("play.tracks_all")}:</span>
          <div className={styles.role_segmented}>
            {TRACK_MODES.map(role => {
              let allInRole = areAllTracksInMode(this.state.trackModes, tracks.length, role)
              return (
                <button
                  key={`bulk-${role}`}
                  type="button"
                  title={t(`play.track_bulk_title.${role}`)}
                  className={classNames(styles.role_btn, styles[`role_${role}`], {
                    [styles.active]: allInRole,
                  })}
                  onClick={() => this.handleBulkTrackMode(role)}
                >
                  {t(`play.track_mode.${role}`)}
                </button>
              )
            })}
          </div>
        </div>

        <ul className={styles.song_tracks}>
          {tracks.map((track, idx) => {
            let title = this.getTrackTitle(track, idx)
            let mode = getTrackMode(this.state.trackModes, idx)

            return (
              <li key={idx} className={styles.track_chip}>
                <span className={styles.track_name} title={title}>{title}</span>
                <div className={styles.role_segmented} role="group" aria-label={title}>
                  {TRACK_MODES.map(role => (
                    <button
                      key={role}
                      type="button"
                      className={classNames(styles.role_btn, styles[`role_${role}`], {
                        [styles.active]: mode === role,
                      })}
                      onClick={() => this.setSingleTrackMode(idx, role)}
                    >
                      {t(`play.track_mode.${role}`)}
                    </button>
                  ))}
                </div>
              </li>
            )
          })}
        </ul>
      </div>
    )
  }

  renderSettings() {
    if (!this.state.settingsPanelOpen) {
      return null
    }

    let songStop = this.state.song ? this.state.song.getStopInBeats() : 0

    return (
      <CSSTransition classNames="slide_right" timeout={{ enter: 200, exit: 100 }}>
        <PlayAlongSettingsPanel
          close={this.toggleSettings}
          isExternalMidi={Boolean(this.props.midiSource)}
          notationMode={this.state.notationMode}
          setNotationMode={this.getSetter("notationMode")}
          viewMode={this.state.viewMode}
          setViewMode={this.getSetter("viewMode")}
          fullWidth={this.state.fullWidth}
          setFullWidth={this.getSetter("fullWidth")}
          pixelsPerBeat={this.state.pixelsPerBeat}
          setPixelsPerBeat={this.getSetter("pixelsPerBeat")}
          playNotes={this.state.playNotes}
          setPlayNotes={this.setPlayNotes}
          enablePauseOnMiss={this.state.enablePauseOnMiss}
          setEnablePauseOnMiss={this.getSetter("enablePauseOnMiss")}
          loopEnabled={this.state.loopEnabled}
          setLoopEnabled={this.getSetter("loopEnabled")}
          loopLeft={this.state.loopLeft}
          loopRight={this.state.loopRight}
          songStop={songStop}
          setLoopLeft={this.getSetter("loopLeft")}
          setLoopRight={this.getSetter("loopRight")}
          metronomeEnabled={this.state.metronomeEnabled}
          setMetronomeEnabled={this.getSetter("metronomeEnabled")}
          countInEnabled={this.state.countInEnabled}
          setCountInEnabled={this.getSetter("countInEnabled")}
          metronomeVolume={this.state.metronomeVolume}
          setMetronomeVolume={this.getSetter("metronomeVolume")}
          metronomeMultiplier={this.state.metronomeMultiplier}
          setMetronomeMultiplier={this.getSetter("metronomeMultiplier")}
          showComputerKeys={this.state.showComputerKeys}
          setShowComputerKeys={this.setShowComputerKeys}
          autoChordType={this.state.autoChordType}
          chordMinSpacing={this.state.chordMinSpacing}
          autochordsRate={this.state.autochordsRate}
        />
      </CSSTransition>
    )
  }

  renderKeyboard() {
    return (
      <Keyboard
        lower={"C4"}
        upper={"C7"}
        midiOutput={this.props.midiOutput}
        heldNotes={this.state.heldNotes}
        showComputerKeys={this.state.showComputerKeys}
        onKeyDown={this.pressNote}
        onKeyUp={this.releaseNote}
      />
    )
  }

  renderEditor() {
    return (
      <SongEditor
        parserParams={this.songParserParams()}
        ref={this.songEditorRef}
        songNotes={this.state.song}
        song={this.state.songModel}
        code={this.state.currentSongCode}
        onCode={code => this.setState({ currentSongCode: code })}
      />
    )
  }

  renderTransportControls() {
    let stop = this.state.song ? this.state.song.getStopInBeats() : 0
    let isRunning = Boolean(this.state.songTimer && this.state.songTimer.running)

    return (
      <div className={styles.transport_controls}>
        {this.state.songTimer ? (
          <button
            type="button"
            className={styles.rewind_btn}
            title={t("play.rewind")}
            onClick={() => this.stopOrRewind()}
          >
            <IconRewind width={15} />
          </button>
        ) : null}

        {this.state.songTimer ? (
          <button
            className={styles.play_pause}
            type="button"
            onClick={() => this.togglePlay()}
          >
            {isRunning ? t("play.pause") : t("play.play")}
          </button>
        ) : null}

        <PositionField
          ref={this.currentBeatFieldRef}
          min={0}
          max={stop}
          resetValue={0}
          value={this.currentBeat || 0}
          onUpdate={this.seekBpm}
          title={t("play.position")}
        />

        <button
          type="button"
          className={classNames(styles.quick_toggle_btn, {
            [styles.active]: this.state.metronomeEnabled,
            outline: !this.state.metronomeEnabled,
          })}
          aria-pressed={this.state.metronomeEnabled}
          title={t("play.metronome_enabled")}
          onClick={() => this.setState(s => ({ metronomeEnabled: !s.metronomeEnabled }))}
        >
          {t("play.metronome")}
        </button>

        <button
          type="button"
          className={classNames(styles.quick_toggle_btn, {
            [styles.active]: this.state.loopEnabled,
            outline: !this.state.loopEnabled,
          })}
          aria-pressed={this.state.loopEnabled}
          title={t("play.loop_enabled")}
          onClick={() => this.setState(s => ({ loopEnabled: !s.loopEnabled }))}
        >
          {t("play.loop")}
        </button>

        <button
          type="button"
          className={classNames(styles.quick_toggle_btn, {
            [styles.active]: this.state.playNotes,
            outline: !this.state.playNotes,
          })}
          aria-pressed={this.state.playNotes}
          title={t("play.play_practice_tracks_hint")}
          onClick={() => this.setPlayNotes(!this.state.playNotes)}
        >
          {this.state.playNotes
            ? t("play.practice_audio_on")
            : t("play.practice_audio_off")}
        </button>

        <div className={styles.spacer}></div>

        <span
          className={classNames(sliderStyles.slider_input, styles.transport_slider)}
          title={t("play.bpm")}
          onDoubleClick={() => this.setState({ bpm: this.state.defaultBpm })}
        >
          <span className={sliderStyles.slider_label}>BPM</span>
          <Slider
            min={10}
            max={300}
            defaultValue={this.state.defaultBpm}
            onChange={this.getSetter("bpm")}
            value={+this.state.bpm}
          />
          <span className={sliderStyles.slider_value}>{this.state.bpm}</span>
        </span>
      </div>
    )
  }

  renderFeedbackBar() {
    let feedback = this.state.feedback
    if (!feedback) {
      return null
    }

    return (
      <div
        className={classNames(styles.feedback_bar, {
          [styles.feedback_perfect]: feedback.isPerfect,
        })}
        role="status"
        aria-live="polite"
      >
        <span className={styles.feedback_accuracy}>
          {t("play.feedback_accuracy", { percent: feedback.accuracy })}
        </span>

        {feedback.isPerfect ? (
          <span className={styles.feedback_perfect_tag}>
            {t("play.feedback_perfect")}
          </span>
        ) : null}

        {this.state.feedbackIsLoop ? (
          <span className={styles.feedback_loop_tag}>
            {t("play.feedback_loop_pass")}
          </span>
        ) : null}

        <div className={styles.feedback_summary}>
          <RhythmFeedback feedback={feedback} />
        </div>

        <div className={styles.feedback_actions}>
          <button
            type="button"
            className={classNames("outline", styles.feedback_again_btn)}
            onClick={this.handleReplayRun}
          >
            {t("play.feedback_again")}
          </button>
          <button
            type="button"
            className={styles.feedback_clear_btn}
            title={t("play.feedback_clear")}
            aria-label={t("play.feedback_clear")}
            onClick={this.clearFeedback}
          >
            ×
          </button>
        </div>
      </div>
    )
  }

  render() {
    let songError = null
    if (this.state.songError) {
      songError = (
        <div className={styles.song_error}>
          <div>
            <strong>{t("play.load_error")} </strong>
            {this.state.songError}
            {this.state.localReconnectSources?.length ? (
              <div className={styles.reconnect_actions}>
                {this.state.localReconnectSources.map(src => (
                  <button
                    key={src.id}
                    type="button"
                    onClick={() => this.handleReconnectLocalSource(src.id)}
                  >
                    {t("songs.local_unlock")}: {src.name}
                  </button>
                ))}
              </div>
            ) : null}
          </div>
        </div>
      )
    }

    let renderedTracks = this.renderTracks()
    let isEditorShown = !this.props.midiSource && this.state.enableEditor
    let showKeyboard = !isEditorShown && this.state.keyboardOpen

    return (
      <div
        className={classNames(styles.play_along_page, {
          [styles.has_song]: Boolean(renderedTracks),
          [styles.full_width]: this.state.fullWidth,
          settings_open: this.state.settingsPanelOpen,
          keyboard_open: showKeyboard,
        })}
      >
        <div className={styles.play_along_workspace}>
          <div className={styles.workspace_inner}>
            {this.renderHeader()}
            {this.renderSongTrackTools()}

            <div className={classNames(staffStyles.staff_wrapper, styles.staff_wrapper)}>
              {this.state.countIn != null ? (
                <div className={styles.count_in_overlay} role="status" aria-live="polite">
                  <span className={styles.count_in_number}>{this.state.countIn}</span>
                </div>
              ) : null}

              {this.state.loading && !renderedTracks ? (
                <div className={styles.loading_song}>{t("songs.loading")}</div>
              ) : null}

              {songError}
              {renderedTracks}
              {this.renderFeedbackBar()}
              {this.renderTransportControls()}
            </div>

            {isEditorShown ? this.renderEditor() : null}
          </div>
        </div>

        {showKeyboard ? this.renderKeyboard() : null}

        <TransitionGroup>
          {this.renderSettings()}
        </TransitionGroup>

        {!isEditorShown ? (
          <button
            type="button"
            onClick={this.toggleKeyboard}
            className={styles.keyboard_toggle}
          >
            {this.state.keyboardOpen ? t("practice.hide_keyboard") : t("practice.show_keyboard")}
          </button>
        ) : null}

        <Hotkeys keyMap={this.keyMap} />
      </div>
    )
  }

  midiOutputs() {
    if (!this.props.midi) return []
    return [...this.props.midi.outputs.values()]
  }
}

export const PlayAlongPageWithParams = React.forwardRef((props, ref) => {
  const params = useParams()
  const navigate = useNavigate()
  return <PlayAlongPage {...props} params={params} navigate={navigate} ref={ref} />
})
