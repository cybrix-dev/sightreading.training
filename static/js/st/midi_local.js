import {readConfig, writeConfig} from "st/config"

const DB_NAME = "sightreading-midi-library"
const DB_VERSION = 1
const FOLDER_STORE = "folders"
const RECENT_CONFIG_KEY = "play_along:recent"
const MAX_RECENT = 30

const MIDI_EXT_RE = /\.(mid|midi)$/i

// In-memory store for the active browser session so navigating between
// /play-along/local and /play-along/local/:entry_id keeps scanned folders & File objects
const sessionSources = new Map() // sourceId -> { id, name, kind, persisted, needsPermission, handle, entries }

export function isMidiFilename(name) {
  return typeof name === "string" && MIDI_EXT_RE.test(name)
}

export function stripMidiExtension(name) {
  return String(name || "").replace(MIDI_EXT_RE, "")
}

export function normalizeEntryPath(path) {
  return String(path || "")
    .replace(/\\/g, "/")
    .replace(/^\/+|\/+$/g, "")
}

export function splitEntryPath(path) {
  let clean = normalizeEntryPath(path)
  if (!clean) {
    return { folder: "", fileName: "", parts: [] }
  }
  let parts = clean.split("/").filter(Boolean)
  let fileName = parts[parts.length - 1] || ""
  let folder = parts.slice(0, -1).join("/")
  return { folder, fileName, parts }
}

export function naturalCompare(a, b) {
  return String(a || "").localeCompare(String(b || ""), undefined, {
    numeric: true,
    sensitivity: "base",
  })
}

// Deterministic URL-safe entry ID derived from source ID + relative path
export function makeLocalEntryId(sourceId, relativePath) {
  let key = `${sourceId}:${normalizeEntryPath(relativePath)}`
  let h1 = 0x811c9dc5
  let h2 = 0x9e3779b1
  for (let i = 0; i < key.length; i++) {
    let ch = key.charCodeAt(i)
    h1 ^= ch
    h1 = Math.imul(h1, 0x01000193) >>> 0
    h2 ^= ch + i
    h2 = Math.imul(h2, 0x85ebca6b) >>> 0
  }
  return `${h1.toString(16).padStart(8, "0")}${h2.toString(16).padStart(8, "0")}`
}

export function buildFolderTree(entries, rootName = "") {
  const root = {
    name: rootName,
    path: "",
    folders: [],
    files: [],
    fileCount: 0,
    _folderMap: new Map(),
  }

  for (let entry of entries || []) {
    let { folder } = splitEntryPath(entry.path)
    let segments = folder ? folder.split("/").filter(Boolean) : []
    let node = root
    let currentPath = ""

    for (let seg of segments) {
      currentPath = currentPath ? `${currentPath}/${seg}` : seg
      let child = node._folderMap.get(seg)
      if (!child) {
        child = {
          name: seg,
          path: currentPath,
          folders: [],
          files: [],
          fileCount: 0,
          _folderMap: new Map(),
        }
        node._folderMap.set(seg, child)
        node.folders.push(child)
      }
      node = child
    }

    node.files.push(entry)
  }

  function finalize(node) {
    delete node._folderMap
    node.folders.sort((a, b) => naturalCompare(a.name, b.name))
    node.files.sort((a, b) => naturalCompare(a.fileName || a.title, b.fileName || b.title))

    let count = node.files.length
    for (let sub of node.folders) {
      count += finalize(sub)
    }
    node.fileCount = count
    return count
  }

  finalize(root)
  return root
}

export function filterLocalEntries(entries, query) {
  let clean = String(query || "").trim().toLowerCase()
  if (!clean) {
    return entries || []
  }

  let tokens = clean.split(/\s+/).filter(Boolean)
  return (entries || []).filter(entry => {
    let haystack = [
      entry.title,
      entry.fileName,
      entry.folder,
      entry.path,
      entry.sourceName,
    ]
      .filter(Boolean)
      .join(" ")
      .toLowerCase()

    return tokens.every(tok => haystack.includes(tok))
  })
}

export function supportsDirectoryPicker() {
  return typeof window !== "undefined" && typeof window.showDirectoryPicker === "function"
}

function openLibraryDb() {
  if (typeof indexedDB === "undefined") {
    return Promise.resolve(null)
  }

  return new Promise((resolve, reject) => {
    try {
      let req = indexedDB.open(DB_NAME, DB_VERSION)
      req.onupgradeneeded = () => {
        let db = req.result
        if (!db.objectStoreNames.contains(FOLDER_STORE)) {
          db.createObjectStore(FOLDER_STORE, { keyPath: "id" })
        }
      }
      req.onsuccess = () => resolve(req.result)
      req.onerror = () => reject(req.error)
    } catch (e) {
      resolve(null)
    }
  })
}

async function getAllPersistedFolders() {
  let db = await openLibraryDb()
  if (!db) {
    return []
  }

  return new Promise(resolve => {
    try {
      let tx = db.transaction(FOLDER_STORE, "readonly")
      let req = tx.objectStore(FOLDER_STORE).getAll()
      req.onsuccess = () => resolve(req.result || [])
      req.onerror = () => resolve([])
    } catch (e) {
      resolve([])
    }
  })
}

async function savePersistedFolder(record) {
  let db = await openLibraryDb()
  if (!db) {
    return
  }

  return new Promise(resolve => {
    try {
      let tx = db.transaction(FOLDER_STORE, "readwrite")
      tx.objectStore(FOLDER_STORE).put(record)
      tx.oncomplete = () => resolve()
      tx.onerror = () => resolve()
    } catch (e) {
      resolve()
    }
  })
}

async function deletePersistedFolder(id) {
  let db = await openLibraryDb()
  if (!db) {
    return
  }

  return new Promise(resolve => {
    try {
      let tx = db.transaction(FOLDER_STORE, "readwrite")
      tx.objectStore(FOLDER_STORE).delete(id)
      tx.oncomplete = () => resolve()
      tx.onerror = () => resolve()
    } catch (e) {
      resolve()
    }
  })
}

export async function scanDirectoryHandle(dirHandle, sourceId, sourceName, prefix = "") {
  const entries = []

  for await (const [name, handle] of dirHandle.entries()) {
    if (!name || name.startsWith(".")) {
      continue
    }

    let relPath = prefix ? `${prefix}/${name}` : name
    if (handle.kind === "directory") {
      try {
        let nested = await scanDirectoryHandle(handle, sourceId, sourceName, relPath)
        entries.push(...nested)
      } catch (e) {
        // Ignore unreadable subdirectories and keep scanning siblings
      }
    } else if (handle.kind === "file" && isMidiFilename(name)) {
      let { folder, fileName } = splitEntryPath(relPath)
      entries.push({
        id: makeLocalEntryId(sourceId, relPath),
        sourceId,
        sourceName,
        path: relPath,
        folder,
        fileName,
        title: stripMidiExtension(fileName),
        handle,
      })
    }
  }

  entries.sort((a, b) => naturalCompare(a.path, b.path))
  return entries
}

export async function loadSavedLocalDirectories() {
  const saved = await getAllPersistedFolders()

  for (let record of saved) {
    if (!record || !record.id || !record.handle) {
      continue
    }

    let existing = sessionSources.get(record.id)
    if (existing && !existing.needsPermission) {
      continue
    }

    let permission = "prompt"
    if (typeof record.handle.queryPermission === "function") {
      try {
        permission = await record.handle.queryPermission({ mode: "read" })
      } catch (e) {
        permission = "prompt"
      }
    }

    if (permission === "granted") {
      try {
        let entries = await scanDirectoryHandle(record.handle, record.id, record.name)
        sessionSources.set(record.id, {
          id: record.id,
          name: record.name,
          kind: "directory-handle",
          persisted: true,
          needsPermission: false,
          handle: record.handle,
          entries,
        })
        continue
      } catch (e) {
        // Fall through to needsPermission state
      }
    }

    sessionSources.set(record.id, {
      id: record.id,
      name: record.name,
      kind: "directory-handle",
      persisted: true,
      needsPermission: true,
      handle: record.handle,
      entries: [],
    })
  }

  return getLocalLibrarySnapshot()
}

export async function pickLocalDirectory() {
  if (!supportsDirectoryPicker()) {
    throw new Error("Directory picker is not supported in this browser")
  }

  const dirHandle = await window.showDirectoryPicker({ mode: "read" })
  const name = dirHandle.name || "MIDI"

  // Reuse existing source ID if the user picks a folder that is already saved
  let existingId = null
  const persisted = await getAllPersistedFolders()
  for (let rec of persisted) {
    if (rec.handle && typeof rec.handle.isSameEntry === "function") {
      try {
        if (await rec.handle.isSameEntry(dirHandle)) {
          existingId = rec.id
          break
        }
      } catch (e) {
        // ignore comparison errors
      }
    }
  }

  const sourceId = existingId || `dir-${makeLocalEntryId(name, String(Date.now()))}`
  const entries = await scanDirectoryHandle(dirHandle, sourceId, name)

  await savePersistedFolder({
    id: sourceId,
    name,
    handle: dirHandle,
    addedAt: Date.now(),
  })

  sessionSources.set(sourceId, {
    id: sourceId,
    name,
    kind: "directory-handle",
    persisted: true,
    needsPermission: false,
    handle: dirHandle,
    entries,
  })

  return getLocalLibrarySnapshot()
}

export async function reconnectLocalDirectory(sourceId) {
  let source = sessionSources.get(sourceId)
  if (!source || !source.handle) {
    return getLocalLibrarySnapshot()
  }

  let permission = "granted"
  if (typeof source.handle.requestPermission === "function") {
    permission = await source.handle.requestPermission({ mode: "read" })
  }

  if (permission === "granted") {
    let entries = await scanDirectoryHandle(source.handle, source.id, source.name)
    sessionSources.set(source.id, {
      ...source,
      needsPermission: false,
      entries,
    })
  }

  return getLocalLibrarySnapshot()
}

export async function rescanLocalDirectory(sourceId) {
  let source = sessionSources.get(sourceId)
  if (!source || !source.handle) {
    return getLocalLibrarySnapshot()
  }
  return reconnectLocalDirectory(sourceId)
}

export async function removeLocalSource(sourceId) {
  let source = sessionSources.get(sourceId)
  sessionSources.delete(sourceId)
  if (source?.persisted) {
    await deletePersistedFolder(sourceId)
  }
  return getLocalLibrarySnapshot()
}

// Convert File objects from <input webkitdirectory>, <input multiple>, or drag-and-drop
export function buildEntriesFromFiles(files, opts = {}) {
  const midiFiles = [...(files || [])].filter(f => f && isMidiFilename(f.name))
  if (!midiFiles.length) {
    return { sourceName: opts.sourceName || "", entries: [] }
  }

  // Detect shared root folder from webkitRelativePath (e.g. "MyMidis/Bach/inv1.mid")
  let relPaths = midiFiles.map(f => normalizeEntryPath(f.webkitRelativePath || f._relativePath || f.name))
  let firstSegments = relPaths.map(p => (p.includes("/") ? p.split("/")[0] : null))
  let hasSharedRoot =
    firstSegments[0] != null && firstSegments.every(seg => seg === firstSegments[0])

  let sourceName = opts.sourceName || (hasSharedRoot ? firstSegments[0] : "MIDI")
  let sourceId = opts.sourceId || `files-${makeLocalEntryId(sourceName, relPaths[0])}`

  let entries = midiFiles.map((file, i) => {
    let rawPath = relPaths[i]
    let path = hasSharedRoot ? rawPath.slice(sourceName.length + 1) : rawPath
    let { folder, fileName } = splitEntryPath(path)

    return {
      id: makeLocalEntryId(sourceId, path),
      sourceId,
      sourceName,
      path,
      folder,
      fileName: fileName || file.name,
      title: stripMidiExtension(fileName || file.name),
      size: file.size,
      file,
    }
  })

  entries.sort((a, b) => naturalCompare(a.path, b.path))
  return { sourceId, sourceName, entries }
}

export function importLocalFiles(files, opts = {}) {
  let built = buildEntriesFromFiles(files, opts)
  if (!built.entries.length) {
    return getLocalLibrarySnapshot()
  }

  sessionSources.set(built.sourceId, {
    id: built.sourceId,
    name: built.sourceName,
    kind: "file-list",
    persisted: false,
    needsPermission: false,
    handle: null,
    entries: built.entries,
  })

  return getLocalLibrarySnapshot()
}

// Recursively traverse dropped folders via DataTransferItem.webkitGetAsEntry when available
function readEntryTree(fsEntry, prefix = "") {
  return new Promise(resolve => {
    if (!fsEntry) {
      resolve([])
      return
    }
    if (fsEntry.isFile) {
      fsEntry.file(
        file => {
          let relPath = prefix ? `${prefix}/${file.name}` : file.name
          file._relativePath = relPath
          resolve([file])
        },
        () => resolve([])
      )
      return
    }
    if (fsEntry.isDirectory) {
      let dirReader = fsEntry.createReader()
      let nextPrefix = prefix ? `${prefix}/${fsEntry.name}` : fsEntry.name
      let collected = []
      const readBatch = () => {
        dirReader.readEntries(
          batch => {
            if (!batch.length) {
              Promise.all(collected.map(child => readEntryTree(child, nextPrefix)))
                .then(lists => resolve(lists.flat()))
              return
            }
            collected.push(...batch)
            readBatch()
          },
          () => resolve([])
        )
      }
      readBatch()
      return
    }
    resolve([])
  })
}

export async function importDroppedDataTransfer(dataTransfer, opts = {}) {
  if (!dataTransfer) {
    return getLocalLibrarySnapshot()
  }

  if (dataTransfer.items && dataTransfer.items.length) {
    let entryPromises = []
    for (let item of dataTransfer.items) {
      if (item.kind !== "file") continue
      if (typeof item.webkitGetAsEntry === "function") {
        let entry = item.webkitGetAsEntry()
        if (entry) {
          entryPromises.push(readEntryTree(entry))
        }
      }
    }
    if (entryPromises.length) {
      let files = (await Promise.all(entryPromises)).flat()
      if (files.length) {
        return importLocalFiles(files, opts)
      }
    }
  }

  if (dataTransfer.files && dataTransfer.files.length) {
    return importLocalFiles(dataTransfer.files, opts)
  }

  return getLocalLibrarySnapshot()
}

export function getLocalLibrarySnapshot() {
  const sources = []
  const entries = []

  for (let src of sessionSources.values()) {
    sources.push({
      id: src.id,
      name: src.name,
      kind: src.kind,
      persisted: src.persisted,
      needsPermission: src.needsPermission,
      fileCount: src.entries.length,
    })
    entries.push(...src.entries)
  }

  sources.sort((a, b) => naturalCompare(a.name, b.name))
  return { sources, entries }
}

export function clearLocalSessionStore() {
  sessionSources.clear()
}

export function findLocalEntry(entryId) {
  for (let src of sessionSources.values()) {
    for (let entry of src.entries) {
      if (entry.id === entryId) {
        return entry
      }
    }
  }
  return null
}

export async function readLocalEntryBuffer(entry) {
  if (!entry) {
    throw new Error("Local MIDI entry not found")
  }
  if (entry.file) {
    return entry.file.arrayBuffer()
  }
  if (entry.handle) {
    let file = await entry.handle.getFile()
    return file.arrayBuffer()
  }
  throw new Error("Local MIDI entry has no readable file handle")
}

// Recently played external MIDI items persisted in localStorage
export function loadRecentMidis() {
  let saved = readConfig(RECENT_CONFIG_KEY, [])
  return Array.isArray(saved) ? saved : []
}

export function recordRecentMidi(item) {
  if (!item || !item.key || !item.url) {
    return loadRecentMidis()
  }

  let current = loadRecentMidis().filter(r => r && r.key !== item.key)
  let next = [
    {
      ...item,
      playedAt: Date.now(),
    },
    ...current,
  ].slice(0, MAX_RECENT)

  writeConfig(RECENT_CONFIG_KEY, next)
  return next
}

export function clearRecentMidis() {
  writeConfig(RECENT_CONFIG_KEY, undefined)
}
