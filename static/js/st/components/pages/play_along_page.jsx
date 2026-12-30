import * as React from "react"

import Keyboard from "st/components/keyboard"
import StaffSongNotes from "st/components/staff_song_notes"
import staffStyles from "st/components/staff.module.css"
import Slider from "st/components/slider"
import sliderStyles from "st/components/slider.module.css"
import PositionField from "st/components/position_field"
import Hotkeys from "st/components/hotkeys"
import Draggable from "st/components/draggable"
import styles from "./play_along_page.module.css"

import Lightbox from "st/components/lightbox"
import SongEditor from "st/components/song_editor"

import SongParser from "st/song_parser"
import SongTimer from "st/song_timer"
import {KeySignature, noteName, parseNote} from "st/music"
import {MidiInput} from "st/midi"

import {dispatch, trigger} from "st/events"
import {STAVES} from "st/data"
import NoteStats from "st/note_stats"

import {setTitle} from "st/globals"
import {t} from "st/i18n"
import classNames from "classnames"
import settingsPanelStyles from "st/components/settings_panel.module.css"

import {IconRewind, IconShuffle} from "st/components/icons"

import * as types from "prop-types"

import {AutoChords} from "st/auto_chords"
import {TransitionGroup, CSSTransition} from "react-transition-group"

import {getSession} from "st/app"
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
import {formatGradeLabel, formatLevelShortLabel} from "st/components/pages/songs"

import {Link, useNavigate, useParams} from "react-router-dom"

const TimeBar = <div className={staffStyles.time_bar}></div>
const EmptySong = []

class SettingsPanel extends React.Component {
  static propTypes = {
    autoChordType: types.number.isRequired,
  }

  constructor(props) {
    super(props)
    this.setMinChordSpacing = (value) => trigger(this, "setMinChordSpacing", value)
    this.setAutochordsRate = (value) => trigger(this, "setAutochordsRate", value)
  }

  render() {
    let chordMinSpacing = this.props.chordMinSpacing || 0
    let autochordsRate = this.props.autochordsRate || 1

    return <section className={settingsPanelStyles.settings_panel}>
      <div className={settingsPanelStyles.settings_header}>
        <h3>{t("common.settings")}</h3>
        <button onClick={this.props.close}>{t("common.close")}</button>
      </div>

      <section className={settingsPanelStyles.settings_group}>
        <h4>{t("play.autochords")}</h4>
        <label className={styles.settings_label}>
          <div className={styles.input_label}>{t("play.note_spacing")}</div>
          <div className={styles.slider_row}>
            <Slider
              min={-5}
              max={10}
              onChange={this.setMinChordSpacing}
              value={chordMinSpacing} />
            <span className={styles.current_value}>{chordMinSpacing}</span>
          </div>
        </label>

        <label className={styles.settings_label}>
          <div className={styles.input_label}>{t("play.multiplier")}</div>
          <div className={styles.slider_row}>
            <Slider
              min={1}
              max={4}
              onChange={this.setAutochordsRate}
              value={autochordsRate} />
            <span className={styles.current_value}>{autochordsRate}</span>
          </div>
        </label>

        {this.renderAutochords()}
      </section>
    </section>
  }

  renderAutochords() {
    return <div className={settingsPanelStyles.button_group}>
      {
        AutoChords.allGenerators.map((type, idx) => {
          let name = type.displayName

          return <button
            onClick={(e) => trigger(this, "setAutochords", idx)}
            className={classNames(settingsPanelStyles.toggle_option, {
              [settingsPanelStyles.active]: idx == this.props.autoChordType
            })}
            key={name}>
              {t(`autochords.${name}`)}
            </button>
        })
      }
    </div>
  }
}

export class PlayAlongPage extends React.Component {
  constructor(props) {
    super(props)

    this.songEditorRef = React.createRef()

    this.loadRequestId = 0
    this.loadAbortController = null

    this.state = {
      heldNotes: {}, // notes by name, for the keyboard
      heldSongNotes: {},
      bpm: 60,
      pixelsPerBeat: StaffSongNotes.defaultPixelsPerBeat,
      loopLeft: 0,
      loopRight: 0,
      playNotes: true,
      metronomeMultiplier: 1.0,
      autoChordType: 0,
      enableEditor: this.props.editorOpen || false,
      enablePauseOnMiss: false,
      enabledTracks: {},
      externalMeta: null,
      localReconnectSources: [],
      metronome: props.midiOutput ? props.midiOutput.getMetronome() : null
    }

    const session = getSession()
    this.stats = new NoteStats(session.currentUser)

    this.resetHitNotes()

    this.midiInput = new MidiInput({
      sustainPedalEnabled: true,
      noteOn: (note) => this.pressNote(note),
      noteOff: (note) => this.releaseNote(note)
    })

    this.pressNote = this.pressNote.bind(this)
    this.releaseNote = this.releaseNote.bind(this)
    this.seekBpm = (pos) => this.state.songTimer.seek(pos)

    this.keyMap = {
      " ": e => this.togglePlay(),
      "esc": e => this.stopOrRewind(),

      "left": e => {
        if (!this.state.songTimer) return
        this.state.songTimer.scrub(-1)
      },
      "right": e => {
        if (!this.state.songTimer) return
        this.state.songTimer.scrub(1)
      },
    }

    // see st/midi_buttons
    this.midiButtons = {
      play: () => this.togglePlay(),
      stop: () => this.stopOrRewind(),
      next: () => this.handleNextReadingPiece(),
    }
  }

  resetHitNotes() {
    this.hitNotes = new Set
  }

  getSetter(name) {
    if (!this.setters) {
      this.setters = {}
    }

    if (!this.setters[name]) {
      this.setters[name] = (val) => this.setState({ [name]: val })
    }

    return this.setters[name]
  }

  getToggler(name) {
    if (!this.setters) {
      this.setters = {}
    }

    if (!this.setters[name]) {
      this.setters[name] = (e) =>
        this.setState({ [name]: e.target.checked })
    }

    return this.setters[name]
  }

  songParserParams() {
    let autoChordIdx = this.state.autoChordType % AutoChords.allGenerators.length

    return {
      autoChords: AutoChords.allGenerators[autoChordIdx],
      autoChordsSettings: {
        chordMinSpacing: this.state.chordMinSpacing,
        rate: this.state.autochordsRate,
      }
    }
  }

  // re-render the song with new autochords
  refreshSong() {
    let code = this.state.currentSongCode
    try {
      let song = SongParser.load(code, this.songParserParams())
      this.setSong(song)
    } catch(e) {
      this.setState({
        songError: e.message
      })
      return
    }
  }

  loadSong() {
    if (this.state.loading) {
      return
    }

    this.setState({loading: true})
    let request = new XMLHttpRequest()

    let songId = this.props.params.song_id

    if (!songId) {
      console.error("no song id to load")
    }

    request.open("GET", `/songs/${songId}.json`)
    request.onload = (e) => {
      try {
        let res = JSON.parse(request.responseText)
        this.setState({
          songModel: res.song,
          currentSongCode: res.song.song,
        })

        this.stats.setTimerUrl(`/songs/${res.song.id}/stats.json`)
      } catch (e) {
        this.setState({
          songError: t("play.fetch_failed")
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

    this.setState({
      loading: true,
      songError: null,
      localReconnectSources: [],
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

    let timer = new SongTimer({
      onUpdate: this.updateBeat.bind(this),
      onNoteStart: this.onNoteStart.bind(this),
      onNoteStop: this.onNoteStop.bind(this),
      song
    })
    timer.setBpm(nextBpm)

    let nextState = {
      loading: false,
      songError: null,
      song,
      bpm: nextBpm,
      loopLeft: 0,
      loopRight: song.getStopInBeats(),
      songTimer: timer,
    }

    if (resetPosition) {
      this.resetHitNotes()
      this.trackRefs = []
      nextState.enabledTracks = {}
      nextState.heldNotes = {}
      nextState.heldSongNotes = {}
    }

    this.setState(nextState, () => {
      // restore our position in the song (temporary while we edit)
      this.state.songTimer.beat = targetBeat
      this.updateBeat(targetBeat)
    })
  }

  onNoteStart(note) {
    let noteStart = note.getStart()
    if (noteStart >= this.state.loopRight) {
      return
    }

    if (noteStart < this.state.loopLeft) {
      return
    }

    if (this.state.playNotes && this.props.midiOutput) {
      this.props.midiOutput.noteOn(parseNote(note.note), 100)
    }

    if (this.state.enablePauseOnMiss) {
      let currentSong = this.state.song
      if (!this.hitNotes.has(note)) {
        window.setTimeout(() => {
          if (this.state.song != currentSong) {
            return
          }

          if (!this.state.songTimer.running) {
            return
          }

          if (this.hitNotes.has(note)) {
            return
          }

          if (noteStart > this.currentBeat) {
            return
          }

          this.state.songTimer.pause()
          this.state.songTimer.seek(noteStart)
        }, 100)
      }
    }
  }

  onNoteStop(note) {
    if (this.state.playNotes && this.props.midiOutput) {
      this.props.midiOutput.noteOff(parseNote(note.note), 100)
    }
  }

  componentDidMount() {
    setTitle(t("nav.play_along"))
    this.updateBeat(0)
    if (this.props.midiSource) {
      this.loadExternalMidi()
    } else if (!this.props.newSong) {
      this.loadSong()
    }

    dispatch(this, {
      setMinChordSpacing: (e, value) => {
        this.setState({
          chordMinSpacing: value
        }, () => this.refreshSong())
      },
      setAutochordsRate: (e, value) => {
        this.setState(
          {autochordsRate: value},
          () => this.refreshSong()
        )
      },
      setAutochords: (e, t) => {
        this.setState(
          {autoChordType: t},
          () => this.refreshSong()
        )
      }
    })
  }

  componentWillUnmount() {
    this.unmounted = true
    this.cancelPendingLoad()
    if (this.state.songTimer) {
      this.state.songTimer.reset()
    }
  }

  componentWillReceiveProps(nextProps) {
    if (nextProps.midiOutput != this.props.midiOutput) {
      this.setState({
        metronome: nextProps.midiOutput ?
          nextProps.midiOutput.getMetronome() : null
      })
    }
  }

  componentDidUpdate(prevProps, prevState) {
    if (prevState.bpm != this.state.bpm) {
      if (this.state.songTimer) {
        this.state.songTimer.setBpm(this.state.bpm)
      }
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

    if (prevState.currentSongCode != this.state.currentSongCode) {
      this.refreshSong()
    }
  }

  updateBeat(beat) {
    if (this.state.song) {
      if (beat > this.state.loopRight) {
        this.resetHitNotes()
        this.state.songTimer.seek(this.state.loopLeft)
      }

      if (this.trackRefs) {
        this.trackRefs.forEach(r => {
          if (r.current) {
            r.current.setOffset(-beat * this.state.pixelsPerBeat + 100)
          }
        })
      }

      if (this.refs.staff) {
        // if the staff isn't on the page yet then it will render with correct
        // default?
        this.refs.staff.setOffset(-beat * this.state.pixelsPerBeat + 100)
      }
    }


    if (this.state.metronome) {
      let mm = this.state.metronomeMultiplier
      let beatsMeasure = 4
      if (this.state.song && this.state.song.metadata.beatsPerMeasure) {
        beatsMeasure = this.state.song.metadata.beatsPerMeasure
      }

      if ("currentBeat" in this) {
        if (Math.floor(this.currentBeat * mm) < Math.floor(beat * mm)) {
          let m = Math.floor(beat * mm)
          if (m % beatsMeasure == 0) {
            this.state.metronome.tick()
          } else {
            this.state.metronome.tock()
          }
        }
      }
    }

    this.currentBeat = beat
    if (this.refs.currentBeatField) {
      this.refs.currentBeatField.setState({ value: beat })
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

  renderTracks() {
    if (!this.state.song) {
      return null
    }

    let keySignature = KeySignature.forCount(0)

    if (this.state.song && this.state.song.metadata) {
      keySignature = KeySignature.forCount(this.state.song.metadata.keySignature)
    }

    let renderedTracks = this.state.song.tracks.filter(t => !!t).map((track, idx) => {
      let staff = track.fittingStaff()
      let staffType = STAVES.find(s => s.name == staff)

      if (!staffType) {
        return
      }

      if (this.state.enabledTracks[idx] == false) {
        return
      }

      let staffProps = {
        ref: this.getTrackRef(idx),
        key: `track-${idx}`,
        metadata: this.state.song.metadata,
        notes: track,
        heldNotes: this.state.heldSongNotes,
        keySignature,
        pixelsPerBeat: this.state.pixelsPerBeat,
        children: TimeBar,
        loopLeft: this.state.loopLeft,
        loopRight: this.state.loopRight,
      }

      return staffType.render.call(this, staffProps)
    })

    if (!renderedTracks.find(t => !!t)) {
      return <div className={styles.empty_tracks}>{t("play.no_tracks")}</div>
    }

    return <Draggable
      className={styles.draggable}
      onDrag={(dx, dy) => {
        this.state.songTimer.scrub(-dx / this.state.pixelsPerBeat)
      }}
    >
      {renderedTracks}
    </Draggable>
  }

  renderExternalHeader() {
    const source = this.props.midiSource
    if (!source) {
      return this.state.songModel ? <h2>{this.state.songModel.title}</h2> : null
    }

    const meta = this.state.externalMeta
    const backUrl = source === "reading"
      ? "/play-along/reading"
      : source === "local"
        ? "/play-along/local"
        : "/play-along/online"

    return <div className={styles.external_header}>
      <div className={styles.external_header_row}>
        <Link to={backUrl} className={styles.back_link}>
          ← {t("play.back_to_library")}
        </Link>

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
        <>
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
                return <Link
                  key={lvl.level}
                  to={`/play-along/online/${encodeURIComponent(meta.catalogSong.id)}/${lvl.level}`}
                  className={classNames(styles.level_switch_pill, {
                    [styles.active]: active,
                  })}
                >
                  {lvl.level}. {formatLevelShortLabel(lvl)}
                </Link>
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
        </>
      ) : null}
    </div>
  }

  render() {
    let keySignature = KeySignature.forCount(0)

    if (this.state.song && this.state.song.metadata) {
      keySignature = KeySignature.forCount(this.state.song.metadata.keySignature)
    }

    let songError = null

    if (this.state.songError) {
      songError = <div className={styles.song_error}>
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
    }

    let renderedTracks = this.renderTracks()

    return <div className={classNames(styles.play_along_page, { [styles.has_song]: !!renderedTracks })}>
      <TransitionGroup>
        {this.renderSettings()}
      </TransitionGroup>

      <div className={classNames(styles.play_along_workspace, { [styles.settings_open]: this.state.settingsPanelOpen })}>
        {this.renderExternalHeader()}
        {this.renderSongTrackTools()}
        <div className={classNames(staffStyles.staff_wrapper, styles.staff_wrapper)}>
          {this.state.loading && !renderedTracks ? (
            <div className={styles.loading_song}>{t("songs.loading")}</div>
          ) : null}
          {songError}
          {renderedTracks}
          {this.renderTransportControls()}
        </div>
        {!this.props.midiSource && this.state.enableEditor ? this.renderEditor() : this.renderKeyboard()}
      </div>
      <Hotkeys keyMap={this.keyMap} />
    </div>
  }

  renderSongTrackTools() {
    if (!this.state.song || !this.state.song.tracks) {
      return
    }

    let tracks = this.state.song.tracks.filter(t => !!t)

    if (tracks.length <= 1) {
      return
    }

    return <ul className={styles.song_tracks}>
      {tracks.map((track, idx) => {
        let title = t("play.track", { number: idx + 1 })
        if (track.trackName) {
          title = track.trackName
        } else if (track.hand === "right") {
          title = t("play.right_hand")
        } else if (track.hand === "left") {
          title = t("play.left_hand")
        }

        let trackEnabled = this.state.enabledTracks[idx]
        if (trackEnabled == undefined) {
          trackEnabled = true
        }

        return <li key={idx}>
          <label>
            <input checked={trackEnabled} type="checkbox" onChange={e => {
              this.setState({
                enabledTracks: Object.assign({}, this.state.enabledTracks, {
                  [idx]: e.target.checked
                })
              })
            }}/>
            {" "}
            {title}
          </label>
        </li>
      })}
    </ul>
  }

  renderSettings() {
    if (!this.state.settingsPanelOpen) {
      return
    }

    return <CSSTransition classNames="slide_right" timeout={{ enter: 200, exit: 100 }}>
      <SettingsPanel
        autoChordType={this.state.autoChordType}
        chordMinSpacing={this.state.chordMinSpacing}
        autochordsRate={this.state.autochordsRate}
        close={() => this.setState({
          settingsPanelOpen: !this.state.settingsPanelOpen
        }) } />
    </CSSTransition>
  }

  togglePlay() {
    if (!this.state.songTimer) { return }

    if (this.state.songTimer.running) {
      this.state.songTimer.pause()
    } else {
      this.resetHitNotes()
      this.state.songTimer.start(this.state.bpm)
    }

    this.forceUpdate()
  }

  // goes back to the beginning if it's stopped already
  stopOrRewind() {
    if (!this.state.songTimer) { return }

    if (this.state.songTimer.running) {
      this.state.songTimer.pause()
    } else {
      this.state.songTimer.reset(this.state.loopLeft || 0)
    }

    this.forceUpdate()
  }

  pressNote(note) {
    if (!this.state.song) return

    if (this.songEditorRef.current) {
      this.songEditorRef.current.pressNote(note)
      return
    }

    if (!this.state.songTimer.running) {
      this.resetHitNotes()
      this.state.songTimer.start(this.state.bpm)
    }

    let songNoteIdx = this.state.song.matchNoteFast(note, this.currentBeat, this.state.loopRight, this.state.loopLeft)
    let songNote = this.state.song[songNoteIdx]

    let recordHit = false

    if (songNote) {
      let accuracy = this.state.songTimer.beatsToSeconds(this.currentBeat - songNote.start)
      if (Math.abs(accuracy) < 1 && !this.hitNotes.has(songNote)) {
        this.hitNotes.add(songNote)
        recordHit = true
      }
    }

    if (recordHit) {
      this.stats.hitNotes([songNote.note])
    } else {
      if (songNote) {
        this.stats.missNotes([songNote.note])
      } else {
        this.stats.missNotes([])
      }
    }

    let heldNotes = { ...this.state.heldNotes, [note]: { songNote } }
    let heldSongNotes = this.state.heldSongNotes

    if (songNote) {
      heldSongNotes = {...heldSongNotes, [songNote.id]: songNote}
    }

    this.setState({ heldNotes, heldSongNotes })
  }

  releaseNote(note) {
    let held = this.state.heldNotes[note]
    if (!held) return // song changed between press/relese

    let heldNotes = {...this.state.heldNotes}
    delete heldNotes[note]

    let heldSongNotes = this.state.heldSongNotes
    if (held.songNote) {
      heldSongNotes = {...heldSongNotes}
      delete heldSongNotes[held.songNote.id]
    }

    this.setState({ heldNotes, heldSongNotes })
  }

  onMidiMessage(message) {
    this.midiInput.onMidiMessage(message)
  }

  renderKeyboard() {
    return <Keyboard
      lower={"C4"}
      upper={"C7"}
      className={styles.keyboard}
      midiOutput={this.props.midiOutput}
      heldNotes={this.state.heldNotes}
      onKeyDown={this.pressNote}
      onKeyUp={this.releaseNote}
    />
  }

  renderEditor() {
    return <SongEditor
      parserParams={this.songParserParams()}
      ref={this.songEditorRef}
      songNotes={this.state.song}
      song={this.state.songModel}
      code={this.state.currentSongCode}
      onCode={code => this.setState({
        currentSongCode: code
      }) } />
  }

  renderTransportControls() {
    let stop = 0
    if (this.state.song) {
      stop = this.state.song.getStopInBeats()
    }

    return <div className={styles.transport_controls}>
      {
        this.state.songTimer ?
        <button
          type="button"
          title={t("play.rewind")}
          onClick={e => this.stopOrRewind()}
        ><IconRewind width={15} /></button> :
        null
      }

      {
        this.state.songTimer
        ? <button className={styles.play_pause} type="button" onClick={e => this.togglePlay()}>
            {this.state.songTimer.running ? t("play.pause") : t("play.play")}
          </button>
        : null
      }

      <PositionField ref="currentBeatField"
        min={0}
        max={stop}
        value={this.currentBeat}
        onUpdate={this.seekBpm}
        title={t("play.position")}
      />

      <input
        checked={this.state.enablePauseOnMiss || false}
        onChange={this.getToggler("enablePauseOnMiss")}
        title={t("play.pause_on_miss")}
        type="checkbox" />

      <span className={styles.loop_controls}>
        <span className={styles.label_text}>
          {t("play.loop")}
        </span>

        <PositionField ref="loopLeft"
          min={0}
          max={this.state.loopRight}
          resetValue={0}
          value={this.state.loopLeft}
          title={t("play.loop_left")}
          onUpdate={this.getSetter("loopLeft")}
        />

        <PositionField ref="loopRight"
          min={this.state.loopLeft}
          max={stop}
          resetValue={stop}
          value={this.state.loopRight}
          title={t("play.loop_right")}
          onUpdate={this.getSetter("loopRight")}
        />
      </span>

      <div className={styles.spacer}></div>

      <PositionField
        min={1}
        max={10}
        title={t("play.metronome")}
        value={this.state.metronomeMultiplier}
        onUpdate={this.getSetter("metronomeMultiplier")}
      />

      <input
        checked={this.state.playNotes || false}
        onChange={(e) => {
          this.state.songTimer.clearPlayingNotes()
          this.getToggler("playNotes")(e)
        }}
        title={t("play.play_notes")}
        type="checkbox" />

      {!this.props.midiSource ? (
        <>
          <button onClick={e =>
            this.setState({
              enableEditor: !this.state.enableEditor
            })
          }>{t("play.editor")}</button>

          <button onClick={e =>
            this.setState({
              settingsPanelOpen: !this.state.settingsPanelOpen
            })
          }>{t("common.settings")}</button>
        </>
      ) : null}

      <span className={classNames(sliderStyles.slider_input, styles.transport_slider)}>
        <span className={sliderStyles.slider_label} title={t("play.bpm")}>BPM</span>
        <Slider
          min={10}
          max={300}
          onChange={this.getSetter("bpm")}
          value={+this.state.bpm} />
        <span className={sliderStyles.slider_value}>{ this.state.bpm }</span>
      </span>

      <span className={classNames(sliderStyles.slider_input, styles.transport_slider)}>
        <span className={sliderStyles.slider_label} title={t("play.ppb")}>PPB</span>
        <Slider
          min={50}
          max={300}
          onChange={this.getSetter("pixelsPerBeat")}
          value={+this.state.pixelsPerBeat} />
        <span className={sliderStyles.slider_value}>{this.state.pixelsPerBeat}</span>
      </span>
    </div>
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
