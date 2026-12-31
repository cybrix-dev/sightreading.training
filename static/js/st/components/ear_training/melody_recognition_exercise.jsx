import * as React from "react"

import classNames from "classnames"
import MersenneTwister from "mersennetwister"
import NoSleep from "nosleep.js"

import * as types from "prop-types"

import {SongNoteList} from "st/song_note_list"
import Slider from "st/components/slider"
import Select from "st/components/select"

import {noteName, parseNote} from "st/music"
import SongParser from "st/song_parser"
import {isMobile} from "st/browser"

import {IconShuffle} from "st/components/icons"

import {setTitle} from "st/globals"
import {t} from "st/i18n"
import {noteLabel} from "st/note_labels"

import pageContainerStyles from "../page_container.module.css"
import parentStyles from "../pages/ear_training_page.module.css"
import styles from "./melody_recognition_exercise.module.css"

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

  render() {
    return <div className={styles.melody_recognition_exercise}>
      <div className={parentStyles.exercise_header}>
        {this.props.toggleSidebarButton}
        <h1 className={parentStyles.exercise_label}>{t("intervals.title")}</h1>
      </div>

      {this.state.loading ?
        <div className={classNames(pageContainerStyles.page_container, styles.page_container)}>{t("ear.loading")}</div>
      :
        <div className={classNames(pageContainerStyles.page_container, styles.page_container)}>
          {this.renderSongPlayer()}
          {this.renderIntervalSettings()}
          {this.renderAutoplayer()}
        </div>
      }
    </div>
  }

  renderAutoplayer() {
    let skipButton
    if (this.state.autoplayTimer) {
      skipButton = <button
        onClick={(e) => {
          this.state.autoplayTimer.stop("skip")
        }}
      >{t("intervals.skip")}</button>
    }


    return <section className={styles.auto_player}>
      <h3>{t("intervals.autoplay")}</h3>
      <p>{t("intervals.autoplay_details")}</p>

      <fieldset className={styles.autoplay_options}>
        <legend>{t("intervals.autoplay_options")}</legend>
        <ul >
          <li>
            <label>
              <input
                checked={this.state.autoplayRandomizeRoot}
                onChange={e => {
                  this.setState({
                    autoplayRandomizeRoot: e.target.checked
                  })
                }}
                type="checkbox" />
                <span className="input_label">{t("intervals.random_transpose")}</span>
            </label>
          </li>
          <li>
            <label>
              <span className="input_label">{t("intervals.playback_mode")}</span>
              <Select
                value={this.state.autoplayIntervalOrder}
                onChange={(v) => this.setState({ autoplayIntervalOrder: v })}
                options={["default", "reverse", "harmonic"].map(value => ({
                  name: t(`intervals.order.${value}`), value
                }))}
              />
            </label>
          </li>
        </ul>
      </fieldset>

      <p>
        <button
          onClick={(e) => {
            e.preventDefault()
            this.toggleAutoplay()
          }}
          >{this.state.autoplayTimer ? t("ear.stop") : t("intervals.start_autoplay")}</button>
        {" "}
        {skipButton}
      </p>
    </section>
  }

  renderSongPlayer() {
    let current = this.state.currentMelody

    let currentSongTools
    if (current) {
      let currentSong = this.state.melodySongs[current.song]

      let stopSong
      if (this.state.playingTimer && !this.state.autoplayTimer) {
        stopSong = <button
          type="button"
          onClick={e => this.state.playingTimer.stop() }>{t("ear.stop")}</button>
      }

      let firstNote = noteName(parseNote(currentSong[0].note) + this.state.playbackTranspose)

      let disabled = !!(this.state.playing || this.state.autoplayTimer)

      let title = `${t(`interval.${current.interval}`)} - ${current.title} (${noteLabel(firstNote)})`
      if (this.state.autoplayState == "playingInterval") {
        title = t("intervals.listen")
      }

      currentSongTools = <div className={styles.current_song}>
        <details>
          <summary>{t("intervals.show_title")}</summary>
          <div className={styles.song_title}>{title}</div>
        </details>

        <div className={styles.song_controls}>
          <button
            disabled={disabled}
            type="button"
            onClick={e => {
              this.playCurrentRoot()
            }}>{t("intervals.play_root")}</button>

          <button
            disabled={disabled}
            type="button"
            onClick={e => {
              this.playCurrentInterval()
            }}
            >{t("intervals.play_interval")}</button>

          <button
            type="button"
            disabled={disabled}
            onClick={e => {
              this.playCurrentSong()
          }}>{t("intervals.play_melody")}</button>
          {stopSong}
        </div>
      </div>
    } else {
      currentSongTools = <div className={styles.current_song}>
        <p>{t("intervals.press_next")}</p>
      </div>
    }

    let disabled = !!(this.state.playing || this.state.autoplayTimer)

    return <div className={styles.song_selector}>
      <div className={styles.global_controls}>
        <button
          disabled={disabled}
          onClick={(e) => { this.nextMelody() }}>{t("intervals.next_melody")}</button>

        <label
          className={parentStyles.slider_group}
          onDoubleClick={() => this.setState({ playbackBpm: 90 })}
        >
          <span>BPM</span>
          <Slider
            min={40}
            max={160}
            defaultValue={90}
            onChange={(value) => {
              this.setState({ playbackBpm: value })
            }}
            value={this.state.playbackBpm} />
          <code>{this.state.playbackBpm}</code>
        </label>

        <label
          className={parentStyles.slider_group}
          onDoubleClick={e => {
            if (e.target.closest("button")) return
            this.setState({ playbackTranspose: 0 })
          }}
        >
          <span>{t("intervals.transpose")}</span>
          <Slider
            min={-24}
            max={24}
            defaultValue={0}
            onChange={(value) => {
              this.setState({ playbackTranspose: value })
            }}
            value={this.state.playbackTranspose} />
          <code>{this.state.playbackTranspose}</code>
          <button
          type="button"
          title={t("intervals.randomize_transpose")}
            onClick={e=>
              this.setState({
                playbackTranspose: (this.state.rand.int() % 36) - 18
              })
            }
            className={parentStyles.shuffle_button}>
              <IconShuffle width={16} height={16} />
            </button>
        </label>
      </div>
      {currentSongTools}
    </div>
  }

  renderIntervalSettings() {
    let inputs = MelodyRecognitionExercise.melodies.map((m) => {
      let key = `${m.interval}-${m.direction}`

      return <li key={key} title={m.title}>
        <label>
          <input
            type="checkbox"
            onChange={e => {
              this.setState({
                enabledIntervals: {
                  ...this.state.enabledIntervals,
                  [key]: e.target.checked,
                }
              })
            }}
            checked={this.state.enabledIntervals[key] || false} />
          {" "}
          <span className="label">{t(`interval.${m.interval}`)} {t(`direction.${m.direction}`)}</span>
        </label>
      </li>
    })

    let enabledFiltered = fn => {
      let keys = MelodyRecognitionExercise.melodies
        .filter(fn)
        .map(m => `${m.interval}-${m.direction}`)

      let enabled = {}
      for (let key of keys) {
        enabled[key] = true
      }

      return enabled
    }

    let toggleAllButton = null
    // if it's empty add a toggle all button
    if (Object.keys(this.state.enabledIntervals || {}).length == 0) {
      toggleAllButton = <button
        type="button"
        onClick={e => this.setState({ enabledIntervals: enabledFiltered(m => true)})}
        >{t("intervals.all_on")}</button>
    } else {
      toggleAllButton = <button
        type="button"
        onClick={e => this.setState({ enabledIntervals: {} })}
        >{t("intervals.all_off")}</button>
    }

    return <section className={styles.interval_settings}>
      <fieldset className={styles.enabled_intervals}>
        <legend>{t("intervals.intervals")}</legend>

        <ul>
          {inputs}
        </ul>

        <div className="button_toggles">
          {toggleAllButton}
          {" "}
          <button
            type="button"
            onClick={e =>
              this.setState({
                enabledIntervals: enabledFiltered(m => m.direction == "asc")
              })
            }
            >{t("intervals.all_ascending")}</button>
          {" "}
          <button
            type="button"
            onClick={e =>
              this.setState({
                enabledIntervals: enabledFiltered(m => m.direction == "desc")
              })
            }
            >{t("intervals.all_descending")}</button>
        </div>
      </fieldset>
    </section>
  }
}
