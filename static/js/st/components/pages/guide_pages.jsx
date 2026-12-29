import * as React from "react"
import {NavLink, Route, Outlet, Navigate} from "react-router-dom"
import classNames from "classnames"
import {setTitle} from "st/globals"
import {t, getLanguage} from "st/i18n"
import * as types from "prop-types"

import {toggleActive} from "st/components/util"
import PostureChecklist from "st/components/posture_checklist"

import styles from "./guide_pages.module.css"
import pageContainerStyles from "../page_container.module.css"

// The pages are in static/guides, about.md is the English one and about.de.md the
// German one
function localizedSource(pageSource) {
  let language = getLanguage()
  return language == "en" ? pageSource : `${pageSource}.${language}`
}

export class GuideContents extends React.PureComponent {
  static propTypes = {
    title: types.string.isRequired,
    pageSource: types.string.isRequired,
    afterContent: types.node,
  }

  constructor(props) {
    super(props)
    this.state = {}
  }

  componentDidMount() {
    this.loadPage()
  }

  componentDidUpdate(prevProps, prevState) {
    if (prevProps.pageSource != this.props.pageSource) {
      this.loadPage()
    }
  }

  loadPage() {
    if (this.request) {
      this.request.abort()
      delete this.request
    }

    setTitle(this.props.title)

    const request = new XMLHttpRequest()
    const url = `/static/guides/${localizedSource(this.props.pageSource)}.json`
    request.open("GET", url)
    request.send()

    request.onload = (e) => {
      if (request.status != 200) {
        console.error("Failed to load guide page", url)
        this.setState({
          contents: t("guide.load_failed")
        })
        return
      }

      let res = JSON.parse(request.responseText)
      this.setState({
        contents: res.contents
      })
    }

    this.request = request
  }

  componentWillUnmount() {
    if (this.request) {
      this.request.abort()
      delete this.request
    }
  }

  render() {
    if (this.state.contents) {
      return <div>
        <section className={classNames(pageContainerStyles.page_container, styles.page_container, {
          [styles.has_after_content]: !!this.props.afterContent,
        })} dangerouslySetInnerHTML={{
          __html: this.state.contents
        }} />
        {this.props.afterContent &&
          <section className={classNames(pageContainerStyles.page_container, styles.page_container, styles.after_content)}>
            {this.props.afterContent}
          </section>}
        <section className={classNames(pageContainerStyles.page_container, styles.page_container)}>
          <a target="_blank"
            href={`https://github.com/cybrix-dev/sightreading.training/edit/main/static/guides/${localizedSource(this.props.pageSource)}.md`}>
              {t("guide.edit")}
          </a>
        </section>
      </div>
    } else {
      return <div className={classNames(pageContainerStyles.page_container, styles.page_container, "loading_message")}>{t("songs.loading")}</div>
    }
  }
}

export class GuidePage extends React.PureComponent {
  render() {
    const link = (url, label) =>
      <NavLink to={url} {...toggleActive}>{label}</NavLink>

    return <main className={styles.guide_page}>
      <section className={styles.page_navigation}>
        <section>
          <div className={styles.nav_header}>{t("guide.overview")}</div>
          <ul>
            <li>{link("/about", t("guide.about"))}</li>
            <li>{link("/guide/generators", t("guide.generators"))}</li>
            <li>{link("/guide/rhythm", t("guide.rhythm"))}</li>
            <li>{link("/guide/posture", t("guide.posture"))}</li>
            <li>{link("/guide/chords", t("guide.chords"))}</li>
            <li>{link("/guide/ear-training", t("nav.ear_training"))}</li>
          </ul>
        </section>
        <section>
          <div className={styles.nav_header}>{t("nav.play_along")}</div>
          <ul>
            <li>{link("/guide/lml", "LML")}</li>
          </ul>
        </section>
      </section>
      <Outlet />
    </main>
  }
}

export function guideRoutes() {
  return <>
    <Route path="/about" element={<GuidePage />}>
      <Route index element={<GuideContents title={t("guide.title.about")} pageSource="about" />}/>
    </Route>
    <Route path="/guide" element={<GuidePage />}>
      <Route path="generators" element={<GuideContents title={t("guide.title.generators")} pageSource="generators" />} />
      <Route path="rhythm" element={<GuideContents title={t("guide.title.rhythm")} pageSource="rhythm" />} />
      <Route path="posture" element={<GuideContents
        title={t("guide.title.posture")}
        pageSource="posture"
        afterContent={<PostureChecklist showGuideLink={false} />} />} />
      <Route path="chords" element={<GuideContents title={t("guide.title.chords")} pageSource="chord_generators" />} />
      <Route path="ear-training" element={<GuideContents title={t("guide.title.ear_training")} pageSource="ear_training" />} />
      <Route path="lml" element={<GuideContents title={t("guide.title.lml")} pageSource="lml" />} />

      <Route index element={<Navigate replace to="/about" />} />

      <Route path="*" element={
        <div className={classNames(pageContainerStyles.page_container, styles.page_container)}>
          <h2>{t("not_found.title")}</h2>
          <p>{t("guide.not_found")}</p>
        </div>
      }/>
    </Route>
  </>
}



