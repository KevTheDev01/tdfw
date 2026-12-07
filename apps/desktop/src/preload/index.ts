import { contextBridge, ipcRenderer, type IpcRendererEvent } from 'electron'
import type { DesktopApi } from './api'

function subscribe<T>(channel: string, listener: (value: T) => void): () => void {
  const handler = (_event: IpcRendererEvent, value: T): void => listener(value)
  ipcRenderer.on(channel, handler)
  return () => {
    ipcRenderer.removeListener(channel, handler)
  }
}

const api: DesktopApi = {
  getSnapshot: () => ipcRenderer.invoke('snapshot:get'),
  onSnapshot: (listener) => subscribe('snapshot', listener),
  getSettings: () => ipcRenderer.invoke('settings:get'),
  onSettings: (listener) => subscribe('settings', listener),
  setAlert: (id, patch) => ipcRenderer.invoke('settings:setAlert', id, patch),
  setPollSeconds: (seconds) => ipcRenderer.invoke('settings:setPoll', seconds),
  patchSettings: (patch) => ipcRenderer.invoke('settings:patch', patch),
  testAlert: (id) => ipcRenderer.invoke('alerts:test', id),
  playSound: (sound) => ipcRenderer.invoke('sound:play', sound),
  getActivity: () => ipcRenderer.invoke('activity:list'),
  onActivity: (listener) => subscribe('activity', listener),
  markActivitySeen: () => ipcRenderer.invoke('activity:seen'),
  clearActivity: () => ipcRenderer.invoke('activity:clear'),
  takeTarget: () => ipcRenderer.invoke('navigate:take'),
  onNavigate: (listener) => subscribe('navigate', listener),
  goTo: (target) => ipcRenderer.invoke('navigate:go', target),
  onSound: (listener) => subscribe('sound', listener),
  getReminders: () => ipcRenderer.invoke('reminders:list'),
  onReminders: (listener) => subscribe('reminders', listener),
  addReminder: (draft) => ipcRenderer.invoke('reminders:add', draft),
  toggleReminder: (id, on) => ipcRenderer.invoke('reminders:toggle', id, on),
  removeReminder: (id) => ipcRenderer.invoke('reminders:remove', id),
  openWindow: (name) => ipcRenderer.invoke('window:open', name),
  takePage: () => ipcRenderer.invoke('page:take'),
  onPage: (listener) => subscribe('page', listener),
  hasApiKey: () => ipcRenderer.invoke('key:has'),
  setApiKey: (key) => ipcRenderer.invoke('key:set', key),
  clearApiKey: () => ipcRenderer.invoke('key:clear'),
  accountStatus: () => ipcRenderer.invoke('account:status'),
  accountRequestCode: (email) => ipcRenderer.invoke('account:request', email),
  accountVerify: (email, code) => ipcRenderer.invoke('account:verify', email, code),
  accountSignOut: () => ipcRenderer.invoke('account:signOut'),
  getFeed: () => ipcRenderer.invoke('feed:get'),
  onFeed: (listener) => subscribe('feed', listener),
  dismissPost: (id, ok) => ipcRenderer.invoke('feed:dismiss', id, ok),
  getGame: () => ipcRenderer.invoke('game:get'),
  onGame: (listener) => subscribe('game', listener),
  setGameBounds: (bounds) => ipcRenderer.invoke('game:bounds', bounds),
  gameAction: (action) => ipcRenderer.invoke('game:act', action),
  openLink: (url) => ipcRenderer.invoke('link:open', url),
  currentLink: () => ipcRenderer.invoke('link:current'),
  getTornStatus: () => ipcRenderer.invoke('torn:status'),
  onTornStatus: (listener) => subscribe('torn', listener),
  setAllAlerts: (patch) => ipcRenderer.invoke('settings:setAllAlerts', patch),
  addBookmark: () => ipcRenderer.invoke('bookmark:add'),
  bookmarkMenu: (index) => ipcRenderer.invoke('bookmark:menu', index),
  getNotebook: () => ipcRenderer.invoke('notebook:get'),
  onNotebook: (listener) => subscribe('notebook', listener),
  setNotes: (text) => ipcRenderer.invoke('notebook:notes', text),
  toggleDaily: (id, done) => ipcRenderer.invoke('notebook:toggle', id, done),
  addDaily: (text) => ipcRenderer.invoke('notebook:add', text),
  removeDaily: (id) => ipcRenderer.invoke('notebook:remove', id),
  onShortcut: (listener) => subscribe('shortcut', listener)
}

contextBridge.exposeInMainWorld('desktop', api)
