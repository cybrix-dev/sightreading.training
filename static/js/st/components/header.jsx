import * as React from "react"
import * as ReactDOM from "react-dom"
import classNames from "classnames"
import {Link, NavLink} from "react-router-dom"

import {trigger} from "st/events"
import MidiButton from "st/components/midi_button"
import FullscreenButton from "st/components/fullscreen_button"
import {IconDownArrow} from "st/components/icons"

import Lightbox from "st/components/lightbox"

import {getSession} from "st/app"
import {FRONTEND_ONLY} from "st/globals"
import {t} from "st/i18n"
import LanguagePicker from "st/components/language_picker"

import {toggleActive} from "st/components/util"

import styles from "./header.module.css"

class SizedElement extends React.Component {
  constructor(props) {
    super(props)
    this.state = { }
  }

  componentDidMount() {
    this.refreshWidth()

    // it doesn't only change with the window, the name of the midi device needs space too
    this.observer = new ResizeObserver(() => this.refreshWidth())
    this.observer.observe(ReactDOM.findDOMNode(this))
  }

  componentWillUnmount() {
    this.observer.disconnect()
  }

  refreshWidth() {
    let el = ReactDOM.findDOMNode(this)
    let width = el.getBoundingClientRect().width
    if (this.state.width != width) {
      this.setState({
        width: width
      }, function() {
        if (this.props.onWidth) {
          this.props.onWidth(this.state.width)
        }
      })
    }
  }

  render() {
    return <div className={this.props.className}>
      {this.state.width ? this.props.children : null}
    </div>
  }
}

// all links fit next to each other in every language when there's this much space
const LINKS_WIDTH = 1040

export default class Header extends React.Component {
  constructor(props) {
    super(props)
    this.state = {
      menuOpen: false
    }
  }

  renderNavigationMenu() {
    let userLinks = this.getPageLinks()

    let menu = null
    let showMidiButton = !this.state.width || this.state.width < 450


    if (this.state.menuOpen) {
      let accountArea = null
      const session = getSession()

      if (session.currentUser) {
        accountArea = <div className={classNames(styles.account_area, styles.logged_in)}>
          <span className={styles.username}>
            {session.currentUser.username}
          </span>
          <a href="#" onClick={this.props.doLogout}>{t("nav.log_out")}</a>
        </div>
      } else if (!FRONTEND_ONLY) {
        accountArea = <div className={classNames(styles.account_area, styles.logged_out)}>
          <NavLink to="/login" {...toggleActive}>{t("nav.log_in")}</NavLink>
          <NavLink to="/register" {...toggleActive}>{t("nav.register")}</NavLink>
        </div>
      }

      menu = <Lightbox
        key="navigation_menu"
        className={styles.navigation_menu}
        onClick={e => {
          if (e.target.matches("a")) {
            this.setState({ menuOpen: false })
          }
        }}
        onClose={(lb) => {
          this.setState({ menuOpen: false })
        }}
      >
        {accountArea}
        <div className={styles.language_area}><LanguagePicker /></div>
        {showMidiButton ? <div className={styles.midi_button_wrapper}>{this.renderMidiButton()}</div> : null}
        <ul>
          {userLinks.map((link, i) => <li key={i}>{link}</li>)}
        </ul>
      </Lightbox>
    }

    return <div className={styles.menu_toggle}>
      <button type="button" onClick={e => {
        this.setState({ menuOpen: !this.state.menuOpen })
      }}>{t("nav.menu")} {<IconDownArrow width={12}/>}</button>
      {menu ? <div
        onClick={e => this.setState({ menuOpen: false })}
        className={styles.menu_shroud}></div> : null}
      {menu}
    </div>
  }

  renderHorizontalNavigation() {
    let userPanel = null
    let userLinks = this.getPageLinks()

    const session = getSession()

    if (session.currentUser) {
      userPanel = <div className={styles.right_section} key="user_in">
        {session.currentUser.username}
        {" " }
        <a href="#" onClick={this.props.doLogout}>{t("nav.log_out")}</a>
      </div>

    } else if (!FRONTEND_ONLY) { // accounts need the server
      userPanel = <div className={styles.right_section} key="user_out">
        <NavLink to="/login" {...toggleActive}>{t("nav.log_in")}</NavLink>
        {" · "}
        <NavLink to="/register" {...toggleActive}>{t("nav.register")}</NavLink>
      </div>
    }

    return [
      ...userLinks,
      userPanel || <div className={styles.right_section} key="spacer"></div>,
      <LanguagePicker key="language" />,
    ]
  }

  getPageLinks() {
    let links = [
      <NavLink end key="session" to="/session" {...toggleActive}>{t("nav.session")}</NavLink>,
      <NavLink end key="root" to="/" {...toggleActive}>{t("nav.staff")}</NavLink>,
      <NavLink end key="rhythm" to="/rhythm" {...toggleActive}>{t("nav.rhythm")}</NavLink>,
      <NavLink end key="note-run" to="/run" {...toggleActive}>{t("nav.note_run")}</NavLink>,
      <NavLink end key="technique" to="/technique" {...toggleActive}>{t("nav.technique")}</NavLink>,
      <NavLink key="ear-training" to="/ear-training" {...toggleActive}>{t("nav.ear_training")}</NavLink>,
      <NavLink key="flash-cards" to="/flash-cards" {...toggleActive}>{t("nav.flash_cards")}</NavLink>,
      <NavLink key="play-along" to="/play-along" {...toggleActive}>{t("nav.play_along")}</NavLink>,
      <NavLink end key="about" to="/about" {...toggleActive}>{t("nav.guide")}</NavLink>,
    ]

    const session = getSession()

    if (session.currentUser) {
      links.push(<NavLink end key="stats" to="/stats" {...toggleActive}>{t("nav.stats")}</NavLink>)
    }

    return links
  }

  renderMidiButton() {
    return <MidiButton
      midiInput={this.props.midiInput}
      pickMidi={() => {
        trigger(this, "pickMidi")
      }} />
  }

  render() {
    let userPanel = null
    let enableDropdown = this.state.width && this.state.width < LINKS_WIDTH
    let hideMidiButton = !this.state.width || this.state.width < 450

    return <div className={styles.header}>
      <Link to="/" className={styles.logo_link}>
        <img className={styles.logo} src="/static/img/logo.svg" height="35" alt="" />
        <img className={styles.logo_small} src="/static/img/logo-small.svg" height="35" alt="" />
      </Link>

      <SizedElement className={styles.user_links} onWidth={(w) => {
        this.setState({ width: w })
      }}>
        {enableDropdown ? this.renderNavigationMenu() : this.renderHorizontalNavigation()}
      </SizedElement>

      {hideMidiButton ? null : this.renderMidiButton()}
      <FullscreenButton />
    </div>

  }
}
