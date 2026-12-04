import { useEffect, useState } from "react"

const STORAGE_KEY = "onegate_split_editor_v1"

function loadStored(): { isOpen: boolean } {
  try {
    const raw = localStorage.getItem(STORAGE_KEY)
    if (raw) return JSON.parse(raw)
  } catch {
    // ignore parse errors
  }
  return { isOpen: false }
}

function persist(val: { isOpen: boolean }) {
  try {
    localStorage.setItem(STORAGE_KEY, JSON.stringify(val))
  } catch {
    // ignore storage errors
  }
}

let _isOpen = loadStored().isOpen
type Listener = () => void
const _listeners = new Set<Listener>()

function notify() {
  _listeners.forEach((l) => l())
  persist({ isOpen: _isOpen })
}

export const splitEditorStore = {
  get isOpen() { return _isOpen },

  openPanel() {
    if (_isOpen) return
    _isOpen = true
    notify()
  },

  closePanel() {
    if (!_isOpen) return
    _isOpen = false
    notify()
  },

  togglePanel() {
    _isOpen = !_isOpen
    notify()
  },

  subscribe(listener: Listener): () => void {
    _listeners.add(listener)
    return () => _listeners.delete(listener)
  },
}

export function useSplitEditorStore() {
  const [snapshot, setSnapshot] = useState(() => splitEditorStore.isOpen)

  useEffect(() => {
    return splitEditorStore.subscribe(() => setSnapshot(splitEditorStore.isOpen))
  }, [])

  return {
    isOpen: snapshot,
    openPanel: splitEditorStore.openPanel,
    closePanel: splitEditorStore.closePanel,
    togglePanel: splitEditorStore.togglePanel,
  }
}
