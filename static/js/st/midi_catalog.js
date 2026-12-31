import {readConfig, writeConfig} from "st/config"

export const QUEST_CATALOG_ROOT =
  "https://raw.githubusercontent.com/JeremyAley/quest-piano-catalog/main/"

export const LIBRARY_FILTERS_CONFIG_NAME = "play_along:library_filters"

export const CATALOG_SORT_MODES = [
  "difficulty_asc",
  "difficulty_desc",
  "known",
  "title",
  "composer",
]

export const DEFAULT_LIBRARY_FILTERS = {
  onlineQuery: "",
  onlineGrade: "all",
  onlineEra: "all",
  onlineSort: "difficulty_asc",
  onlinePage: 1,
  readingQuery: "",
  readingGrade: "0",
  readingKey: "all",
  readingTime: "all",
  readingSort: "difficulty_asc",
  readingPage: 1,
  localQuery: "",
  expandedPaths: {},
}

function sanitizeString(value, fallback) {
  return typeof value === "string" ? value : fallback
}

function sanitizePage(value) {
  let num = Number(value)
  if (!Number.isFinite(num) || num < 1) {
    return 1
  }
  return Math.floor(num)
}

function sanitizeSort(value) {
  return CATALOG_SORT_MODES.includes(value) ? value : DEFAULT_LIBRARY_FILTERS.onlineSort
}

function sanitizeExpandedPaths(value) {
  if (!value || typeof value !== "object" || Array.isArray(value)) {
    return {}
  }
  let out = {}
  for (let [k, v] of Object.entries(value)) {
    if (typeof v === "boolean") {
      out[k] = v
    }
  }
  return out
}

export function loadLibraryFilters() {
  let saved = readConfig(LIBRARY_FILTERS_CONFIG_NAME) || {}

  return {
    onlineQuery: sanitizeString(saved.onlineQuery, DEFAULT_LIBRARY_FILTERS.onlineQuery),
    onlineGrade: sanitizeString(saved.onlineGrade, DEFAULT_LIBRARY_FILTERS.onlineGrade),
    onlineEra: sanitizeString(saved.onlineEra, DEFAULT_LIBRARY_FILTERS.onlineEra),
    onlineSort: sanitizeSort(saved.onlineSort),
    onlinePage: sanitizePage(saved.onlinePage),
    readingQuery: sanitizeString(saved.readingQuery, DEFAULT_LIBRARY_FILTERS.readingQuery),
    readingGrade: sanitizeString(saved.readingGrade, DEFAULT_LIBRARY_FILTERS.readingGrade),
    readingKey: sanitizeString(saved.readingKey, DEFAULT_LIBRARY_FILTERS.readingKey),
    readingTime: sanitizeString(saved.readingTime, DEFAULT_LIBRARY_FILTERS.readingTime),
    readingSort: sanitizeSort(saved.readingSort),
    readingPage: sanitizePage(saved.readingPage),
    localQuery: sanitizeString(saved.localQuery, DEFAULT_LIBRARY_FILTERS.localQuery),
    expandedPaths: sanitizeExpandedPaths(saved.expandedPaths),
  }
}

export function saveLibraryFilters(filters = {}) {
  writeConfig(LIBRARY_FILTERS_CONFIG_NAME, {
    onlineQuery: sanitizeString(filters.onlineQuery, DEFAULT_LIBRARY_FILTERS.onlineQuery),
    onlineGrade: sanitizeString(filters.onlineGrade, DEFAULT_LIBRARY_FILTERS.onlineGrade),
    onlineEra: sanitizeString(filters.onlineEra, DEFAULT_LIBRARY_FILTERS.onlineEra),
    onlineSort: sanitizeSort(filters.onlineSort),
    onlinePage: sanitizePage(filters.onlinePage),
    readingQuery: sanitizeString(filters.readingQuery, DEFAULT_LIBRARY_FILTERS.readingQuery),
    readingGrade: sanitizeString(filters.readingGrade, DEFAULT_LIBRARY_FILTERS.readingGrade),
    readingKey: sanitizeString(filters.readingKey, DEFAULT_LIBRARY_FILTERS.readingKey),
    readingTime: sanitizeString(filters.readingTime, DEFAULT_LIBRARY_FILTERS.readingTime),
    readingSort: sanitizeSort(filters.readingSort),
    readingPage: sanitizePage(filters.readingPage),
    localQuery: sanitizeString(filters.localQuery, DEFAULT_LIBRARY_FILTERS.localQuery),
    expandedPaths: sanitizeExpandedPaths(filters.expandedPaths),
  })
}

export const CATALOG_SOURCES = {
  online: {
    id: "online",
    baseUrl: QUEST_CATALOG_ROOT,
    catalogUrl: `${QUEST_CATALOG_ROOT}catalog.json`,
  },
  reading: {
    id: "reading",
    baseUrl: `${QUEST_CATALOG_ROOT}reading/`,
    catalogUrl: `${QUEST_CATALOG_ROOT}reading/catalog.json`,
  },
}

const CACHE_DB_NAME = "sightreading-midi-catalog-cache"
const CACHE_DB_VERSION = 1
const CACHE_STORE = "catalogs"
const CACHE_TTL_MS = 24 * 60 * 60 * 1000 // 24 hours
const MAX_MIDI_BUFFER_CACHE = 40

const memoryCatalogCache = new Map() // sourceId -> { fetchedAt, songs }
const inflightCatalogRequests = new Map()
const midiBufferCache = new Map() // midiUrl -> ArrayBuffer

export function resolveCatalogUrl(baseUrl, relativeUrl) {
  if (!relativeUrl) {
    return ""
  }
  if (/^https?:\/\//i.test(relativeUrl)) {
    return relativeUrl
  }
  let base = String(baseUrl || "").replace(/\/+$/, "")
  let rel = String(relativeUrl).replace(/^\/+/, "")
  return `${base}/${rel}`
}

function extractSkillValue(skills, prefix) {
  if (!Array.isArray(skills)) {
    return null
  }
  for (let skill of skills) {
    if (typeof skill === "string" && skill.startsWith(prefix)) {
      return skill.slice(prefix.length)
    }
  }
  return null
}

export function normalizeCatalog(raw, sourceId = "online") {
  const source = CATALOG_SOURCES[sourceId] || CATALOG_SOURCES.online
  const rawSongs = Array.isArray(raw?.songs) ? raw.songs : []

  const songs = rawSongs
    .filter(s => s && s.id && Array.isArray(s.levels) && s.levels.length > 0)
    .map(s => {
      const levels = s.levels.map(lvl => ({
        level: lvl.level,
        label: lvl.label || `Level ${lvl.level}`,
        url: lvl.url,
        midiUrl: resolveCatalogUrl(source.baseUrl, lvl.url),
        notes: lvl.notes || 0,
        difficulty: Number.isFinite(lvl.difficulty) ? lvl.difficulty : 1,
        grade: Number.isFinite(lvl.grade) ? lvl.grade : 0,
        tempoBpm: Number.isFinite(lvl.tempo_bpm) ? lvl.tempo_bpm : 100,
        fingering: !!lvl.fingering,
        skills: Array.isArray(lvl.skills) ? lvl.skills : [],
      }))

      const primaryLevel = levels[levels.length - 1]
      const easiestLevel = levels[0]
      const key =
        extractSkillValue(primaryLevel.skills, "key:") ||
        extractSkillValue(easiestLevel.skills, "key:") ||
        ""
      const timeSignature =
        extractSkillValue(primaryLevel.skills, "time:") ||
        extractSkillValue(easiestLevel.skills, "time:") ||
        ""

      const grade = primaryLevel.grade
      const gradeBand = Math.max(0, Math.floor(grade))

      return {
        id: s.id,
        source: sourceId,
        title: s.title || s.id,
        fullTitle: s.full_title || s.title || s.id,
        composer: s.composer || "",
        license: s.license || "",
        attribution: s.attribution || "",
        sourceUrl: s.source_url || "",
        durationSeconds: Number.isFinite(s.duration_s) ? s.duration_s : 0,
        era: s.era || "",
        tags: Array.isArray(s.tags) ? s.tags : [],
        known: Number.isFinite(s.known) ? s.known : 0,
        key,
        timeSignature,
        grade,
        gradeBand,
        difficulty: primaryLevel.difficulty,
        minDifficulty: easiestLevel.difficulty,
        minGrade: easiestLevel.grade,
        notes: primaryLevel.notes,
        tempoBpm: primaryLevel.tempoBpm,
        levels,
      }
    })

  return {
    name: raw?.name || sourceId,
    source: sourceId,
    songs,
  }
}

export function extractCatalogFacets(songs) {
  const gradeSet = new Set()
  const eraSet = new Set()
  const keySet = new Set()
  const timeSet = new Set()

  for (let song of songs || []) {
    gradeSet.add(song.gradeBand)
    if (song.era) eraSet.add(song.era)
    if (song.key) keySet.add(song.key)
    if (song.timeSignature) timeSet.add(song.timeSignature)
  }

  return {
    grades: [...gradeSet].sort((a, b) => a - b),
    eras: [...eraSet].sort((a, b) => a.localeCompare(b)),
    keys: [...keySet].sort((a, b) => a.localeCompare(b)),
    times: [...timeSet].sort((a, b) => a.localeCompare(b)),
  }
}

export function filterAndSortCatalog(songs, opts = {}) {
  const {
    query = "",
    grade = "all",
    era = "all",
    key = "all",
    time = "all",
    sort = "difficulty_asc",
  } = opts

  const cleanQuery = String(query || "").trim().toLowerCase()
  const tokens = cleanQuery ? cleanQuery.split(/\s+/).filter(Boolean) : []

  let result = (songs || []).filter(song => {
    if (grade !== "all" && grade !== "" && grade != null) {
      if (grade === "8+") {
        if (song.gradeBand < 8) return false
      } else {
        let g = Number(grade)
        if (Number.isFinite(g) && song.gradeBand !== g) {
          return false
        }
      }
    }

    if (era !== "all" && era && song.era !== era) {
      return false
    }

    if (key !== "all" && key && song.key !== key) {
      return false
    }

    if (time !== "all" && time && song.timeSignature !== time) {
      return false
    }

    if (tokens.length) {
      let haystack = [
        song.title,
        song.fullTitle,
        song.composer,
        song.era,
        song.key,
        song.timeSignature,
        ...(song.tags || []),
      ]
        .filter(Boolean)
        .join(" ")
        .toLowerCase()

      if (!tokens.every(tok => haystack.includes(tok))) {
        return false
      }
    }

    return true
  })

  result = [...result]

  const compareText = (a, b) =>
    a.localeCompare(b, undefined, { numeric: true, sensitivity: "base" })

  result.sort((a, b) => {
    switch (sort) {
      case "difficulty_desc":
        return (
          b.grade - a.grade ||
          b.difficulty - a.difficulty ||
          compareText(a.title, b.title)
        )
      case "known":
        return (
          b.known - a.known ||
          a.grade - b.grade ||
          compareText(a.title, b.title)
        )
      case "title":
        return compareText(a.title, b.title) || compareText(a.composer, b.composer)
      case "composer":
        return compareText(a.composer, b.composer) || a.grade - b.grade || compareText(a.title, b.title)
      case "difficulty_asc":
      default:
        return (
          a.grade - b.grade ||
          a.difficulty - b.difficulty ||
          compareText(a.title, b.title)
        )
    }
  })

  return result
}

export function paginateItems(items, page = 1, pageSize = 24) {
  const list = items || []
  const size = Math.max(1, pageSize)
  const totalPages = Math.max(1, Math.ceil(list.length / size))
  const currentPage = Math.max(1, Math.min(totalPages, page))
  const start = (currentPage - 1) * size
  return {
    items: list.slice(start, start + size),
    page: currentPage,
    pageSize: size,
    totalItems: list.length,
    totalPages,
  }
}

export function pickRandomSong(songs, excludeId = null, rng = Math.random) {
  if (!songs || !songs.length) {
    return null
  }
  let pool = excludeId && songs.length > 1
    ? songs.filter(s => s.id !== excludeId)
    : songs
  let idx = Math.floor(rng() * pool.length)
  return pool[Math.max(0, Math.min(pool.length - 1, idx))]
}

export function findSongAndLevel(songs, songId, requestedLevel = null) {
  let song = (songs || []).find(s => s.id === songId)
  if (!song) {
    return null
  }

  let level = null
  if (requestedLevel != null) {
    let num = Number(requestedLevel)
    level = song.levels.find(l => l.level === num) || null
  }
  if (!level) {
    level = song.levels[0]
  }

  return { song, level }
}

function openCacheDb() {
  if (typeof indexedDB === "undefined") {
    return Promise.resolve(null)
  }

  return new Promise(resolve => {
    try {
      let req = indexedDB.open(CACHE_DB_NAME, CACHE_DB_VERSION)
      req.onupgradeneeded = () => {
        let db = req.result
        if (!db.objectStoreNames.contains(CACHE_STORE)) {
          db.createObjectStore(CACHE_STORE, { keyPath: "sourceId" })
        }
      }
      req.onsuccess = () => resolve(req.result)
      req.onerror = () => resolve(null)
    } catch (e) {
      resolve(null)
    }
  })
}

async function readCachedCatalog(sourceId) {
  let db = await openCacheDb()
  if (!db) {
    return null
  }

  return new Promise(resolve => {
    try {
      let tx = db.transaction(CACHE_STORE, "readonly")
      let req = tx.objectStore(CACHE_STORE).get(sourceId)
      req.onsuccess = () => resolve(req.result || null)
      req.onerror = () => resolve(null)
    } catch (e) {
      resolve(null)
    }
  })
}

async function writeCachedCatalog(sourceId, catalog) {
  let db = await openCacheDb()
  if (!db) {
    return
  }

  return new Promise(resolve => {
    try {
      let tx = db.transaction(CACHE_STORE, "readwrite")
      tx.objectStore(CACHE_STORE).put({
        sourceId,
        fetchedAt: Date.now(),
        catalog,
      })
      tx.oncomplete = () => resolve()
      tx.onerror = () => resolve()
    } catch (e) {
      resolve()
    }
  })
}

export async function fetchOnlineCatalog(sourceId = "online", opts = {}) {
  const forceRefresh = !!opts.forceRefresh
  const fetchImpl = opts.fetchImpl || globalThis.fetch
  const source = CATALOG_SOURCES[sourceId]

  if (!source) {
    throw new Error(`Unknown online catalog source: ${sourceId}`)
  }

  if (!forceRefresh) {
    let mem = memoryCatalogCache.get(sourceId)
    if (mem && Date.now() - mem.fetchedAt < CACHE_TTL_MS) {
      return mem.catalog
    }
  }

  if (!forceRefresh && inflightCatalogRequests.has(sourceId)) {
    return inflightCatalogRequests.get(sourceId)
  }

  const loadPromise = (async () => {
    let staleRecord = null
    if (!forceRefresh) {
      staleRecord = await readCachedCatalog(sourceId)
      if (staleRecord && staleRecord.catalog && Date.now() - staleRecord.fetchedAt < CACHE_TTL_MS) {
        memoryCatalogCache.set(sourceId, staleRecord)
        return staleRecord.catalog
      }
    }

    try {
      let res = await fetchImpl(source.catalogUrl)
      if (!res.ok) {
        throw new Error(`HTTP ${res.status}`)
      }
      let raw = await res.json()
      let catalog = normalizeCatalog(raw, sourceId)
      let record = { fetchedAt: Date.now(), catalog }
      memoryCatalogCache.set(sourceId, record)
      writeCachedCatalog(sourceId, catalog)
      return catalog
    } catch (err) {
      // Offline fallback: return stale cached catalog if we have one
      if (staleRecord && staleRecord.catalog) {
        memoryCatalogCache.set(sourceId, staleRecord)
        return staleRecord.catalog
      }
      throw err
    }
  })()

  inflightCatalogRequests.set(sourceId, loadPromise)
  try {
    return await loadPromise
  } finally {
    inflightCatalogRequests.delete(sourceId)
  }
}

export async function fetchOnlineMidiBuffer(midiUrl, opts = {}) {
  const fetchImpl = opts.fetchImpl || globalThis.fetch
  const signal = opts.signal

  if (!midiUrl) {
    throw new Error("Missing MIDI URL")
  }

  if (midiBufferCache.has(midiUrl)) {
    return midiBufferCache.get(midiUrl)
  }

  let res = await fetchImpl(midiUrl, signal ? { signal } : undefined)
  if (!res.ok) {
    throw new Error(`Failed to fetch MIDI (HTTP ${res.status})`)
  }
  let buffer = await res.arrayBuffer()

  if (midiBufferCache.size >= MAX_MIDI_BUFFER_CACHE) {
    let oldestKey = midiBufferCache.keys().next().value
    midiBufferCache.delete(oldestKey)
  }
  midiBufferCache.set(midiUrl, buffer)
  return buffer
}

export function getCachedOnlineCatalog(sourceId = "online") {
  let mem = memoryCatalogCache.get(sourceId)
  if (mem && Date.now() - mem.fetchedAt < CACHE_TTL_MS) {
    return mem.catalog
  }
  return null
}

export function clearOnlineCatalogMemoryCache() {
  memoryCatalogCache.clear()
  midiBufferCache.clear()
}
