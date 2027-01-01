
import * as React from "react"
import * as types from "prop-types"

import {setTitle} from "st/globals"
import {t} from "st/i18n"
import settingsPanelStyles from "st/components/settings_panel.module.css"
import flashCardStyles from "st/components/flash_cards/flash_cards.module.css"
import layoutStyles from "st/components/exercise_layout.module.css"

import NoteMathExercise from "st/components/flash_cards/note_math_exercise"
import ChordIdentificationExercise from "st/components/flash_cards/chord_identification_exercise"
import KeyExercise from "st/components/flash_cards/key_exercise"

import {NavLink} from "react-router-dom"

import ExerciseLayout from "st/components/exercise_layout"
import Hotkeys from "st/components/hotkeys"
import Keyboard from "st/components/keyboard"
import KeyboardSettings from "st/components/keyboard_settings"
import LayoutSettings from "st/components/layout_settings"
import Select from "st/components/select"
import LevelMessage from "st/components/level_message"
import LevelBar from "st/components/level_bar"
import LevelProgress from "st/level_progress"
import {loadAutoLevel, saveAutoLevel} from "st/levels"
import {loadShowComputerKeys, saveShowComputerKeys} from "st/keyboard_input"
import {parseMidiMessage} from "st/midi"
import classNames from "classnames"

// in the order of the settings, with the last part of the address
const EXERCISES = [
  [ChordIdentificationExercise, "chord-identification"],
  [NoteMathExercise, "note-math"],
  [KeyExercise, "keys"],
]

// how long the message about an automatic level change is shown
const LEVEL_CHANGE_MESSAGE_TIME = 8000

class SettingsPanel extends React.PureComponent {
  static propTypes = {
    close: types.func,
    updateSettings: types.func.isRequired,
    currentExercise: types.func.isRequired, // class
    currentExerciseSettings: types.object.isRequired,
    currentLevel: types.number.isRequired, // index, -1 for something else
    setLevel: types.func.isRequired,
    autoLevel: types.bool.isRequired,
    setAutoLevel: types.func.isRequired,
    showComputerKeys: types.bool.isRequired,
    setShowComputerKeys: types.func.isRequired,
    inSession: types.bool,
  }

  render() {
    return <section className={settingsPanelStyles.settings_panel}>
      <div className={settingsPanelStyles.settings_header}>
        <h3>{t("common.settings")}</h3>
        <button onClick={this.props.close}>{t("common.close")}</button>
      </div>

      <section className={settingsPanelStyles.settings_group}>
        <h4>{t("flash_cards.exercise")}</h4>
        <div className={settingsPanelStyles.button_list}>
          {EXERCISES.map(([Exercise, path]) =>
            <NavLink
              key={path}
              to={`/flash-cards/${path}`}
              className={({isActive}) => classNames("button", settingsPanelStyles.toggle_option, {
                [settingsPanelStyles.active]: isActive
              })}>
              {Exercise.exerciseName}
            </NavLink>
          )}
        </div>
      </section>

      {this.renderLevels()}
      {this.renderExerciseOptions()}

      <LayoutSettings />

      {this.props.currentExercise.hasKeyboard && <KeyboardSettings
        showComputerKeys={this.props.showComputerKeys}
        setShowComputerKeys={this.props.setShowComputerKeys} />}
    </section>
  }

  renderLevels() {
    let {currentExercise, currentLevel} = this.props

    // not every exercise has levels
    if (!currentExercise.levels) {
      return
    }

    let options = currentExercise.levels.map((level, idx) => ({
      name: `${idx + 1}. ${level.name}`,
      value: idx,
    }))

    // only offered while it's active, there's nothing to go back to
    if (currentLevel == -1) {
      options.unshift({ name: t("levels.custom"), value: -1 })
    }

    return <section className={settingsPanelStyles.settings_group}>
      <h4>{t("settings.level")}</h4>
      <Select
        className={settingsPanelStyles.level_select}
        value={currentLevel}
        onChange={value => this.props.setLevel(+value)}
        options={options} />
      <label className={settingsPanelStyles.checkbox_row}>
        <input
          type="checkbox"
          checked={this.props.autoLevel}
          onChange={e => this.props.setAutoLevel(e.target.checked)} />
        {" "}
        {t("settings.auto_level")}
      </label>
    </section>
  }

  renderExerciseOptions() {
    if (!this.props.currentExercise) {
      return
    }

    let ExerciseOptions = this.props.currentExercise.ExerciseOptions
    return <ExerciseOptions
      inSession={this.props.inSession}
      updateSettings={this.props.updateSettings}
      currentSettings={this.props.currentExerciseSettings} />
  }
}


export default class FlashCardPage extends React.PureComponent {
  static defaultProps = {
    exercise: "chord_identification"
  }

  constructor(props) {
    super(props)

    this.exerciseRef = React.createRef()

    // the same as the buttons of a midi keyboard
    this.keyMap = {
      " ": event => {
        // it scrolls the page otherwise
        event.preventDefault()
        this.midiButtons?.play()
      },
      "right": () => this.midiButtons?.next(),
    }

    this.levelProgress = new LevelProgress()

    this.state = {
      currentExerciseSettings: {},
      heldNotes: {},
      showComputerKeys: loadShowComputerKeys(),
      stats: { streak: 0, hits: 0, misses: 0 },
      autoLevel: loadAutoLevel("flash_cards"),

      // these are indexes of the exercise's levels
      suggestedLevel: null,
      startedLevel: null, // while there's a message about it, { level, isHarder }
    }

    this.state.currentExerciseSettings = this.getExercise().defaultSettings()
    this.startProgress(this.state.currentExerciseSettings)

    this.updateExerciseSettings = this.updateExerciseSettings.bind(this)
    this.setLevel = this.setLevel.bind(this)
    this.setAutoLevel = this.setAutoLevel.bind(this)
    this.setShowComputerKeys = this.setShowComputerKeys.bind(this)
    this.pressNote = this.pressNote.bind(this)
    this.releaseNote = this.releaseNote.bind(this)
    this.onHit = this.onHit.bind(this)
    this.onMiss = this.onMiss.bind(this)
    this.onSkip = this.onSkip.bind(this)
    this.onNextCard = this.onNextCard.bind(this)
  }

  getExercise() {
    let [exercise] = EXERCISES.find(([e]) => e.exerciseId == this.props.exercise) || EXERCISES[0]
    return exercise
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

  // see st/midi_buttons
  get midiButtons() {
    return this.exerciseRef.current?.midiButtons
  }

  pressNote(note) {
    this.setState(({heldNotes}) => ({ heldNotes: {...heldNotes, [note]: true} }))

    // not every exercise can be played
    this.exerciseRef.current?.pressNote?.(note)
  }

  releaseNote(note) {
    this.setState(({heldNotes: {[note]: released, ...heldNotes}}) => ({ heldNotes }))
  }

  setShowComputerKeys(showComputerKeys) {
    saveShowComputerKeys(showComputerKeys)
    this.setState({ showComputerKeys })
  }

  updateExerciseSettings(settings) {
    // not every exercise remembers them
    this.getExercise().saveSettings?.(settings)

    this.resetLevelProgress(settings)
    this.setState({
      currentExerciseSettings: settings
    })
  }

  // -1 when something else than a level is configured
  currentLevel(settings=this.state.currentExerciseSettings) {
    let Exercise = this.getExercise()
    return Exercise.levels ? Exercise.findLevel(settings) : -1
  }

  setLevel(level) {
    this.updateExerciseSettings({
      ...this.state.currentExerciseSettings,
      ...this.getExercise().levels[level].settings,
    })
  }

  setAutoLevel(autoLevel) {
    saveAutoLevel("flash_cards", autoLevel)
    this.setState({ autoLevel })
  }

  startProgress(settings) {
    let Exercise = this.getExercise()
    let level = this.currentLevel(settings)

    this.levelProgress.reset({
      hasPrevious: level > 0,
      hasNext: level != -1 && level + 1 < Exercise.levels.length,
      // not every exercise has its own rule
      streakCount: Exercise.levelUpCount?.(settings),
    })
  }

  resetLevelProgress(settings=this.state.currentExerciseSettings) {
    this.startProgress(settings)
    this.setState({ suggestedLevel: null })
  }

  // the level that fits the last results, undefined if it's the current one
  betterLevel() {
    let level = this.currentLevel()
    if (level == -1) { return }

    if (this.levelProgress.isReady()) {
      return level + 1
    }

    if (this.levelProgress.isStruggling()) {
      return level - 1
    }
  }

  // Called by the exercise when a card was answered correctly, even if it took
  // several tries
  onHit() {
    this.levelProgress.hit()
    this.setState(({stats}) => ({
      stats: {...stats, streak: stats.streak + 1, hits: stats.hits + 1}
    }))
    this.suggestLevel()
  }

  // called for every wrong answer
  onMiss() {
    this.levelProgress.miss()
    this.setState(({stats}) => ({
      stats: {...stats, streak: 0, misses: stats.misses + 1}
    }))
    this.suggestLevel()
  }

  // called when there's another card without a correct answer
  onSkip() {
    this.levelProgress.skip()
  }

  suggestLevel() {
    let level = this.betterLevel()
    if (level != null && !this.state.autoLevel) {
      // stays until it's answered, or until the other direction fits better
      this.setState({ suggestedLevel: level })
    }
  }

  // Called by the exercise before it shows another card. Returns true if there's
  // another level instead, the exercise gets new settings then
  onNextCard() {
    let level = this.betterLevel()
    if (level == null || !this.state.autoLevel) { return false }

    let isHarder = level > this.currentLevel()
    this.setLevel(level)
    this.setState({ startedLevel: { level, isHarder } })

    clearTimeout(this.startedLevelTimeout)
    this.startedLevelTimeout = setTimeout(() => {
      this.setState({ startedLevel: null })
    }, LEVEL_CHANGE_MESSAGE_TIME)

    return true
  }

  componentDidMount() {
    setTitle(t("nav.flash_cards"))
  }

  componentWillUnmount() {
    clearTimeout(this.startedLevelTimeout)
  }

  render() {
    return <ExerciseLayout
      className={flashCardStyles.flash_card_page}
      title={this.renderTitle()}
      stats={this.state.stats}
      toolbar={this.renderLevelMessage()}
      keyboard={this.renderKeyboard()}
      renderSettings={close => this.renderSettings(close)}
    >
      {this.renderExercise()}
      <Hotkeys keyMap={this.keyMap} />
    </ExerciseLayout>
  }

  renderTitle() {
    let Exercise = this.getExercise()

    if (!Exercise.levels) {
      return <strong>{Exercise.exerciseName}</strong>
    }

    let level = this.currentLevel()

    return <>
      <strong>{level == -1 ? t("levels.custom") : t("levels.level", { number: level + 1 })}</strong>
      {" "}
      <span className={layoutStyles.title_details}>{Exercise.exerciseName}</span>
      {this.renderLevelBar()}
    </>
  }

  renderKeyboard() {
    if (!this.getExercise().hasKeyboard) { return }

    return <Keyboard
      midiOutput={this.props.midiOutput}
      heldNotes={this.state.heldNotes}
      showComputerKeys={this.state.showComputerKeys}
      onKeyDown={this.pressNote}
      onKeyUp={this.releaseNote} />
  }

  renderLevelBar() {
    let level = this.currentLevel()
    if (level == -1) { return }

    return <LevelBar
      position={this.levelProgress.position}
      remaining={this.levelProgress.remaining(true)}
      previous={level > 0 ? level : undefined}
      next={level + 1 < this.getExercise().levels.length ? level + 2 : undefined} />
  }

  renderLevelMessage() {
    let currentLevel = this.currentLevel()
    if (currentLevel == -1) { return }

    let {startedLevel, suggestedLevel} = this.state

    return <LevelMessage
      started={startedLevel && startedLevel.level == currentLevel ? {
        number: currentLevel + 1,
        isHarder: startedLevel.isHarder,
      } : null}
      suggested={suggestedLevel == null ? null : {
        number: suggestedLevel + 1,
        isHarder: suggestedLevel > currentLevel,
        name: this.getExercise().levels[suggestedLevel].name,
      }}
      onStart={() => this.setLevel(suggestedLevel)}
      onDismiss={() => this.resetLevelProgress()} />
  }

  renderExercise() {
    let Exercise = this.getExercise()
    return <Exercise
      ref={this.exerciseRef}
      inSession={this.props.inSession}
      onHit={this.onHit}
      onMiss={this.onMiss}
      onSkip={this.onSkip}
      onNextCard={this.onNextCard}
      settings={this.state.currentExerciseSettings} />
  }

  renderSettings(close) {
    return <SettingsPanel
      inSession={this.props.inSession}
      close={close}
      currentExercise={this.getExercise()}
      currentExerciseSettings={this.state.currentExerciseSettings}
      updateSettings={this.updateExerciseSettings}
      currentLevel={this.currentLevel()}
      setLevel={this.setLevel}
      autoLevel={this.state.autoLevel}
      setAutoLevel={this.setAutoLevel}
      showComputerKeys={this.state.showComputerKeys}
      setShowComputerKeys={this.setShowComputerKeys}
    />
  }
}
