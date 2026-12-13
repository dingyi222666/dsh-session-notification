/**
 * Vitest setup: give the jsdom specs a working `localStorage`.
 *
 * Node 24+ defines its own `localStorage` accessor on the global object, and it
 * answers `undefined` unless the process runs with `--localstorage-file`.
 * Vitest copies that accessor over jsdom's implementation, so the specs for the
 * localStorage-backed preference scope would otherwise exercise the in-memory
 * fallback instead of the storage path the browser takes.
 */
const usable = (storage: Storage | undefined): boolean => {
  try {
    if (storage === undefined) return false
    storage.setItem('vitest:probe', '1')
    storage.removeItem('vitest:probe')
    return true
  } catch {
    return false
  }
}

if (typeof window !== 'undefined' && !usable(globalThis.localStorage)) {
  const entries = new Map<string, string>()
  const storage: Storage = {
    get length() { return entries.size },
    key: (index: number) => [...entries.keys()][index] ?? null,
    getItem: (key: string) => entries.get(key) ?? null,
    setItem: (key: string, value: string) => { entries.set(key, String(value)) },
    removeItem: (key: string) => { entries.delete(key) },
    clear: () => { entries.clear() },
  }
  // One instance behind both names: the plugin reads the global, a spec may
  // reach for the window.
  for (const target of [globalThis, window]) {
    Object.defineProperty(target, 'localStorage', { value: storage, configurable: true, writable: true })
  }
}
