import * as React from "react"
import classNames from "classnames"

import {Link, NavLink, useNavigate} from "react-router-dom"

import {getSession} from "st/app"
import {FRONTEND_ONLY, setTitle} from "st/globals"
import {t} from "st/i18n"
import {toggleActive} from "st/components/util"
import {IconMenu, IconShuffle} from "st/components/icons"

import {
  fetchOnlineCatalog,
  getCachedOnlineCatalog,
  extractCatalogFacets,
  filterAndSortCatalog,
  paginateItems,
  pickRandomSong,
  loadLibraryFilters,
  saveLibraryFilters,
} from "st/midi_catalog"

import {
  supportsDirectoryPicker,
  loadSavedLocalDirectories,
  pickLocalDirectory,
  reconnectLocalDirectory,
  rescanLocalDirectory,
  removeLocalSource,
  importLocalFiles,
  importDroppedDataTransfer,
  getLocalLibrarySnapshot,
  buildFolderTree,
  filterLocalEntries,
  loadRecentMidis,
  clearRecentMidis,
} from "st/midi_local"

import pageContainerStyles from "../page_container.module.css"
import commonStyles from "st/components/common.module.css"
import sidebarStyles from "st/components/sidebar.module.css"
import styles from "./songs.module.css"

const PAGE_SIZE = 24

function formatDuration(seconds) {
  if (!Number.isFinite(seconds) || seconds <= 0) {
    return null
  }
  let total = Math.round(seconds)
  let mins = Math.floor(total / 60)
  let secs = total % 60
  return `${mins}:${String(secs).padStart(2, "0")}`
}

export function formatGradeLabel(gradeBand) {
  if (gradeBand === "8+") {
    return t("songs.grade_8_plus")
  }
  let g = Math.max(0, Math.floor(Number(gradeBand) || 0))
  if (g === 0) {
    return t("songs.grade_initial")
  }
  return t("songs.grade_number", { grade: g })
}

export function formatLevelShortLabel(level) {
  let translated = t(`songs.level_short.${level.level}`)
  if (translated !== `songs.level_short.${level.level}`) {
    return translated
  }
  return level.label || `L${level.level}`
}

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

class OnlineSongCard extends React.PureComponent {
  render() {
    const { song, source } = this.props
    const isReading = source === "reading"
    const primaryLevel = song.levels[song.levels.length - 1]
    const defaultUrl = isReading
      ? `/play-along/reading/${encodeURIComponent(song.id)}`
      : `/play-along/online/${encodeURIComponent(song.id)}/${primaryLevel.level}`
    const duration = formatDuration(song.durationSeconds)

    return <div className={styles.midi_card}>
      <div className={styles.midi_card_top}>
        <span className={styles.grade_badge} title={t("songs.difficulty_value", { value: song.difficulty.toFixed(1) })}>
          {formatGradeLabel(song.gradeBand)}
        </span>
        {song.era ? <span className={styles.meta_tag}>{song.era}</span> : null}
        {song.key ? <span className={styles.meta_tag}>{song.key}</span> : null}
        {song.timeSignature ? <span className={styles.meta_tag}>{song.timeSignature}</span> : null}
      </div>

      <div className={styles.song_title}>
        <Link to={defaultUrl}>{song.title}</Link>
      </div>

      {!isReading && song.composer ? (
        <div className={styles.song_creator}>{song.composer}</div>
      ) : null}

      <div className={styles.midi_card_stats}>
        <span>{t("songs.notes", { count: song.notes })}</span>
        {duration ? <span>{duration}</span> : null}
        <span>{t("songs.bpm_short", { bpm: song.tempoBpm })}</span>
      </div>

      {!isReading && song.levels.length > 1 ? (
        <div className={styles.level_links}>
          {song.levels.map(lvl => (
            <Link
              key={lvl.level}
              to={`/play-along/online/${encodeURIComponent(song.id)}/${lvl.level}`}
              className={styles.level_pill}
              title={`${lvl.label} (${t("songs.difficulty_value", { value: lvl.difficulty.toFixed(1) })})`}
            >
              <span className={styles.level_num}>{lvl.level}</span>
              <span className={styles.level_name}>{formatLevelShortLabel(lvl)}</span>
            </Link>
          ))}
        </div>
      ) : null}

      {!isReading && (song.license || song.attribution) ? (
        <div className={styles.card_license} title={song.attribution || song.license}>
          {song.license}
        </div>
      ) : null}
    </div>
  }
}

class FolderTreeNode extends React.Component {
  render() {
    const { node, depth, expandedPaths, onTogglePath, sourceId } = this.props
    const key = `${sourceId}:${node.path}`
    const isRoot = depth === 0
    const isExpanded = isRoot ? expandedPaths[key] !== false : !!expandedPaths[key]

    return <div className={styles.tree_node}>
      {!isRoot ? (
        <button
          type="button"
          className={styles.tree_folder_row}
          style={{ paddingLeft: `${(depth - 1) * 18 + 8}px` }}
          onClick={() => onTogglePath(key, !isExpanded)}
        >
          <span className={styles.tree_chevron}>{isExpanded ? "▾" : "▸"}</span>
          <span className={styles.tree_folder_name}>{node.name}</span>
          <span className={styles.tree_count}>{node.fileCount}</span>
        </button>
      ) : null}

      {isExpanded ? (
        <div className={styles.tree_children}>
          {node.folders.map(sub => (
            <FolderTreeNode
              key={sub.path}
              node={sub}
              depth={depth + 1}
              sourceId={sourceId}
              expandedPaths={expandedPaths}
              onTogglePath={onTogglePath}
            />
          ))}
          {node.files.map(entry => (
            <Link
              key={entry.id}
              to={`/play-along/local/${encodeURIComponent(entry.id)}`}
              className={styles.tree_file_row}
              style={{ paddingLeft: `${depth * 18 + 12}px` }}
            >
              <span className={styles.tree_file_title}>{entry.title}</span>
              <span className={styles.tree_file_ext}>{entry.fileName}</span>
            </Link>
          ))}
        </div>
      ) : null}
    </div>
  }
}

class SongsPageInner extends React.Component {
  constructor(props) {
    super(props)

    this.folderInputRef = React.createRef()
    this.filesInputRef = React.createRef()

    const localSnapshot = getLocalLibrarySnapshot()
    const savedFilters = loadLibraryFilters()

    this.state = {
      sidebarOpen: false,

      // Server songs (backend mode)
      loading: false,
      songs: null,
      mySongs: null,
      error_message: null,

      // Online catalogs (quest-piano-catalog)
      onlineCatalog: getCachedOnlineCatalog("online"),
      onlineLoading: false,
      onlineError: null,
      onlineQuery: savedFilters.onlineQuery,
      onlineGrade: savedFilters.onlineGrade,
      onlineEra: savedFilters.onlineEra,
      onlineSort: savedFilters.onlineSort,
      onlinePage: savedFilters.onlinePage,

      readingCatalog: getCachedOnlineCatalog("reading"),
      readingLoading: false,
      readingError: null,
      readingQuery: savedFilters.readingQuery,
      readingGrade: savedFilters.readingGrade,
      readingKey: savedFilters.readingKey,
      readingTime: savedFilters.readingTime,
      readingSort: savedFilters.readingSort,
      readingPage: savedFilters.readingPage,

      // Local folders
      localSources: localSnapshot.sources,
      localEntries: localSnapshot.entries,
      localLoading: false,
      localError: null,
      localQuery: savedFilters.localQuery,
      expandedPaths: savedFilters.expandedPaths,
      dragOver: false,

      // Recent external MIDIs
      recentMidis: loadRecentMidis(),
    }

    this.handleToggleTreePath = this.handleToggleTreePath.bind(this)
  }

  componentDidMount() {
    setTitle(t("nav.play_along"))
    this.loadActiveTab()
    this.initSavedLocalFolders()
  }

  componentDidUpdate(prevProps, prevState) {
    if (prevProps.filter !== this.props.filter) {
      this.setState({ sidebarOpen: false })
      this.loadActiveTab()
    }

    if (
      prevState.onlineQuery !== this.state.onlineQuery ||
      prevState.onlineGrade !== this.state.onlineGrade ||
      prevState.onlineEra !== this.state.onlineEra ||
      prevState.onlineSort !== this.state.onlineSort ||
      prevState.onlinePage !== this.state.onlinePage ||
      prevState.readingQuery !== this.state.readingQuery ||
      prevState.readingGrade !== this.state.readingGrade ||
      prevState.readingKey !== this.state.readingKey ||
      prevState.readingTime !== this.state.readingTime ||
      prevState.readingSort !== this.state.readingSort ||
      prevState.readingPage !== this.state.readingPage ||
      prevState.localQuery !== this.state.localQuery ||
      prevState.expandedPaths !== this.state.expandedPaths
    ) {
      saveLibraryFilters(this.state)
    }
  }

  componentWillUnmount() {
    this.unmounted = true
    if (this.request) {
      this.request.abort()
      delete this.request
    }
  }

  loadActiveTab() {
    const tab = this.activeTab()
    if (tab === "online") {
      this.loadOnlineCatalog("online")
    } else if (tab === "reading") {
      this.loadOnlineCatalog("reading")
    } else if (tab === "recent") {
      this.setState({ recentMidis: loadRecentMidis() })
      if (!FRONTEND_ONLY) {
        this.refreshServerSongs()
      }
    } else if (tab === "server") {
      this.refreshServerSongs()
    }
  }

  activeTab() {
    const f = this.props.filter
    if (!f) {
      return FRONTEND_ONLY ? "online" : "server"
    }
    return f
  }

  async initSavedLocalFolders() {
    try {
      let snap = await loadSavedLocalDirectories()
      if (!this.unmounted) {
        this.setState({
          localSources: snap.sources,
          localEntries: snap.entries,
        })
      }
    } catch (e) {
      // Ignore IndexedDB unavailability
    }
  }

  async loadOnlineCatalog(sourceId, forceRefresh = false) {
    const isReading = sourceId === "reading"
    const catKey = isReading ? "readingCatalog" : "onlineCatalog"
    const loadingKey = isReading ? "readingLoading" : "onlineLoading"
    const errKey = isReading ? "readingError" : "onlineError"

    if (!forceRefresh && (this.state[catKey] || this.state[loadingKey])) {
      return
    }

    this.setState({ [loadingKey]: true, [errKey]: null })
    try {
      let catalog = await fetchOnlineCatalog(sourceId, { forceRefresh })
      if (!this.unmounted) {
        this.setState({
          [catKey]: catalog,
          [loadingKey]: false,
          [errKey]: null,
        })
      }
    } catch (err) {
      if (!this.unmounted) {
        this.setState({
          [loadingKey]: false,
          [errKey]: err?.message || t("songs.load_failed"),
        })
      }
    }
  }

  refreshServerSongs() {
    if (FRONTEND_ONLY) {
      this.setState({
        error_message: t("songs.needs_server"),
      })
      return
    }

    if (this.state.loading) {
      return
    }

    this.setState({ loading: true, error_message: null })

    let request = new XMLHttpRequest()
    let url = "/songs.json"
    if (this.props.filter === "recent") {
      url += "?filter=recent"
    }

    request.open("GET", url)
    request.send()
    request.onload = () => {
      delete this.request
      if (this.unmounted) return
      try {
        let res = JSON.parse(request.responseText)
        this.setState({
          loading: false,
          songs: res.songs || [],
          mySongs: res.my_songs || [],
        })
      } catch (e) {
        this.setState({ loading: false, error_message: t("songs.load_failed") })
      }
    }

    this.request = request
  }

  async handlePickDirectory() {
    if (!supportsDirectoryPicker()) {
      this.folderInputRef.current?.click()
      return
    }

    this.setState({ localLoading: true, localError: null })
    try {
      let snap = await pickLocalDirectory()
      if (!this.unmounted) {
        this.setState({
          localSources: snap.sources,
          localEntries: snap.entries,
          localLoading: false,
        })
      }
    } catch (err) {
      if (this.unmounted) return
      // User canceling the picker is not an error
      if (err && err.name === "AbortError") {
        this.setState({ localLoading: false })
        return
      }
      this.setState({
        localLoading: false,
        localError: err?.message || t("songs.local_scan_failed"),
      })
    }
  }

  handleFolderInputChange(e) {
    let files = e.target.files
    if (!files || !files.length) return
    let snap = importLocalFiles(files)
    e.target.value = ""
    this.setState({
      localSources: snap.sources,
      localEntries: snap.entries,
      localError: snap.entries.length ? null : t("songs.local_no_midi_in_selection"),
    })
  }

  handleFilesInputChange(e) {
    let files = e.target.files
    if (!files || !files.length) return
    let snap = importLocalFiles(files, { sourceName: t("songs.local_imported_files") })
    e.target.value = ""
    this.setState({
      localSources: snap.sources,
      localEntries: snap.entries,
      localError: snap.entries.length ? null : t("songs.local_no_midi_in_selection"),
    })
  }

  async handleDrop(e) {
    e.preventDefault()
    this.setState({ dragOver: false, localLoading: true, localError: null })
    try {
      let prevCount = this.state.localEntries.length
      let snap = await importDroppedDataTransfer(e.dataTransfer, {
        sourceName: t("songs.local_imported_files"),
      })
      if (!this.unmounted) {
        this.setState({
          localSources: snap.sources,
          localEntries: snap.entries,
          localLoading: false,
          localError:
            snap.entries.length === prevCount && !snap.entries.length
              ? t("songs.local_no_midi_in_selection")
              : null,
        })
      }
    } catch (err) {
      if (!this.unmounted) {
        this.setState({
          localLoading: false,
          localError: err?.message || t("songs.local_scan_failed"),
        })
      }
    }
  }

  async handleReconnectSource(sourceId) {
    this.setState({ localLoading: true, localError: null })
    try {
      let snap = await reconnectLocalDirectory(sourceId)
      if (!this.unmounted) {
        this.setState({
          localSources: snap.sources,
          localEntries: snap.entries,
          localLoading: false,
        })
      }
    } catch (err) {
      if (!this.unmounted) {
        this.setState({
          localLoading: false,
          localError: err?.message || t("songs.local_scan_failed"),
        })
      }
    }
  }

  async handleRescanSource(sourceId) {
    this.setState({ localLoading: true, localError: null })
    try {
      let snap = await rescanLocalDirectory(sourceId)
      if (!this.unmounted) {
        this.setState({
          localSources: snap.sources,
          localEntries: snap.entries,
          localLoading: false,
        })
      }
    } catch (err) {
      if (!this.unmounted) {
        this.setState({
          localLoading: false,
          localError: err?.message || t("songs.local_scan_failed"),
        })
      }
    }
  }

  async handleRemoveSource(sourceId) {
    let snap = await removeLocalSource(sourceId)
    if (!this.unmounted) {
      this.setState({
        localSources: snap.sources,
        localEntries: snap.entries,
      })
    }
  }

  handleToggleTreePath(key, open) {
    this.setState(prev => ({
      expandedPaths: {
        ...prev.expandedPaths,
        [key]: open,
      },
    }))
  }

  handleExpandCollapseAll(sourceId, tree, open) {
    let updates = {}
    const walk = node => {
      if (node.path) {
        updates[`${sourceId}:${node.path}`] = open
      }
      for (let sub of node.folders) {
        walk(sub)
      }
    }
    walk(tree)
    this.setState(prev => ({
      expandedPaths: {
        ...prev.expandedPaths,
        ...updates,
      },
    }))
  }

  handleOpenRandom(songs, source) {
    let picked = pickRandomSong(songs)
    if (!picked) return
    if (source === "reading") {
      this.props.navigate(`/play-along/reading/${encodeURIComponent(picked.id)}`)
    } else {
      let level = picked.levels[0]?.level || 1
      this.props.navigate(`/play-along/online/${encodeURIComponent(picked.id)}/${level}`)
    }
  }

  renderSidebar() {
    const tab = this.activeTab()
    const localCount = this.state.localEntries.length

    return <section className={classNames(sidebarStyles.sidebar, styles.sidebar)}>
      {!FRONTEND_ONLY ? (
        <Link to="/new-song" className={classNames("button", styles.new_song_button)}>
          {t("songs.create")}
        </Link>
      ) : null}

      <div className={sidebarStyles.nav_header}>{t("songs.midi_library")}</div>
      <nav>
        <ul>
          <li>
            <NavLink
              end
              className={({ isActive }) =>
                isActive || (FRONTEND_ONLY && tab === "online") ? "active" : undefined
              }
              to="/play-along/online"
            >
              {t("songs.online_songs")}
            </NavLink>
          </li>
          <li>
            <NavLink end {...toggleActive} to="/play-along/reading">
              {t("songs.online_reading")}
            </NavLink>
          </li>
          <li>
            <NavLink end {...toggleActive} to="/play-along/local">
              {t("songs.local_folders")}
              {localCount > 0 ? <span className={styles.nav_badge}>{localCount}</span> : null}
            </NavLink>
          </li>
          <li>
            <NavLink end {...toggleActive} to="/play-along/recent">
              {t("songs.recent")}
            </NavLink>
          </li>
          {!FRONTEND_ONLY ? (
            <li>
              <NavLink end {...toggleActive} to="/play-along">
                {t("songs.overview")}
              </NavLink>
            </li>
          ) : null}
        </ul>
      </nav>
    </section>
  }

  renderMobileToggle() {
    return <div className={styles.mobile_bar}>
      <button
        type="button"
        className={classNames("outline", sidebarStyles.toggle_sidebar_button, styles.icon_button)}
        onClick={() => this.setState(s => ({ sidebarOpen: !s.sidebarOpen }))}
      >
        <IconMenu width={16} />
        {t("songs.midi_library")}
      </button>
    </div>
  }

  renderPagination(pageInfo, onPageChange) {
    if (pageInfo.totalPages <= 1) {
      return null
    }

    return <div className={styles.pagination}>
      <button
        type="button"
        className="outline"
        disabled={pageInfo.page <= 1}
        onClick={() => {
          onPageChange(pageInfo.page - 1)
          window.scrollTo?.(0, 0)
        }}
      >
        {t("songs.prev_page")}
      </button>
      <span className={styles.page_status}>
        {t("songs.page_of", { page: pageInfo.page, total: pageInfo.totalPages })}
      </span>
      <button
        type="button"
        className="outline"
        disabled={pageInfo.page >= pageInfo.totalPages}
        onClick={() => {
          onPageChange(pageInfo.page + 1)
          window.scrollTo?.(0, 0)
        }}
      >
        {t("songs.next_page")}
      </button>
    </div>
  }

  renderOnlineSongs() {
    const {
      onlineCatalog,
      onlineLoading,
      onlineError,
      onlineQuery,
      onlineGrade,
      onlineEra,
      onlineSort,
      onlinePage,
    } = this.state

    const allSongs = onlineCatalog?.songs || []
    const facets = extractCatalogFacets(allSongs)
    const filtered = filterAndSortCatalog(allSongs, {
      query: onlineQuery,
      grade: onlineGrade,
      era: onlineEra,
      sort: onlineSort,
    })
    const pageInfo = paginateItems(filtered, onlinePage, PAGE_SIZE)

    return <section className={classNames(sidebarStyles.content_column, styles.content_column)}>
      {this.renderMobileToggle()}
      <div className={styles.section_header}>
        <div>
          <h2>{t("songs.online_songs_title")}</h2>
          <p className={styles.section_subtitle}>
            {t("songs.online_songs_subtitle")}{" "}
            <a href="https://github.com/JeremyAley/quest-piano-catalog" target="_blank" rel="noreferrer">
              quest-piano-catalog
            </a>
          </p>
        </div>
        <div className={styles.header_actions}>
          {filtered.length > 0 ? (
            <button
              type="button"
              className={styles.icon_button}
              onClick={() => this.handleOpenRandom(filtered, "online")}
            >
              <IconShuffle width={15} />
              {t("songs.random_piece")}
            </button>
          ) : null}
          <button
            type="button"
            className="outline"
            disabled={onlineLoading}
            onClick={() => this.loadOnlineCatalog("online", true)}
          >
            {t("songs.refresh")}
          </button>
        </div>
      </div>

      {onlineError ? (
        <div className={styles.error_box}>
          {t("songs.online_load_failed")} ({onlineError})
        </div>
      ) : null}

      {onlineLoading && !onlineCatalog ? (
        <p className={styles.status_message}>{t("songs.loading")}</p>
      ) : null}

      {onlineCatalog ? (
        <>
          <div className={styles.filter_bar}>
            <input
              type="search"
              className={styles.search_input}
              value={onlineQuery}
              placeholder={t("songs.search_placeholder")}
              onChange={e => this.setState({ onlineQuery: e.target.value, onlinePage: 1 })}
            />

            <select
              className={styles.filter_select}
              value={onlineGrade}
              aria-label={t("songs.filter_grade")}
              onChange={e => this.setState({ onlineGrade: e.target.value, onlinePage: 1 })}
            >
              <option value="all">{t("songs.all_grades")}</option>
              {facets.grades.filter(g => g < 8).map(g => (
                <option key={g} value={String(g)}>{formatGradeLabel(g)}</option>
              ))}
              {facets.grades.some(g => g >= 8) ? (
                <option value="8+">{formatGradeLabel("8+")}</option>
              ) : null}
            </select>

            {facets.eras.length > 0 ? (
              <select
                className={styles.filter_select}
                value={onlineEra}
                aria-label={t("songs.filter_era")}
                onChange={e => this.setState({ onlineEra: e.target.value, onlinePage: 1 })}
              >
                <option value="all">{t("songs.all_eras")}</option>
                {facets.eras.map(era => (
                  <option key={era} value={era}>{era}</option>
                ))}
              </select>
            ) : null}

            <select
              className={styles.filter_select}
              value={onlineSort}
              aria-label={t("songs.sort_label")}
              onChange={e => this.setState({ onlineSort: e.target.value, onlinePage: 1 })}
            >
              <option value="difficulty_asc">{t("songs.sort.difficulty_asc")}</option>
              <option value="difficulty_desc">{t("songs.sort.difficulty_desc")}</option>
              <option value="known">{t("songs.sort.known")}</option>
              <option value="title">{t("songs.sort.title")}</option>
              <option value="composer">{t("songs.sort.composer")}</option>
            </select>

            <span className={styles.result_count}>
              {t("songs.pieces_count", { count: filtered.length })}
            </span>
          </div>

          {pageInfo.items.length ? (
            <>
              <ul className={styles.midi_card_grid}>
                {pageInfo.items.map(song => (
                  <li key={song.id}>
                    <OnlineSongCard song={song} source="online" />
                  </li>
                ))}
              </ul>
              {this.renderPagination(pageInfo, p => this.setState({ onlinePage: p }))}
            </>
          ) : (
            <p className={commonStyles.empty_message}>{t("songs.no_results")}</p>
          )}
        </>
      ) : null}
    </section>
  }

  renderOnlineReading() {
    const {
      readingCatalog,
      readingLoading,
      readingError,
      readingQuery,
      readingGrade,
      readingKey,
      readingTime,
      readingSort,
      readingPage,
    } = this.state

    const allSongs = readingCatalog?.songs || []
    const facets = extractCatalogFacets(allSongs)
    const filtered = filterAndSortCatalog(allSongs, {
      query: readingQuery,
      grade: readingGrade,
      key: readingKey,
      time: readingTime,
      sort: readingSort,
    })
    const pageInfo = paginateItems(filtered, readingPage, PAGE_SIZE)

    return <section className={classNames(sidebarStyles.content_column, styles.content_column)}>
      {this.renderMobileToggle()}
      <div className={styles.section_header}>
        <div>
          <h2>{t("songs.online_reading_title")}</h2>
          <p className={styles.section_subtitle}>
            {t("songs.online_reading_subtitle")}
          </p>
        </div>
        <div className={styles.header_actions}>
          {filtered.length > 0 ? (
            <button
              type="button"
              className={styles.icon_button}
              onClick={() => this.handleOpenRandom(filtered, "reading")}
            >
              <IconShuffle width={15} />
              {t("songs.random_reading")}
            </button>
          ) : null}
          <button
            type="button"
            className="outline"
            disabled={readingLoading}
            onClick={() => this.loadOnlineCatalog("reading", true)}
          >
            {t("songs.refresh")}
          </button>
        </div>
      </div>

      {readingError ? (
        <div className={styles.error_box}>
          {t("songs.online_load_failed")} ({readingError})
        </div>
      ) : null}

      {readingLoading && !readingCatalog ? (
        <p className={styles.status_message}>{t("songs.loading")}</p>
      ) : null}

      {readingCatalog ? (
        <>
          <div className={styles.grade_tabs}>
            <button
              type="button"
              className={classNames(styles.grade_tab, { [styles.active]: readingGrade === "all" })}
              onClick={() => this.setState({ readingGrade: "all", readingPage: 1 })}
            >
              {t("songs.all_grades")}
            </button>
            {facets.grades.map(g => (
              <button
                key={g}
                type="button"
                className={classNames(styles.grade_tab, { [styles.active]: readingGrade === String(g) })}
                onClick={() => this.setState({ readingGrade: String(g), readingPage: 1 })}
              >
                {formatGradeLabel(g)}
              </button>
            ))}
          </div>

          <div className={styles.filter_bar}>
            <input
              type="search"
              className={styles.search_input}
              value={readingQuery}
              placeholder={t("songs.search_placeholder")}
              onChange={e => this.setState({ readingQuery: e.target.value, readingPage: 1 })}
            />

            {facets.keys.length > 0 ? (
              <select
                className={styles.filter_select}
                value={readingKey}
                aria-label={t("songs.filter_key")}
                onChange={e => this.setState({ readingKey: e.target.value, readingPage: 1 })}
              >
                <option value="all">{t("songs.all_keys")}</option>
                {facets.keys.map(k => (
                  <option key={k} value={k}>{k}</option>
                ))}
              </select>
            ) : null}

            {facets.times.length > 0 ? (
              <select
                className={styles.filter_select}
                value={readingTime}
                aria-label={t("songs.filter_time")}
                onChange={e => this.setState({ readingTime: e.target.value, readingPage: 1 })}
              >
                <option value="all">{t("songs.all_times")}</option>
                {facets.times.map(ts => (
                  <option key={ts} value={ts}>{ts}</option>
                ))}
              </select>
            ) : null}

            <span className={styles.result_count}>
              {t("songs.pieces_count", { count: filtered.length })}
            </span>
          </div>

          {pageInfo.items.length ? (
            <>
              <ul className={styles.midi_card_grid}>
                {pageInfo.items.map(song => (
                  <li key={song.id}>
                    <OnlineSongCard song={song} source="reading" />
                  </li>
                ))}
              </ul>
              {this.renderPagination(pageInfo, p => this.setState({ readingPage: p }))}
            </>
          ) : (
            <p className={commonStyles.empty_message}>{t("songs.no_results")}</p>
          )}
        </>
      ) : null}
    </section>
  }

  renderLocalFolders() {
    const {
      localSources,
      localEntries,
      localLoading,
      localError,
      localQuery,
      expandedPaths,
      dragOver,
    } = this.state

    const hasSearch = localQuery.trim().length > 0
    const matchingEntries = hasSearch ? filterLocalEntries(localEntries, localQuery) : localEntries

    return <section
      className={classNames(sidebarStyles.content_column, styles.content_column, {
        [styles.drag_over]: dragOver,
      })}
      onDragOver={e => {
        e.preventDefault()
        if (!dragOver) this.setState({ dragOver: true })
      }}
      onDragLeave={e => {
        if (e.currentTarget === e.target) {
          this.setState({ dragOver: false })
        }
      }}
      onDrop={e => this.handleDrop(e)}
    >
      {this.renderMobileToggle()}
      <div className={styles.section_header}>
        <div>
          <h2>{t("songs.local_title")}</h2>
          <p className={styles.section_subtitle}>{t("songs.local_subtitle")}</p>
        </div>
        <div className={styles.header_actions}>
          <button
            type="button"
            disabled={localLoading}
            onClick={() => this.handlePickDirectory()}
          >
            {t("songs.local_open_folder")}
          </button>
          <button
            type="button"
            className="outline"
            disabled={localLoading}
            onClick={() => this.filesInputRef.current?.click()}
          >
            {t("songs.local_add_files")}
          </button>
        </div>
      </div>

      {/* Hidden inputs for folder fallback & individual file picking */}
      <input
        ref={this.folderInputRef}
        type="file"
        webkitdirectory=""
        directory=""
        multiple
        accept=".mid,.midi"
        style={{ display: "none" }}
        onChange={e => this.handleFolderInputChange(e)}
      />
      <input
        ref={this.filesInputRef}
        type="file"
        multiple
        accept=".mid,.midi"
        style={{ display: "none" }}
        onChange={e => this.handleFilesInputChange(e)}
      />

      {localError ? <div className={styles.error_box}>{localError}</div> : null}
      {localLoading ? <p className={styles.status_message}>{t("songs.local_scanning")}</p> : null}

      {localSources.length === 0 ? (
        <div className={styles.drop_empty_box}>
          <p>{t("songs.local_empty_hint")}</p>
          <p className={styles.drop_hint}>{t("songs.local_drop_hint")}</p>
        </div>
      ) : (
        <>
          <div className={styles.local_sources_list}>
            {localSources.map(src => (
              <div key={src.id} className={styles.local_source_row}>
                <div className={styles.local_source_info}>
                  <strong>{src.name}</strong>
                  <span className={styles.local_source_meta}>
                    {src.needsPermission
                      ? t("songs.local_needs_permission")
                      : t("songs.local_files_count", { count: src.fileCount })}
                  </span>
                </div>
                <div className={styles.local_source_actions}>
                  {src.needsPermission ? (
                    <button
                      type="button"
                      onClick={() => this.handleReconnectSource(src.id)}
                    >
                      {t("songs.local_unlock")}
                    </button>
                  ) : src.kind === "directory-handle" ? (
                    <button
                      type="button"
                      className="outline"
                      onClick={() => this.handleRescanSource(src.id)}
                    >
                      {t("songs.local_rescan")}
                    </button>
                  ) : null}
                  <button
                    type="button"
                    className="outline"
                    onClick={() => this.handleRemoveSource(src.id)}
                  >
                    {t("songs.local_remove")}
                  </button>
                </div>
              </div>
            ))}
          </div>

          {localEntries.length > 0 ? (
            <>
              <div className={styles.filter_bar}>
                <input
                  type="search"
                  className={styles.search_input}
                  value={localQuery}
                  placeholder={t("songs.local_search_placeholder")}
                  onChange={e => this.setState({ localQuery: e.target.value })}
                />
                <span className={styles.result_count}>
                  {t("songs.local_files_count", { count: matchingEntries.length })}
                </span>
              </div>

              {hasSearch ? (
                matchingEntries.length ? (
                  <ul className={styles.local_search_results}>
                    {matchingEntries.map(entry => (
                      <li key={entry.id}>
                        <Link
                          to={`/play-along/local/${encodeURIComponent(entry.id)}`}
                          className={styles.local_search_row}
                        >
                          <span className={styles.tree_file_title}>{entry.title}</span>
                          <span className={styles.local_path_meta}>
                            {entry.sourceName}
                            {entry.folder ? ` / ${entry.folder}` : ""}
                          </span>
                        </Link>
                      </li>
                    ))}
                  </ul>
                ) : (
                  <p className={commonStyles.empty_message}>{t("songs.no_results")}</p>
                )
              ) : (
                localSources
                  .filter(src => !src.needsPermission && src.fileCount > 0)
                  .map(src => {
                    let srcEntries = localEntries.filter(e => e.sourceId === src.id)
                    let tree = buildFolderTree(srcEntries, src.name)
                    let hasSubfolders = tree.folders.length > 0

                    return <div key={src.id} className={styles.folder_tree_box}>
                      <div className={styles.folder_tree_header}>
                        <h3>{src.name}</h3>
                        {hasSubfolders ? (
                          <div className={styles.tree_header_actions}>
                            <button
                              type="button"
                              className="outline"
                              onClick={() => this.handleExpandCollapseAll(src.id, tree, true)}
                            >
                              {t("songs.local_expand_all")}
                            </button>
                            <button
                              type="button"
                              className="outline"
                              onClick={() => this.handleExpandCollapseAll(src.id, tree, false)}
                            >
                              {t("songs.local_collapse_all")}
                            </button>
                          </div>
                        ) : null}
                      </div>

                      <FolderTreeNode
                        node={tree}
                        depth={0}
                        sourceId={src.id}
                        expandedPaths={expandedPaths}
                        onTogglePath={this.handleToggleTreePath}
                      />
                    </div>
                  })
              )}
            </>
          ) : null}
        </>
      )}
    </section>
  }

  renderRecent() {
    const { recentMidis } = this.state

    return <section className={classNames(sidebarStyles.content_column, styles.content_column)}>
      {this.renderMobileToggle()}
      <div className={styles.section_header}>
        <h2>{t("songs.recent")}</h2>
        {recentMidis.length > 0 ? (
          <button
            type="button"
            className="outline"
            onClick={() => {
              clearRecentMidis()
              this.setState({ recentMidis: [] })
            }}
          >
            {t("songs.clear_recent")}
          </button>
        ) : null}
      </div>

      {recentMidis.length > 0 ? (
        <ul className={styles.midi_card_grid}>
          {recentMidis.map(item => (
            <li key={item.key}>
              <div className={styles.midi_card}>
                <div className={styles.midi_card_top}>
                  <span className={styles.meta_tag}>
                    {t(`songs.source.${item.source}`)}
                  </span>
                  {item.gradeBand != null ? (
                    <span className={styles.grade_badge}>
                      {formatGradeLabel(item.gradeBand)}
                    </span>
                  ) : null}
                  {item.levelLabel ? (
                    <span className={styles.meta_tag}>{item.levelLabel}</span>
                  ) : null}
                </div>
                <div className={styles.song_title}>
                  <Link to={item.url}>{item.title}</Link>
                </div>
                {item.subtitle ? (
                  <div className={styles.song_creator}>{item.subtitle}</div>
                ) : null}
              </div>
            </li>
          ))}
        </ul>
      ) : FRONTEND_ONLY ? (
        <p className={commonStyles.empty_message}>{t("songs.recent_empty")}</p>
      ) : null}

      {!FRONTEND_ONLY && this.state.songs ? (
        <section className={styles.server_recent_section}>
          <h3>{t("songs.songs")}</h3>
          {this.state.songs.length ? (
            <ul className={styles.song_cell_list}>
              {this.state.songs.map(song => (
                <li key={song.id}>
                  <SongCell song={song} />
                </li>
              ))}
            </ul>
          ) : (
            <p className={commonStyles.empty_message}>{t("songs.no_results")}</p>
          )}
        </section>
      ) : null}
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
          <SongCell song={song} key={song.id} />
        </li>
      )}</ul>
    } else {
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

  renderServerOverview() {
    if (this.state.error_message) {
      return <div className={classNames(pageContainerStyles.page_container, styles.page_container)}>
        <p className={commonStyles.empty_message}>{this.state.error_message}</p>
      </div>
    }

    if (!this.state.songs) {
      return <div className={classNames(pageContainerStyles.page_container, styles.page_container)}>
        {t("songs.loading")}
      </div>
    }

    let songList
    if (this.state.songs.length) {
      songList = <ul className={styles.song_cell_list}>{this.state.songs.map(song =>
        <li key={song.id}>
          <SongCell song={song} key={song.id} />
        </li>
      )}</ul>
    } else {
      songList = <p className={commonStyles.empty_message}>{t("songs.no_results")}</p>
    }

    return <section className={classNames(sidebarStyles.content_column, styles.content_column)}>
      {this.renderMobileToggle()}
      <section>
        <h2>{t("songs.songs")}</h2>
        {songList}
      </section>
      {this.renderMySongs()}
    </section>
  }

  renderContent() {
    switch (this.activeTab()) {
      case "online":
        return this.renderOnlineSongs()
      case "reading":
        return this.renderOnlineReading()
      case "local":
        return this.renderLocalFolders()
      case "recent":
        return this.renderRecent()
      case "server":
        return this.renderServerOverview()
      case "invalid":
      default:
        return <div className={classNames(pageContainerStyles.page_container, styles.page_container)}>
          <h2>{t("not_found.title")}</h2>
          <p>{t("songs.invalid_filter")}</p>
        </div>
    }
  }

  render() {
    return <div
      className={classNames(styles.songs_page, sidebarStyles.has_sidebar, {
        [sidebarStyles.sidebar_open]: this.state.sidebarOpen,
      })}
      onClick={e => {
        if (this.state.sidebarOpen && e.target === e.currentTarget) {
          this.setState({ sidebarOpen: false })
        }
      }}
    >
      {this.renderSidebar()}
      {this.renderContent()}
    </div>
  }
}

export default React.forwardRef(function SongsPage(props, ref) {
  const navigate = useNavigate()
  return <SongsPageInner {...props} ref={ref} navigate={navigate} />
})
