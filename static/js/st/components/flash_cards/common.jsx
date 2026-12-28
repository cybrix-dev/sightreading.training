import {TransitionGroup, CSSTransition} from "react-transition-group"

import * as React from "react"
import * as types from "prop-types"
import classNames from "classnames"

import {t} from "st/i18n"
import styles from "./flash_cards.module.css"

// the notes are as big as on the page for reading notes
export const staffScale = () => window.innerWidth < 1000 ? 0.8 : 1

// for giving up on a card, belongs after the answers to choose from
export function RevealButton(props) {
  return <button type="button" className="outline" {...props}>{t("flash_cards.reveal")}</button>
}

// for going on after that
export function NextButton(props) {
  return <button type="button" autoFocus {...props}>{t("flash_cards.next")}</button>
}

// for a group of checkboxes, selects none of them if all are selected already
export class SelectAllButton extends React.PureComponent {
  static propTypes = {
    allSelected: types.bool.isRequired,
    onSelect: types.func.isRequired, // called with whether to select all or none
  }

  render() {
    let {allSelected, onSelect} = this.props

    return <button
      type="button"
      className={classNames("outline", styles.select_all)}
      onClick={() => onSelect(!allSelected)}>
      {allSelected ? t("flash_cards.select_none") : t("flash_cards.select_all")}
    </button>
  }
}

export class CardHolder extends React.Component {
  render() {
    // render nothing if no card is provided
    if (!this.props.children) {
      return
    }

    return <div className={styles.card_holder}>
      <TransitionGroup component="div" className={styles.transition_group}>
        {this.cardAnimation(this.props.children)}
      </TransitionGroup>
    </div>
  }

  cardAnimation(card) {
    if (card.key == null) {
      throw new Error("Card should have key for card holder")
    }

    return <CSSTransition key={card.key} classNames="show_card" timeout={{enter: 400, exit: 400}}>
      {card}
    </CSSTransition>
  }
}
