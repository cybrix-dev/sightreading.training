import {keyCodeToChar} from "st/keyboard_input"

import {CardHolder, SelectAllButton, RevealButton, NextButton} from "st/components/flash_cards/common"
import {t} from "st/i18n"
import {noteLabel} from "st/note_labels"

import * as React from "react"
import {flushSync} from "react-dom"
import classNames from "classnames"
import MersenneTwister from "mersennetwister"
import {shuffled} from "st/util"
import settingsPanelStyles from "st/components/settings_panel.module.css"
import flashCardStyles from "st/components/flash_cards/flash_cards.module.css"
import staffStyles from "st/components/staff.module.css"

import * as types from "prop-types"

export default class NoteMathExercise extends React.PureComponent {
  static exerciseName = t("flash_cards.note_math")
  static exerciseId = "note_math"
  static notes = ["C", "D", "E", "F", "G", "A", "B"]

  static propTypes = {
    settings: types.object.isRequired,
    onHit: types.func.isRequired,
    onMiss: types.func.isRequired,
    onSkip: types.func.isRequired,
  }

  static defaultSettings() {
    return { enabledRoots: this.allRoots(true) }
  }

  static allRoots(enabled) {
    return Object.fromEntries(this.notes.map(note => [note, enabled]))
  }

  static ExerciseOptions = class extends React.PureComponent {
    static propTypes = {
      updateSettings: types.func.isRequired,
    }

    render() {
      let notes = NoteMathExercise.notes
      let settings = this.props.currentSettings

      return <section className={settingsPanelStyles.settings_group}>
        <h4>{t("flash_cards.root_notes")}</h4>
        <div className={settingsPanelStyles.button_group}>
          {notes.map((note) =>
            <label
              key={note}
              className={classNames(flashCardStyles.test_group, {
                [flashCardStyles.selected]: settings.enabledRoots[note]
              })}>
              <input
                type="checkbox"
                checked={settings.enabledRoots[note] || false}
                onChange={(e) => {
                  this.props.updateSettings({
                    ...settings,
                    enabledRoots: {
                      ...settings.enabledRoots,
                      [note]: !settings.enabledRoots[note]
                    }
                  })
                }}
                />
              {noteLabel(note)}
            </label>
          )}
        </div>
        <SelectAllButton
          allSelected={notes.every(note => settings.enabledRoots[note])}
          onSelect={selected => this.props.updateSettings({
            ...settings,
            enabledRoots: NoteMathExercise.allRoots(selected)
          })} />
      </section>
    }
  }

  constructor(props) {
    super(props)
    this.state = {
      cardNumber: 0,
    }
    this.rand = new MersenneTwister()

    // see st/midi_buttons, both are the same as the button for the next card
    let goOn = () => this.state.revealed && this.skipCard()
    this.midiButtons = { play: goOn, next: goOn }
  }

  componentDidMount() {
    this.showNext(this.refreshCards())

    this.upListener = event => {
      let key = keyCodeToChar(event.keyCode)
      if (key == null) {
        return
      }

      if (!this.refs.cardOptions) {
        return
      }

      if (key.match(/^\d$/)) {
        let option = (+key) - 1
        let button = this.refs.cardOptions.children[option]
        if (button) {
          button.click()
        }
      } else {
        for (let button of this.refs.cardOptions.children) {
          if (button.textContent == key.toUpperCase()) {
            button.click()
          }
        }
      }

    }
    window.addEventListener("keyup", this.upListener)
  }


  componentWillUnmount() {
    window.removeEventListener("keyup", this.upListener)
  }


  // The octave doesn't matter. Black keys are always wrong, the cards only ask for
  // the letters
  pressNote(note) {
    // the next note might arrive before React would have updated the card
    flushSync(() => this.checkAnswer(note.replace(/\d+$/, "")))
  }

  componentDidUpdate(prevProps) {
    if (prevProps.settings != this.props.settings) {
      this.refreshCards(() => {
        this.showNext()
      })
    }
  }

  render() {
    let card = this.state.currentCard
    let errorMessage = card ? null : <strong className={flashCardStyles.no_cards_error}>{t("flash_cards.none_enabled")}</strong>

    return <div className="note_math_exercise flash_card_exercise">
      {errorMessage}
      <CardHolder>{this.renderCurrentCard()}</CardHolder>
      {this.renderCardOptions()}
    </div>
  }

  renderCurrentCard() {
    let card = this.state.currentCard

    if (!card) {
      return
    }

    return <div key={this.state.cardNumber} className={flashCardStyles.card_row}>
      <div className={classNames(flashCardStyles.flash_card, {
        [staffStyles.errorshake]: this.state.cardError,
      })}>
        {card.label}
      </div>
    </div>
  }

  renderCardOptions() {
    let card = this.state.currentCard

    if (!card) {
      return
    }

    if (this.state.revealed) {
      return <div className={flashCardStyles.card_options}>
        <p className={flashCardStyles.solution} role="status">
          {card.label} <strong>{noteLabel(card.answer)}</strong>
        </p>
        <NextButton onClick={() => this.skipCard()} />
      </div>
    }

    let options = card.options.map(a =>
      <button
        key={a}
        disabled={this.state.cardMistakes && this.state.cardMistakes[a]}
        onClick={(e) => {
          e.preventDefault()
          this.checkAnswer(a)
        }}
      >{noteLabel(a)}</button>
    )

    return <div className={flashCardStyles.card_options} ref="cardOptions">
      {options}
      <RevealButton onClick={() => this.reveal()} />
    </div>
  }

  reveal() {
    // it was wrong already if there were mistakes
    if (!this.state.cardMistakes) {
      this.props.onMiss()
    }
    this.setState({ revealed: true })
  }

  // the next card after the answer was shown
  skipCard() {
    this.props.onSkip()
    this.showNext()
  }

  normalizeScores() {
    let minScore = Math.min(...this.state.cards.map((c) => c.score))
    minScore -= 1
    if (minScore == 0) {
      return
    }

    for (let card of this.state.cards) {
      card.score -= minScore
    }
  }

  refreshCards(fn) {
    let enabledRoots = this.props.settings.enabledRoots
    let cards = []

    let notes = this.constructor.notes
    let offsets = [1,2,3,4,5,6]

    let roots = []
    for (let key in enabledRoots) {
      if (enabledRoots[key]) {
        let idx = notes.indexOf(key)
        if (idx >= 0) {
          roots.push(idx)
        }
      }
    }

    for (let rootIdx of roots) {
      let note = notes[rootIdx]
      for (let offset of offsets) {
        let answer = notes[(rootIdx + offset) % notes.length]

        cards.push({
          score: 1,
          label: t(`flash_cards.question.${offset + 1}`, { note: noteLabel(note) }),
          answer: answer,
          options: notes,
        })

      }
    }

    this.setState({
      cardOrder: null,
      cards,
    }, fn)
    return cards
  }

  showNext(cards=this.state.cards) {
    if (!cards) {
      this.setState({ currentCard: null })
      return
    }

    let cardOrder = this.state.cardOrder ? [...this.state.cardOrder] : []
    cardOrder = [...cardOrder]

    if (cardOrder.length <= 1) {
      let moreCards = shuffled(cards.map((_, idx) => idx))

      if (moreCards[0] == cardOrder[cardOrder.length - 1]) {
        moreCards.reverse()
      }

      cardOrder = cardOrder.concat(moreCards)
    }

    console.log("pulling from", cardOrder)

    let nextCardIdx = cardOrder.shift()
    let chosenCard = cards[nextCardIdx]

    this.setState({
      cardMistakes: null,
      cardError: false,
      revealed: false,
      cardNumber: this.state.cardNumber + 1,
      currentCard: chosenCard,
      cardOrder
    })
  }

  checkAnswer(answer) {
    if (!this.state.currentCard) {
      return
    }

    if (this.state.revealed) {
      // playing the answer that's shown is another way to go on
      if (answer == this.state.currentCard.answer) {
        this.skipCard()
      }
      return
    }

    if (answer == this.state.currentCard.answer) {
      if (!this.state.cardMistakes) {
        this.state.currentCard.score += 1
        this.normalizeScores()
      }

      this.props.onHit()
      this.showNext()
    } else {
      this.props.onMiss()

      let card = this.state.currentCard
      let cardNumber = this.state.cardNumber

      if (!this.state.cardMistakes) {
        card.score -= 1
        this.normalizeScores()
      }

      this.setState({
        cardMistakes: {...this.state.cardMistakes, [answer]: true},
        cardError: true
      })

      window.setTimeout(() => {
        if (this.state.cardNumber == cardNumber) {
          this.setState({ cardError: false })
        }
      }, 600)
    }
  }

}
