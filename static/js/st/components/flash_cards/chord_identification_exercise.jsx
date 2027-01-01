
import {
  CardHolder, SelectAllButton, RevealButton, NextButton
} from "st/components/flash_cards/common"
import {LayoutContext} from "st/components/layout_context"

import * as React from "react"
import classNames from "classnames"

import * as types from "prop-types"

import flashCardStyles from "st/components/flash_cards/flash_cards.module.css"
import staffStyles from "st/components/staff.module.css"
import settingsPanelStyles from "st/components/settings_panel.module.css"

import {t} from "st/i18n"
import {noteLabel, chordName, majorKeyLabel} from "st/note_labels"
import {
  CHORD_LEVELS, ChordCardDeck, chordLevelSettings, chordRoots, findChordLevel, levelUpCount,
  loadChordCardSettings, saveChordCardSettings
} from "st/chord_cards"
import NoteList from "st/note_list"

import {KeySignature} from "st/music"

import {GStaff, FStaff, GrandStaff, ChordStaff} from "st/components/staves"

export default class ChordIdentificationExercise extends React.PureComponent {
  // the notes are as big as on the page for reading notes
  static contextType = LayoutContext

  static exerciseName = t("flash_cards.chord_identification")
  static exerciseId = "chord_identification"

  static chordTypes = ["M", "m", "dim"]

  static propTypes = {
    settings: types.object.isRequired,
    onHit: types.func.isRequired,
    onMiss: types.func.isRequired,
    onSkip: types.func.isRequired,
    onNextCard: types.func.isRequired,
  }

  static levels = CHORD_LEVELS.map(level => {
    let keys = level.stage == 0 ?
      majorKeyLabel(new KeySignature(0)) : t("chords.stage", { count: level.stage })

    return {
      name: level.inversions ? t("chords.with_inversions", { keys }) : keys,
      settings: chordLevelSettings(level),
    }
  })

  static findLevel(settings) {
    return findChordLevel(settings)
  }

  static levelUpCount(settings) {
    return levelUpCount(settings)
  }

  static defaultSettings() {
    return loadChordCardSettings()
  }

  static saveSettings(settings) {
    saveChordCardSettings(settings)
  }

  static ExerciseOptions = class extends React.PureComponent {
    static propTypes = {
      updateSettings: types.func.isRequired,
    }

    render() {
      let settings = this.props.currentSettings
      let keys = KeySignature.allKeySignatures()

      return <>
        <section className={settingsPanelStyles.settings_group}>
          <h4>{t("flash_cards.key_signature")}</h4>
          <div className={settingsPanelStyles.button_group}>
            {keys.map(ks => {
              let count = "" + ks.count
              return <label key={ks.name()}>
                <input
                  checked={settings.keySignatures[count] || false}
                  onChange={e =>
                    this.props.updateSettings({
                      ...settings,
                      keySignatures: {
                        ...settings.keySignatures,
                        [count]: !settings.keySignatures[count]
                      }
                    })
                  }
                  type="checkbox" />
                {" "}
                {noteLabel(ks.name())}
              </label>
            })}
          </div>
          <SelectAllButton
            allSelected={keys.every(ks => settings.keySignatures[ks.count])}
            onSelect={selected => this.props.updateSettings({
              ...settings,
              keySignatures: Object.fromEntries(keys.map(ks => [ks.count, selected]))
            })} />
        </section>
        <section className={settingsPanelStyles.settings_group}>
          <h4>{t("flash_cards.inversions")}</h4>
          <label>
            <input
              checked={settings.inversions || false}
              onChange={e =>
                this.props.updateSettings({
                  ...settings,
                  inversions: !settings.inversions
                })
              }
              type="checkbox" />
            {" "}
            {t("flash_cards.enabled")}
          </label>
        </section>
      </>
    }
  }

  constructor(props) {
    super(props)
    this.deck = new ChordCardDeck(props.settings)

    this.state = {
      cardNumber: 1,
    }

    // see st/midi_buttons, both are the same as the button for the next card
    let goOn = () => this.state.revealed && this.skipCard()
    this.midiButtons = { play: goOn, next: goOn }
  }

  componentDidMount() {
    this.setState(this.generateNext())
  }

  componentDidUpdate(prevProps) {
    if (prevProps.settings != this.props.settings) {
      this.deck = new ChordCardDeck(this.props.settings)
      this.setState(this.generateNext())
    }
  }

  render() {
    let card = this.state.currentCard
    let errorMessage = card ? null : <strong className={flashCardStyles.no_cards_error}>{t("flash_cards.none_enabled")}</strong>

    return <div className="flash_card_exercise">
      {errorMessage}
      <CardHolder>{this.renderCurrentCard()}</CardHolder>
      {this.renderCardOptions()}
    </div>
  }

  generateNext() {
    let card = this.deck.next()

    if (!card) {
      return {
        currentCard: null
      }
    }

    return {
      cardNumber: this.state.cardNumber + 1,
      cardError: false,
      cardMistakes: null,
      selectedRoot: null,
      revealed: false,

      currentCard: {
        ...card,
        notes: 3,
        octave: 5,
      }
    }
  }

  renderCurrentCard() {
    let card = this.state.currentCard

    if (!card) {
      return
    }

    let notes = this.cardNotes()

    return <div key={this.state.cardNumber} className={flashCardStyles.card_row}>
      <div className={classNames(flashCardStyles.flash_card, flashCardStyles.staff_card, {
        [staffStyles.errorshake]: this.state.cardError,
      })}>
        <GStaff
          heldNotes={{}}
          notes={new NoteList([notes])}
          keySignature={card.keySignature}
          noteWidth={100}
          noteShaking={false}
          scale={this.context.scale}
        />
      </div>
    </div>
  }

  // from bottom to top
  cardNotes() {
    let {chord, octave, notes, inversion} = this.state.currentCard
    return chord.getRange(octave, notes, inversion)
  }

  renderSolution() {
    let {chord, keySignature} = this.state.currentCard
    let notes = [...this.cardNotes()]
      .map(note => noteLabel(keySignature.enharmonic(note).replace(/\d+$/, "")))

    return <div className={flashCardStyles.card_options}>
      <p className={flashCardStyles.solution} role="status">
        <strong>{chordName(chord)}</strong>
        {" "}
        {notes.join(" – ")}
      </p>
      <NextButton onClick={() => this.skipCard()} />
    </div>
  }

  renderCardOptions() {
    if (!this.state.currentCard) {
      return
    }

    if (this.state.revealed) {
      return this.renderSolution()
    }

    return <div className={flashCardStyles.card_options}>
      {this.renderRoots()}
      {this.renderChordTypes()}
    </div>
  }

  // arranged like the keys on the piano
  renderRoots() {
    let roots = chordRoots(this.props.settings)

    // two names for the same key share their place
    let places = new Map()
    for (let root of roots) {
      let place = `${root.isBlack} ${root.position}`
      places.set(place, [...(places.get(place) || []), root])
    }

    return <div className={flashCardStyles.chord_roots}>
      {[...places].map(([place, roots]) => {
        let [{isBlack, position}] = roots

        return <div
          key={place}
          className={classNames(flashCardStyles.root_place, {
            [flashCardStyles.black]: isBlack
          })}
          // every white key is two columns wide, black keys start in the middle of one
          style={{ gridColumn: `${position * 2 + (isBlack ? 2 : 1)} / span 2`, gridRow: isBlack ? 1 : 2 }}>
          {roots.map(({root}) =>
            <button
              key={root}
              type="button"
              aria-pressed={this.state.selectedRoot == root}
              className={classNames({
                [flashCardStyles.selected]: this.state.selectedRoot == root
              })}
              onClick={() => this.setState({ selectedRoot: root })}
            >{noteLabel(root)}</button>
          )}
        </div>
      })}
    </div>
  }

  renderChordTypes() {
    let {selectedRoot, cardMistakes} = this.state

    return <div className={flashCardStyles.chord_types}>
      {this.constructor.chordTypes.map(type => {
        let answer = `${selectedRoot}${type}`

        return <button
          key={type}
          type="button"
          disabled={!selectedRoot || !!(cardMistakes && cardMistakes[answer])}
          onClick={() => this.checkAnswer(answer)}
        >{t(`chord_type.${type}`)}</button>
      })}

      <RevealButton onClick={() => {
        // it was wrong already if there were mistakes
        if (!cardMistakes) {
          this.props.onMiss()
        }
        this.setState({ revealed: true })
      }} />
    </div>
  }

  // goes on after the solution was shown
  skipCard() {
    this.props.onSkip()
    this.showNext()
  }

  showNext() {
    // there's a new card anyway when the level changes
    if (!this.props.onNextCard()) {
      this.setState(this.generateNext())
    }
  }

  checkAnswer(answer) {
    if (!this.state.currentCard) {
      return
    }

    let card = this.state.currentCard

    let cardAnswer = `${card.chord.root}${card.chord.chordShapeName()}`
    console.log("checking answer", answer, "expected", cardAnswer)

    if (cardAnswer == answer) {
      this.props.onHit()
      this.showNext()
    } else {
      this.props.onMiss()

      let mistakes = this.state.cardMistakes || {}
      mistakes[answer] = true

      this.setState({
        cardMistakes: mistakes,
        cardError: true,
        selectedRoot: null,
      })

      let cardNumber = this.state.cardNumber

      window.setTimeout(() => {
        if (this.state.cardNumber == cardNumber) {
          this.setState({ cardError: false })
        }
      }, 600)
    }

  }
}
