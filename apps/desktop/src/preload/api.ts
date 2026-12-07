import type {
  AccountStatus,
  ActivityEntry,
  AlertId,
  AlertSetting,
  AppPage,
  AppSettings,
  Bookmark,
  FeedResponse,
  GameAction,
  GameBounds,
  GameState,
  GeneralPatch,
  Notebook,
  PollSeconds,
  Reminder,
  ReminderDraft,
  Snapshot,
  Sound,
  TornPage,
  TornStatus
} from '@app/shared'

export type ShortcutName = 'palette' | 'notes'

export type WindowName = 'main' | 'settings'

export interface DesktopApi {
  getSnapshot(): Promise<Snapshot | null>
  onSnapshot(listener: (snapshot: Snapshot | null) => void): () => void
  getSettings(): Promise<AppSettings>
  onSettings(listener: (settings: AppSettings) => void): () => void
  setAlert(id: AlertId, patch: Partial<AlertSetting>): Promise<AppSettings>
  setPollSeconds(seconds: PollSeconds): Promise<AppSettings>
  patchSettings(patch: GeneralPatch): Promise<AppSettings>
  testAlert(id: AlertId): Promise<void>
  playSound(sound: Sound): Promise<void>
  getActivity(): Promise<ActivityEntry[]>
  onActivity(listener: (activity: ActivityEntry[]) => void): () => void
  markActivitySeen(): Promise<ActivityEntry[]>
  clearActivity(): Promise<ActivityEntry[]>
  takeTarget(): Promise<boolean>
  onNavigate(listener: (link: string) => void): () => void
  goTo(target: TornPage): Promise<void>
  onSound(listener: (sound: Sound) => void): () => void
  getReminders(): Promise<Reminder[]>
  onReminders(listener: (reminders: Reminder[]) => void): () => void
  addReminder(draft: ReminderDraft): Promise<string | null>
  toggleReminder(id: string, on: boolean): Promise<Reminder[]>
  removeReminder(id: string): Promise<Reminder[]>
  openWindow(name: WindowName): Promise<void>
  takePage(): Promise<AppPage | null>
  onPage(listener: (page: AppPage) => void): () => void
  hasApiKey(): Promise<boolean>
  setApiKey(key: string): Promise<string | null>
  clearApiKey(): Promise<void>
  accountStatus(): Promise<AccountStatus>
  accountRequestCode(email: string): Promise<string | null>
  accountVerify(email: string, code: string): Promise<string | null>
  accountSignOut(): Promise<void>
  getFeed(): Promise<FeedResponse>
  onFeed(listener: (feed: FeedResponse) => void): () => void
  dismissPost(id: number, ok: boolean): Promise<void>
  getGame(): Promise<GameState>
  onGame(listener: (state: GameState) => void): () => void
  setGameBounds(bounds: GameBounds | null): Promise<void>
  gameAction(action: GameAction): Promise<void>
  openLink(url: string): Promise<void>
  currentLink(): Promise<Bookmark | null>
  getTornStatus(): Promise<TornStatus>
  onTornStatus(listener: (status: TornStatus) => void): () => void
  setAllAlerts(patch: Partial<AlertSetting>): Promise<AppSettings>
  addBookmark(): Promise<AppSettings>
  bookmarkMenu(index: number): Promise<void>
  getNotebook(): Promise<Notebook>
  onNotebook(listener: (notebook: Notebook) => void): () => void
  setNotes(text: string): Promise<void>
  toggleDaily(id: string, done: boolean): Promise<void>
  addDaily(text: string): Promise<void>
  removeDaily(id: string): Promise<void>
  onShortcut(listener: (shortcut: ShortcutName) => void): () => void
}
