import * as React from "react"
import classNames from "classnames"

import {Link, NavLink} from "react-router-dom"

import {getSession} from "st/app"
import {FRONTEND_ONLY} from "st/globals"
import {t} from "st/i18n"

import {toggleActive} from "st/components/util"

import pageContainerStyles from "../page_container.module.css"
import commonStyles from "st/components/common.module.css"
import sidebarStyles from "st/components/sidebar.module.css"
import styles from "./songs.module.css"

class SongCell extends React.PureComponent {
  render() {
    let song = this.props.song
    let publishStatus
    let timePlayed

    if (song.publish_status == "draft") {
      publishStatus = <div className={styles.publish_status}>{t("songs.draft")}</div>
    }

    if (song.current_user_time) {
      let minutes = song.current_user_time.time_spent / 60
      let formatted = minutes.toFixed(2).replace(/0+$/, "").replace(/\.$/, "")

      timePlayed = <div className={styles.time_played}>
        {minutes == 1 ?
          t("songs.played_minute", { minutes: formatted }) :
          t("songs.played_minutes", { minutes: formatted })}
      </div>
    }

    return <div className={styles.song_cell}>
      {publishStatus}

      <div className={styles.song_title}>
        <Link to={song.url}>{song.title}</Link>
      </div>
      <div className={styles.song_creator}>
        {song.user.name}
      </div>
      {timePlayed}
      <div className={styles.song_stats}>
        <span>{t("songs.notes", { count: song.notes_count })}</span>
        <span>{t("songs.duration", { beats: song.beats_duration })}</span>
      </div>
    </div>
  }
}


export default class SongsPage extends React.Component {
  constructor(props) {
    super(props)
    this.state = {}
  }

  componentDidMount() {
    this.refreshSongs()
  }

  componentWillUnmount() {
    if (this.request) {
      this.request.abort()
      delete this.request
    }
  }

  refreshSongs() {
    if (FRONTEND_ONLY) {
      this.setState({
        error_message: t("songs.needs_server")
      })
      return
    }

    if (this.state.loading) {
      return
    }

    this.setState({
      loading: true
    })

    let request = new XMLHttpRequest()
    let url = "/songs.json"
    if (this.props.filter) {
      url += `?filter=${this.props.filter}`
    }

    request.open("GET", url)
    request.send()
    request.onload = (e) => {
      delete this.request
      try {
        let res = JSON.parse(request.responseText)
        console.log(res)
        this.setState({
          loading: false,
          songs: res.songs || [],
          mySongs: res.my_songs || [],
        })
      } catch (e) {
        this.setState({loading: false, error_message: t("songs.load_failed")})
      }
    }

    this.request = request
  }

  renderSidebar() {
    return <section className={classNames(sidebarStyles.sidebar, styles.sidebar)}>
      <Link to="/new-song" className={classNames("button", styles.new_song_button)}>{t("songs.create")}</Link>

      <nav>
        <ul>
          <li>
            <NavLink end {...toggleActive} to="/play-along">{t("songs.overview")}</NavLink>
          </li>
          <li>
            <NavLink end {...toggleActive} to="/play-along/recent">{t("songs.recent")}</NavLink>
          </li>
        </ul>
      </nav>
    </section>
  }

  renderMySongs() {
    const session = getSession()

    if (!session.currentUser) {
      return null
    }

    let songList
    if (this.state.mySongs && this.state.mySongs.length) {
      songList = <ul className={styles.song_cell_list}>{this.state.mySongs.map(song =>
        <li key={song.id}>
          <SongCell song={song} key={song.id}/>
        </li>
      )}</ul>
    } else {
      songList = <p className={commonStyles.empty_message}>{t("songs.no_results")}</p>
    }

    if (!songList) {
      songList = <React.Fragment>
        <p>{t("songs.my_songs_empty")}</p>
        <p>
          <Link to="/new-song" className={classNames("button", styles.new_song_button)}>{t("songs.create")}</Link>
        </p>
      </React.Fragment>
    }

    return <section>
      <h2>{t("songs.my_songs")}</h2>
      {songList}
    </section>
  }

  renderOverview() {
    if (this.state.error_message) {
      return <div className={classNames(pageContainerStyles.page_container, styles.page_container)}>
        <p className={commonStyles.empty_message}>{this.state.error_message}</p>
      </div>
    }

    if (!this.state.songs) {
      return <div className={classNames(pageContainerStyles.page_container, styles.page_container)}>{t("songs.loading")}</div>
    }

    let songList

    if (this.state.songs.length) {
      songList = <ul className={styles.song_cell_list}>{this.state.songs.map(song =>
        <li key={song.id}>
          <SongCell song={song} key={song.id}/>
        </li>
      )}</ul>
    } else {
      songList = <p className={commonStyles.empty_message}>{t("songs.no_results")}</p>
    }

    return <section className={classNames(sidebarStyles.content_column, styles.content_column)}>
      <section>
        <h2>{t("songs.songs")}</h2>
      {songList}
      </section>
      {this.renderMySongs()}
    </section>
  }

  renderRecent() {
    if (!this.state.songs) {
      return <div className={classNames(pageContainerStyles.page_container, styles.page_container)}>{t("songs.loading")}</div>
    }

    let songList

    if (this.state.songs.length) {
      songList = <ul className={styles.song_cell_list}>{this.state.songs.map(song =>
        <li key={song.id}>
          <SongCell song={song} key={song.id}/>
        </li>
      )}</ul>
    } else {
      songList = <p className={commonStyles.empty_message}>{t("songs.no_results")}</p>
    }

    return <section className={classNames(sidebarStyles.content_column, styles.content_column)}>
      <section>
        <h2>{t("songs.recent")}</h2>
        {songList}
      </section>
    </section>
  }

  renderContent() {
    switch (this.props.filter) {
      case "recent": {
        return this.renderRecent()
      }
      case "invalid": {
        return <div className={classNames(pageContainerStyles.page_container, styles.page_container)}>
          <h2>{t("not_found.title")}</h2>
          <p>{t("songs.invalid_filter")}</p>
        </div>
      }
      default: {
        return this.renderOverview()
      }
    }
  }

  render() {
    return <div className={classNames(styles.songs_page, sidebarStyles.has_sidebar)}>
      {this.renderSidebar()}
      {this.renderContent()}
    </div>
  }
}
