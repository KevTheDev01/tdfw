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
  TornStatus,
  WarReport,
  WarState,
  WarTermsView,
  CompanyReport,
  FactionReport,
  ForumBoard,
  ForumPost,
  ForumThread,
  HireFilter,
  HireState,
  InstalledScript,
  ItemInfo,
  ItemQuote,
  OwnScript,
  Result,
  StockResponse,
  Ticket,
  ToolsState,
  UpdateInfo,
  WatchDirection,
  WebAction,
  WebState,
  WorkshopScript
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
  getWar(): Promise<WarState>
  onWar(listener: (state: WarState) => void): () => void
  joinWar(on: boolean): Promise<void>
  claimTarget(id: number): Promise<string | null>
  releaseTarget(id: number): Promise<string | null>
  setWarTerms(terms: WarTermsView): Promise<string | null>
  warReport(): Promise<{ report: WarReport | null; error: string | null }>
  getUpdate(): Promise<UpdateInfo | null>
  onUpdate(listener: (update: UpdateInfo | null) => void): () => void
  openUpdate(): Promise<void>
  installUpdate(): Promise<void>
  onToolsTab(listener: (tab: string) => void): () => void
  getTools(): Promise<ToolsState>
  onTools(listener: (tools: ToolsState) => void): () => void
  listItems(): Promise<Result<ItemInfo[]>>
  quoteItem(id: number): Promise<Result<ItemQuote>>
  ownedItems(): Promise<Result<Array<[number, number]>>>
  addWatch(watch: { itemId: number; price: number; direction: WatchDirection }): Promise<string | null>
  removeWatch(itemId: number): Promise<ToolsState>
  travelStocks(force: boolean): Promise<Result<StockResponse>>
  travelCapacity(): Promise<Result<number>>
  travelSettings(patch: { ticket?: Ticket; capacity?: number }): Promise<ToolsState>
  toggleRestock(watch: { country: string; itemId: number; name: string }): Promise<string | null>
  clearTrips(): Promise<ToolsState>
  saveTemplate(template: { id: string; name: string; subject: string; body: string }): Promise<string | null>
  removeTemplate(id: string): Promise<ToolsState>
  composeMail(input: { templateId: string; playerId: number; name: string }): Promise<string | null>
  copyText(text: string): Promise<void>
  getHire(): Promise<HireState>
  onHire(listener: (state: HireState) => void): () => void
  startHire(filter: HireFilter): Promise<void>
  stopHire(): Promise<void>
  loadCompany(force: boolean): Promise<Result<CompanyReport>>
  loadFaction(force: boolean): Promise<Result<FactionReport>>
  openProfile(id: number): Promise<void>
  forumBoards(): Promise<Result<{ boards: Array<{ board: ForumBoard; threads: number; lastPostAt: string | null }> }>>
  forumList(board: ForumBoard, offset: number): Promise<Result<{ total: number; threads: ForumThread[] }>>
  forumThread(id: number): Promise<Result<{ thread: ForumThread; posts: ForumPost[] }>>
  forumPost(board: ForumBoard, title: string, body: string): Promise<Result<ForumThread>>
  forumReply(id: number, body: string): Promise<Result<ForumPost>>
  linkTornName(): Promise<Result<{ name: string; tornId: number }>>
  workshopList(sort: 'popular' | 'new', query: string): Promise<Result<{ scripts: WorkshopScript[] }>>
  workshopMine(): Promise<Result<{ scripts: OwnScript[] }>>
  workshopGet(id: number): Promise<Result<WorkshopScript & { code: string }>>
  workshopSubmit(script: { name: string; description: string; version: string; code: string }, id: number | null): Promise<Result<OwnScript>>
  getScripts(): Promise<InstalledScript[]>
  onScripts(listener: (scripts: InstalledScript[]) => void): () => void
  installScript(id: number): Promise<string | null>
  addScript(code: string): Promise<string | null>
  toggleScript(key: string, on: boolean): Promise<InstalledScript[]>
  removeScript(key: string): Promise<InstalledScript[]>
  getWeb(): Promise<WebState>
  onWeb(listener: (state: WebState) => void): () => void
  setWebBounds(bounds: GameBounds | null): Promise<void>
  webGo(input: string): Promise<void>
  webAction(action: WebAction): Promise<void>
  webResume(): Promise<void>
  webForget(url: string | null): Promise<ToolsState>
  webClear(): Promise<void>
}
