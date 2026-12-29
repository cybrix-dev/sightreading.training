import * as React from "react"
import * as types from "prop-types"
import {Link} from "react-router-dom"
import classNames from "classnames"

import {POSTURE_CHECKS, loadChecklistOpen, saveChecklistOpen} from "st/posture"
import {t} from "st/i18n"

import styles from "./posture_checklist.module.css"

// Compact pre-practice posture check with collapsible state saved in the browser
export default class PostureChecklist extends React.PureComponent {
  static propTypes = {
    showGuideLink: types.bool,
    className: types.string,
  }

  static defaultProps = {
    showGuideLink: true,
  }

  constructor(props) {
    super(props)
    this.state = {
      open: loadChecklistOpen(),
      checked: {},
    }

    this.toggleOpen = this.toggleOpen.bind(this)
  }

  toggleOpen() {
    this.setState(({open}) => {
      let next = !open
      saveChecklistOpen(next)
      return { open: next }
    })
  }

  toggleItem(id) {
    this.setState(({checked}) => ({
      checked: { ...checked, [id]: !checked[id] }
    }))
  }

  render() {
    let {open, checked} = this.state
    let doneCount = POSTURE_CHECKS.filter(id => checked[id]).length
    let allDone = doneCount == POSTURE_CHECKS.length

    return <section className={classNames(styles.checklist, this.props.className)}>
      <div className={styles.header}>
        <div className={styles.title_group}>
          <strong className={styles.title}>{t("posture.checklist.title")}</strong>
          <span className={classNames(styles.progress, { [styles.done]: allDone })}>
            {allDone
              ? t("posture.checklist.ready")
              : t("posture.checklist.count", { done: doneCount, total: POSTURE_CHECKS.length })}
          </span>
        </div>

        <div className={styles.actions}>
          {this.props.showGuideLink &&
            <Link className={styles.guide_link} to="/guide/posture">{t("posture.checklist.guide")}</Link>}
          <button
            type="button"
            className="outline"
            aria-expanded={open}
            onClick={this.toggleOpen}
          >
            {open ? t("posture.checklist.hide") : t("posture.checklist.show")}
          </button>
        </div>
      </div>

      {open && <ul className={styles.items}>
        {POSTURE_CHECKS.map(id => <li key={id} className={classNames({ [styles.checked]: checked[id] })}>
          <label>
            <input
              type="checkbox"
              checked={!!checked[id]}
              onChange={() => this.toggleItem(id)} />
            <span>{t(`posture.check.${id}`)}</span>
          </label>
        </li>)}
      </ul>}
    </section>
  }
}
