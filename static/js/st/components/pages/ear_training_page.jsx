import * as React from "react"
import {Link, NavLink} from "react-router-dom"
import classNames from "classnames"

import Select from "st/components/select"

import {setTitle} from "st/globals"
import {t} from "st/i18n"

import * as types from "prop-types"
import {TransitionGroup, CSSTransition} from "react-transition-group"
import MidiButton from "st/components/midi_button"

import {dispatch, trigger} from "st/events"

import MelodyRecognitionExercise from "st/components/ear_training/melody_recognition_exercise"
import MelodyPlaybackExercise from "st/components/ear_training/melody_playback_exercise"

import {IconMenu} from "st/components/icons"

import {toggleActive} from "st/components/util"

import pageContainerStyles from "../page_container.module.css"
import sidebarStyles from "st/components/sidebar.module.css"
import styles from "./ear_training_page.module.css"

export default class EarTrainingPage extends React.Component {
  constructor(props) {
    super(props)
    this.state = {}
  }

  onMidiMessage(message) {
    // not every exercise can be played
    this.currentExercise?.onMidiMessage?.(message)
  }

  // see st/midi_buttons
  get midiButtons() {
    return this.currentExercise?.midiButtons
  }

  render() {
    let contents
    if (this.props.midiOutput) {
      contents = this.renderExercise()
    } else {
      contents = this.renderIntro()
    }

    return <div className={classNames(styles.ear_training_page, sidebarStyles.has_sidebar, {
      [sidebarStyles.sidebar_open]: this.state.sidebarOpen
    })}>
      <div className={sidebarStyles.sidebar}>
        <nav>
          <div className={sidebarStyles.nav_header}>{t("ear.choose_exercise")}</div>
          <ul>
            <li><NavLink to="/ear-training/interval-melodies" {...toggleActive}>{t("ear.learn_intervals")}</NavLink></li>
            <li><NavLink to="/ear-training/melody-playback" {...toggleActive}>{t("ear.play_back_melodies")}</NavLink></li>
          </ul>
        </nav>

        <button
          type="button"
          onClick={()=> this.toggleSidebar()}
          className={classNames("button", sidebarStyles.toggle_sidebar_button, styles.toggle_sidebar_button)}>
          {t("common.close")}
        </button>
      </div>

      <div className={sidebarStyles.content_column}>
        {contents}
      </div>
    </div>
  }

  toggleSidebar() {
    this.setState(s => ({ sidebarOpen: !s.sidebarOpen }))
  }

  renderExercise() {
    let toggleSidebarButton = <button
      type="button"
      className={classNames("button outline", sidebarStyles.toggle_sidebar_button, styles.toggle_sidebar_button)}
      onClick={() => this.toggleSidebar()}
    >
      <IconMenu width={20} height={20} />
      {t("ear.exercises")}
    </button>


    const exerciseProps = {
      ref: (e) => this.currentExercise = e,
      midi: this.props.midi,
      midiOutput: this.props.midiOutput,
      midiInput: this.props.midiInput,
      toggleSidebarButton
    }

    switch (this.props.exercise) {
      case "melody_recognition": {
        return <MelodyRecognitionExercise {...exerciseProps} />
      }
      case "melody_playback": {
        return <MelodyPlaybackExercise {...exerciseProps} />
      }
      default: {
        throw new Error(`Unknown exercise: ${this.props.exercise}`)
      }
    }
  }

  renderIntro() {
    return <div className={classNames(pageContainerStyles.page_container, styles.page_container, styles.choose_device)}>
      <h3>{t("ear.no_output")}</h3>
      <p>{t("ear.no_output_details")}</p>

      <MidiButton
        midiInput={this.props.midiOutput}
        pickMidi={() => {
          trigger(this, "pickMidi")
        }} />
    </div>
  }
}
