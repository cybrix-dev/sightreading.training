import * as React from "react"
import * as types from "prop-types"
import classNames from "classnames"
import MersenneTwister from "mersennetwister"

import {
  CardHolder, RevealButton, NextButton
} from "st/components/flash_cards/common"
import {LayoutContext} from "st/components/layout_context"
import PracticeWeakSetting from "st/components/practice_weak_setting"
import {GStaff, FStaff} from "st/components/staves"

import {
  TASKS, KEY_LEVELS, CLEFS, KeyCardDeck, KeyResults, createCard, cardNotes, answerKeys, answerKey, answerNote,
  revealCard, levelUpCount, loadKeyCardSettings, saveKeyCardSettings
} from "st/key_cards"
import {KeySignature} from "st/music"
import {t} from "st/i18n"
import {
  noteLabel, keyLabel, majorKeyLabel, minorLabelOfKey, minorKeyLabel
} from "st/note_labels"
import NoteList from "st/note_list"

import flashCardStyles from "st/components/flash_cards/flash_cards.module.css"
import settingsPanelStyles from "st/components/settings_panel.module.css"
import staffStyles from "st/components/staff.module.css"
import styles from "./key_exercise.module.css"

const SHAKE_TIME = 600

// how long the solution stays before the next card, longer if it wasn't known
const DONE_TIME = 1000
const DONE_TIME_AFTER_MISTAKE = 2500

const NO_NOTES = new NoteList()

// name of a key without major or minor
function shortKeyName(count, mode) {
  let keySignature = new KeySignature(count)
  return mode == "minor" ? minorLabelOfKey(keySignature) : keyLabel(keySignature)
}

export default class KeyExercise extends React.PureComponent {
  // the notes are as big as on the page for reading notes
  static contextType = LayoutContext

  static exerciseName = t("flash_cards.keys")
  static exerciseId = "keys"
  static hasKeyboard = true

  static propTypes = {
    settings: types.object.isRequired,
    onHit: types.func.isRequired,
    onMiss: types.func.isRequired,
    onSkip: types.func.isRequired,
    onNextCard: types.func.isRequired,
    inSession: types.bool,
  }

  static levels = KEY_LEVELS.map(({stage, mode}) => ({
    name: t(`keys.levels.${mode}`, {
      count: stage,
      sharp: shortKeyName(stage, mode),
      flat: shortKeyName(-stage, mode),
    }),
    settings: { stage, mode },
  }))

  static findLevel(settings) {
    return KEY_LEVELS.findIndex(({stage, mode}) => stage == settings.stage && mode == settings.mode)
  }

  static levelUpCount(settings) {
    return levelUpCount(settings)
  }

  static defaultSettings() {
    return loadKeyCardSettings()
  }

  static saveSettings(settings) {
    saveKeyCardSettings(settings)
  }

  static ExerciseOptions = class extends React.PureComponent {
    static propTypes = {
      updateSettings: types.func.isRequired,
      inSession: types.bool,
    }

    render() {
      let settings = this.props.currentSettings

      return <section className={settingsPanelStyles.settings_group}>
        <h4>{t("keys.task")}</h4>
        <div className={settingsPanelStyles.button_group}>
          {TASKS.map(task =>
            <button
              key={task}
              type="button"
              onClick={() => this.props.updateSettings({...settings, task})}
              className={classNames(settingsPanelStyles.toggle_option, {
                [settingsPanelStyles.active]: settings.task == task
              })}>
              {t(`keys.tasks.${task}`)}
            </button>
          )}
        </div>
        <p className={styles.task_details}>{t(`keys.task_details.${settings.task}`)}</p>
        <PracticeWeakSetting
          inSession={this.props.inSession}
          practiceWeak={settings.practiceWeak}
          setPracticeWeak={practiceWeak => this.props.updateSettings({...settings, practiceWeak})} />
      </section>
    }
  }

  constructor(props) {
    super(props)

    this.rand = new MersenneTwister()
    this.results = new KeyResults()
    this.state = this.startDeck()

    // see st/midi_buttons, both are the same as the button for the next card
    let goOn = () => this.state.card.gaveUp && this.skipCard()
    this.midiButtons = { play: goOn, next: goOn }
  }

  componentDidUpdate(prevProps, prevState) {
    if (prevProps.settings != this.props.settings) {
      clearTimeout(this.nextTimeout)
      this.setState(this.startDeck())
    } else if (prevState.cardNumber == this.state.cardNumber && prevState.card != this.state.card) {
      this.afterAnswer(prevState.card)
    }
  }

  componentWillUnmount() {
    clearTimeout(this.nextTimeout)
    clearTimeout(this.shakeTimeout)
  }

  startDeck() {
    let {settings, inSession} = this.props
    let practiceWeak = settings.practiceWeak || inSession
    this.deck = new KeyCardDeck(settings, this.rand, practiceWeak ? this.results : null)

    return this.nextCard()
  }

  nextCard() {
    let {count, mode, clef} = this.deck.next()

    return {
      cardNumber: this.state ? this.state.cardNumber + 1 : 0,
      card: createCard(count, this.props.settings.task, mode),
      // when recalling it's only used for the solution
      clef: clef || CLEFS[this.rand.int() % CLEFS.length],
      shaking: false,
    }
  }

  // answer: function that takes the card and returns the answered one
  answer(answer) {
    // several notes can arrive before the state is updated
    this.setState(({card}) => ({ card: answer(card) }))
  }

  afterAnswer(prevCard) {
    let {card} = this.state

    if (card.gaveUp) {
      // it was wrong already if there were mistakes
      if (!prevCard.mistake) {
        this.props.onMiss()
      }
      this.results.add(card, false)
      this.deck.repeat(this.deck.last)
      return
    }

    // the card has changed without getting any further, so the answer was wrong
    if (card.phase == prevCard.phase && card.played == prevCard.played) {
      this.setState({ shaking: true })
      clearTimeout(this.shakeTimeout)
      this.shakeTimeout = setTimeout(() => this.setState({ shaking: false }), SHAKE_TIME)
      this.props.onMiss()
    }

    if (card.phase == "done") {
      this.results.add(card, !card.mistake)
      this.props.onHit()

      if (card.mistake) {
        this.deck.repeat(this.deck.last)
      }

      this.nextTimeout = setTimeout(
        () => this.showNext(),
        card.mistake ? DONE_TIME_AFTER_MISTAKE : DONE_TIME
      )
    }
  }

  // goes on after the solution was shown
  skipCard() {
    this.props.onSkip()
    this.showNext()
  }

  showNext() {
    // there's a new card anyway when the level changes
    if (!this.props.onNextCard()) {
      this.setState(this.nextCard())
    }
  }

  pressNote(note) {
    this.answer(card => answerNote(card, note))
  }

  render() {
    return <div className={styles.key_exercise}>
      <CardHolder>{this.renderCard()}</CardHolder>
      {this.renderQuestion()}
      {this.renderAnswer()}
    </div>
  }

  renderCard() {
    let {card, cardNumber, clef, shaking} = this.state
    let Staff = clef == "treble" ? GStaff : FStaff

    // the key signature is the solution when recalling
    let showStaff = card.task != "recall" || card.phase == "done"

    return <div key={cardNumber} className={flashCardStyles.card_row}>
      <div className={classNames(flashCardStyles.flash_card, flashCardStyles.staff_card, styles.card, {
        [staffStyles.errorshake]: shaking,
      })}>
        {showStaff ?
          <Staff
            heldNotes={{}}
            notes={NO_NOTES}
            keySignature={new KeySignature(card.count)}
            noteWidth={100}
            scale={this.context.scale} /> :
          <div className={styles.key_name}>{this.keyName()}</div>
        }
      </div>
    </div>
  }

  keyName() {
    let {count, mode} = this.state.card
    let keySignature = new KeySignature(count)
    return mode == "minor" ? minorKeyLabel(keySignature) : majorKeyLabel(keySignature)
  }

  renderQuestion() {
    let {card} = this.state
    let key = this.keyName()
    let isMinor = card.mode == "minor"
    let question, details

    // knowing the major key is how to find the minor one
    let solution = isMinor ?
      t("keys.minor_solution", { key, major: majorKeyLabel(new KeySignature(card.count)) }) :
      t("keys.solution", { key })

    if (card.phase == "key") {
      question = isMinor ? t("keys.which_minor_key") : t("keys.which_key")
      details = card.revealed ? solution : t("keys.which_key_details")
    } else if (card.gaveUp && card.task == "recognize") {
      question = solution
      details = t("keys.repeated")
    } else if (card.phase == "done") {
      question = key
      details = card.mistake ? t("keys.repeated") : t("keys.correct")
    } else {
      question = isMinor ? t("keys.play_minor_scale", { key }) : t("keys.play_scale", { key })
      details = t("keys.play_scale_details")
    }

    return <div className={styles.question} role="status">
      <strong>{question}</strong>
      <span>{details}</span>
    </div>
  }

  renderAnswer() {
    let {card} = this.state

    return <div className={styles.answer}>
      {card.phase == "key" ? this.renderKeys() : this.renderNotes()}

      {card.gaveUp ?
        <NextButton onClick={() => this.skipCard()} /> :
        <RevealButton
          onClick={() => this.answer(revealCard)}
          // keeps its place so that the notes don't move
          style={{ visibility: card.phase == "done" ? "hidden" : null }} />}
    </div>
  }

  renderKeys() {
    let {card} = this.state

    return answerKeys(card.mode).map(count =>
      <button
        key={count}
        type="button"
        disabled={card.wrongKeys.includes(count)}
        className={classNames({
          [styles.solution]: card.revealed && count == card.count
        })}
        onClick={() => this.answer(card => answerKey(card, count))}
      >{shortKeyName(count, card.mode)}</button>
    )
  }

  // what has been played, and what's missing after a mistake
  renderNotes() {
    let {card} = this.state

    return cardNotes(card).map((note, idx) => {
      let played = idx < card.played.length

      return <span
        key={idx}
        className={classNames(styles.note, { [styles.played]: played })}
      >{played || card.revealed ? noteLabel(note) : "?"}</span>
    })
  }
}
