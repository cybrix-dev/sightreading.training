import * as React from "react"

import MersenneTwister from "mersennetwister"
import NoSleep from "nosleep.js"

import {SongNoteList} from "st/song_note_list"
import ExerciseLayout from "st/components/exercise_layout"
import LayoutSettings from "st/components/layout_settings"
import EarTrainingSettings, {SettingsGroup} from "st/components/ear_training/settings_panel"
import Slider from "st/components/slider"
import TempoSlider from "st/components/tempo_slider"
import Select from "st/components/select"

import {noteName, parseNote} from "st/music"
import SongParser from "st/song_parser"
import {isMobile} from "st/browser"

import {IconShuffle} from "st/components/icons"

import {setTitle} from "st/globals"
import {t} from "st/i18n"
import {noteLabel} from "st/note_labels"

import parentStyles from "../pages/ear_training_page.module.css"
import settingsPanelStyles from "st/components/settings_panel.module.css"

export default class MelodyRecognitionExercise extends React.Component {
  static exerciseName = "Interval Melodies"
  static exerciseId = "melody_recognition"
  static melodies = [
    {
      interval: "m2",
      direction: "asc",
      song: "m2_asc",
      title: "Jaws"
    }, {
      interval: "m2",
      direction: "desc",
      song: "m2_desc",
      title: "Joy To The World"
    }, {
      interval: "M2",
      direction: "asc",
      song: "M2_asc",
      title: "Silent Night"
    }, {
      interval: "M2",
      direction: "desc",
      song: "M2_desc",
      title: "Mary Had A Little Lamb"
    }, {
      interval: "m3",
      direction: "asc",
      song: "m3_asc",
      title: "Greensleves",
    }, {
      interval: "m3",
      direction: "desc",
      song: "m3_desc",
      title: "Hey Jude",
    }, {
      interval: "M3",
      direction: "asc",
      song: "M3_asc",
      title: "On When The Saints",
    }, {
      interval: "M3",
      direction: "desc",
      song: "M3_desc",
      title: "Swing Low Sweet Chariot",
    }, {
      interval: "P4",
      direction: "asc",
      song: "P4_asc",
      title: "Here Comes The Bride",
    }, {
      interval: "P4",
      direction: "desc",
      song: "P4_desc",
      title: "I've Been Working On The Rail Road",
    }, {
      interval: "T",
      direction: "asc",
      song: "T_asc",
      title: "The Simpsons",
    }, {
      interval: "P5",
      direction: "asc",
      song: "P5_asc",
      title: "Star Wars",
    }, {
      interval: "P5",
      direction: "desc",
      song: "P5_desc",
      title: "Flintstones",
    }, {
      interval: "m6",
      direction: "asc",
      song: "m6_asc",
      title: "Entertainer",
    }, {
      interval: "M6",
      direction: "asc",
      song: "M6_asc",
      title: "NBC",
    }, {
      interval: "m7",
      direction: "asc",
      song: "m7_asc",
      title: "Star Trek",
    }, {
      interval: "M7",
      direction: "asc",
      song: "M7_asc",
      title: "Take On Me",
    }, {
      interval: "P8",
      direction: "asc",
      song: "P8_asc",
      title: "Somewhere Over The Rainbow",
    }, {
      interval: "P8",
      direction: "desc",
      song: "P8_desc",
      title: "To Zanarkand",
    }
  ]

  static melodyCache = {}
  static fetchMelody(name) {
    if (!this.melodyCache[name]) {
      this.melodyCache[name] = new Promise((resolve, reject) => {
        let request = new XMLHttpRequest()
        request.open("GET", `/static/music/interval_melodies/${name}.lml?${+new Date()}`)
        request.onerror = () => reject(request.statusText)
        request.onload = (e) => {
          let songText = request.responseText
          let song

          try {
            song = SongParser.load(songText)
          } catch (e) {
            console.log(e)
            return reject(`Failed to parse: ${name}`)
          }

          // transpose to middle c
          let root = parseNote(song[0].note)
          song = song.transpose(60 - root)

          resolve(song)
        }

        request.send()
      })

    }

    return this.melodyCache[name]
  }

  constructor(props) {
    super(props)
    this.state = {
      loading: true,
      playbackBpm: 90,
      playbackTranspose: 0,
      enabledIntervals: {},
      rand: new MersenneTwister(),
      autoplayRandomizeRoot: true,
      autoplayIntervalOrder: "default",
    }

    // see st/midi_buttons
    this.midiButtons = {
      play: () => this.state.loading || this.stopPlaying() || this.toggleAutoplay(),
      stop: () => this.stopPlaying(),
      next: () => this.skipMelody(),
    }
  }

  componentDidMount() {
    let loadingCount = 0

    setTitle(t("ear.learn_intervals"))

    this.setState({
      loading: true
    })

    let melodySongs = {}
    let enabled = {}

    MelodyRecognitionExercise.melodies.forEach((m) => {
      loadingCount += 1
      MelodyRecognitionExercise.fetchMelody(m.song).then(song => {
        loadingCount -= 1
        melodySongs[m.song] = song
        enabled[`${m.interval}-${m.direction}`] = true

        if (loadingCount == 0) {
          this.setState({
            loading: false,
            melodySongs,
            enabledIntervals: enabled
          })
        }
      }).catch(e => console.warn(e))
    })
  }

  componentWillUnmount() {
    if (this.state.playingTimer) {
      this.state.playingTimer.stop()
    }

    if (this.state.autoplayTimer) {
      this.state.autoplayTimer.stop()
    }

    if (this.nosleep && this.nosleepEnabled) {
      this.nosleep.disable()
      this.nosleepEnabled = false
    }
  }

  nextMelody(fn) {
    let intervals = MelodyRecognitionExercise.melodies.filter(m =>
      this.state.enabledIntervals[`${m.interval}-${m.direction}`]
    )

    let interval = intervals[this.state.rand.int() % intervals.length]

    this.setState({
      currentMelody: interval
    }, fn)
  }

  playCurrentRoot() {
    let current = this.state.currentMelody

    if (!current) {
      return
    }

    let song = this.state.melodySongs[current.song]
    let first = new SongNoteList()
    let note = song[0].clone()
    note.duration = 1
    first.push(note)
    return this.playSong(first)
  }

  playCurrentInterval() {
    let current = this.state.currentMelody

    if (!current) {
      return
    }

    let song = this.state.melodySongs[current.song]
    let first = new SongNoteList()

    let note1 = song[0].clone()
    let note2 = song[1].clone()

    note1.duration = 1
    note2.duration = 1


    if (this.state.autoplayIntervalOrder == "reverse") {
      note1.start = 1
      note2.start = 0
    } else if (this.state.autoplayIntervalOrder == "harmonic") {
      note1.start = 0
      note2.start = 0
    } else {
      note1.start = 0
      note2.start = 1
    }

    first.push(note1)
    first.push(note2)

    return this.playSong(first)
  }

  playCurrentSong() {
    let current = this.state.currentMelody

    if (!current) {
      return
    }

    return this.playSong(this.state.melodySongs[current.song])
  }

  playSong(song) {
    song = song.transpose(this.state.playbackTranspose)

    let timer = song.play(this.props.midiOutput, {
      bpm: this.state.playbackBpm
    })

    this.setState({
      playing: true,
      playingTimer: timer
    })

    timer.getPromise().then(() => {
      this.setState({
        playing: false,
        playingTimer: null,
      })
    })

    return timer
  }

  autoplayDelay(time, fn) {
    let timer
    let t = window.setTimeout(() => {
      if (this.state.autoplayTimer == timer) {
        this.setState({
          autoplayTimer: undefined
        })
      }
      fn()
    }, time)

    timer = {
      stop: (reason) => {
        window.clearTimeout(t)
        if (reason == "skip") {
          fn()
        }
      }
    }

    this.setState({
      autoplayTimer: timer
    })
  }

  autoplayNextInterval() {
    if (isMobile() && !this.nosleepEnabled) {
      this.nosleep = this.nosleep || new NoSleep()
      this.nosleep.enable()
      this.nosleepEnabled = true
    }

    if (this.state.autoplayRandomizeRoot) {
      this.setState({
        playbackTranspose: (this.state.rand.int() % 36) - 18
      })
    }

    this.nextMelody(() => {
      let timer = this.playCurrentInterval()
      this.setState({
        autoplayTimer: timer,
        autoplayState: "playingInterval"
      })

      timer.getPromise().then((reason) => {
        if (reason == "stop") {
          return
        }

        this.autoplayDelay(2000, () => {
          let timer = this.playCurrentSong()
          this.setState({
            autoplayTimer: timer,
            autoplayState: "playingMelody"
          })

          timer.getPromise().then((reason) => {
            if (reason == "stop") {
              return
            }

            this.autoplayDelay(2000, () => {
              this.autoplayNextInterval()
            })
          })
        })
      })
    })
  }

  toggleAutoplay() {
    if (!this.state.autoplayTimer) {
      this.autoplayNextInterval()
      return
    }

    this.state.autoplayTimer.stop()

    if (this.nosleep && this.nosleepEnabled) {
      this.nosleep.disable()
      this.nosleepEnabled = false
    }

    this.setState({
      autoplayTimer: undefined,
      autoplayState: undefined,
    })
  }

  // the same as the buttons for the next melody, there's another one for autoplay
  skipMelody() {
    if (this.state.autoplayTimer) {
      this.state.autoplayTimer.stop("skip")
    } else if (!this.state.playing && !this.state.loading) {
      this.nextMelody()
    }
  }

  // Stops everything that's playing, it can also be a melody that was picked. Returns false
  // if there was nothing
  stopPlaying() {
    if (this.state.autoplayTimer) {
      this.toggleAutoplay()
      return true
    }

    this.state.playingTimer?.stop()
    return !!this.state.playingTimer
  }

  setRandomTranspose() {
    this.setState({ playbackTranspose: (this.state.rand.int() % 36) - 18 })
  }

  render() {
    return <ExerciseLayout
      className={parentStyles.ear_training_page}
      title={<strong>{t("ear.learn_intervals")}</strong>}
      toolbar={this.state.loading ? null : this.renderToolbar()}
      renderSettings={close => this.renderSettings(close)}
    >
      <div className={parentStyles.card}>
        {this.state.loading ? t("ear.loading") : this.renderCurrentMelody()}
      </div>
    </ExerciseLayout>
  }

  renderToolbar() {
    let {playing, autoplayTimer, playbackBpm} = this.state

    return <>
      <div className={parentStyles.buttons}>
        <button
          type="button"
          disabled={!!(playing || autoplayTimer)}
          onClick={() => this.nextMelody()}>{t("intervals.next_melody")}</button>

        <button
          type="button"
          className={autoplayTimer ? undefined : "outline"}
          title={t("intervals.autoplay_details")}
          onClick={() => this.toggleAutoplay()}>
          {autoplayTimer ? t("ear.stop") : t("intervals.start_autoplay")}
        </button>

        {autoplayTimer && <button
          type="button"
          className="outline"
          onClick={() => this.skipMelody()}>{t("intervals.skip")}</button>}
      </div>

      <TempoSlider
        isBpm
        min={40}
        max={160}
        defaultValue={90}
        onChange={playbackBpm => this.setState({ playbackBpm })}
        value={playbackBpm} />
    </>
  }

  renderCurrentMelody() {
    let {currentMelody, melodySongs, playing, playingTimer, autoplayTimer, autoplayState} = this.state

    if (!currentMelody) {
      return <p>{t("intervals.press_next")}</p>
    }

    let [firstNote] = melodySongs[currentMelody.song]
    let first = noteLabel(noteName(parseNote(firstNote.note) + this.state.playbackTranspose))

    let disabled = !!(playing || autoplayTimer)
    let button = (text, onClick) =>
      <button type="button" className="outline" disabled={disabled} onClick={onClick}>{text}</button>

    return <>
      <details>
        <summary>{t("intervals.show_title")}</summary>
        <div className={parentStyles.solution}>
          {autoplayState == "playingInterval" ?
            t("intervals.listen") :
            `${t(`interval.${currentMelody.interval}`)} - ${currentMelody.title} (${first})`}
        </div>
      </details>

      <div className={parentStyles.card_buttons}>
        {button(t("intervals.play_root"), () => this.playCurrentRoot())}
        {button(t("intervals.play_interval"), () => this.playCurrentInterval())}
        {button(t("intervals.play_melody"), () => this.playCurrentSong())}
        {playingTimer && !autoplayTimer &&
          <button type="button" onClick={() => playingTimer.stop()}>{t("ear.stop")}</button>}
      </div>
    </>
  }

  renderSettings(close) {
    return <EarTrainingSettings close={close}>
      {this.renderIntervalSettings()}

      <SettingsGroup title={t("intervals.transpose")}>
        <div
          className={parentStyles.slider_row}
          onDoubleClick={e => {
            if (e.target.closest("button:not([class*=slider])")) { return }
            this.setState({ playbackTranspose: 0 })
          }}
        >
          <Slider
            min={-24}
            max={24}
            defaultValue={0}
            onChange={playbackTranspose => this.setState({ playbackTranspose })}
            value={this.state.playbackTranspose} />
          <code>{this.state.playbackTranspose}</code>
          <button
            type="button"
            className="outline"
            title={t("intervals.randomize_transpose")}
            onClick={() => this.setRandomTranspose()}>
            <IconShuffle width={16} height={16} />
          </button>
        </div>
      </SettingsGroup>

      <SettingsGroup title={t("intervals.autoplay")} hint={t("intervals.autoplay_details")}>
        <label className={settingsPanelStyles.checkbox_row}>
          <input
            type="checkbox"
            checked={this.state.autoplayRandomizeRoot}
            onChange={e => this.setState({ autoplayRandomizeRoot: e.target.checked })} />
          {" "}
          {t("intervals.random_transpose")}
        </label>
      </SettingsGroup>

      <SettingsGroup title={t("intervals.playback_mode")}>
        <Select
          className={parentStyles.select}
          value={this.state.autoplayIntervalOrder}
          onChange={autoplayIntervalOrder => this.setState({ autoplayIntervalOrder })}
          options={["default", "reverse", "harmonic"].map(value => ({
            name: t(`intervals.order.${value}`), value
          }))} />
      </SettingsGroup>

      <LayoutSettings />
    </EarTrainingSettings>
  }

  renderIntervalSettings() {
    let {melodies} = MelodyRecognitionExercise
    let {enabledIntervals} = this.state
    let keyFor = ({interval, direction}) => `${interval}-${direction}`

    let enableButton = (text, isEnabled) => <button
      type="button"
      className={settingsPanelStyles.toggle_option}
      onClick={() => this.setState({
        enabledIntervals: Object.fromEntries(melodies.filter(isEnabled).map(m => [keyFor(m), true]))
      })}>{text}</button>

    return <SettingsGroup title={t("intervals.intervals")}>
      <ul className={parentStyles.intervals}>
        {melodies.map(melody => {
          let key = keyFor(melody)

          return <li key={key} title={melody.title}>
            <label>
              <input
                type="checkbox"
                checked={enabledIntervals[key] || false}
                onChange={e => this.setState({
                  enabledIntervals: {...enabledIntervals, [key]: e.target.checked}
                })} />
              {" "}
              {t(`interval.${melody.interval}`)} {t(`direction.${melody.direction}`)}
            </label>
          </li>
        })}
      </ul>

      <div className={settingsPanelStyles.button_group}>
        {enableButton(t("intervals.all_on"), () => true)}
        {enableButton(t("intervals.all_off"), () => false)}
        {enableButton(t("intervals.all_ascending"), m => m.direction == "asc")}
        {enableButton(t("intervals.all_descending"), m => m.direction == "desc")}
      </div>
    </SettingsGroup>
  }
}
