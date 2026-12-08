export const APP = {
  name: 'TDFW',
  fullName: 'Torn Down For What',
  id: 'tdfw',
  disclaimer: 'Unofficial fan-made tool. Not affiliated with, endorsed by or sponsored by Torn.',
  xanaxTo: { name: 'Hexly', id: 3268572 }
} as const

export interface Bar {
  current: number
  max: number
  fullAt: number | null
}

export type PlayerState = 'okay' | 'hospital' | 'jail' | 'traveling' | 'abroad'

const TORN = 'https://www.torn.com'

export const TORN_PAGES = {
  home: { label: 'Home', url: `${TORN}/index.php` },
  gym: { label: 'Gym', url: `${TORN}/gym.php` },
  crimes: { label: 'Crimes', url: `${TORN}/crimes.php` },
  items: { label: 'Items', url: `${TORN}/item.php` },
  market: { label: 'Item Market', url: `${TORN}/page.php?sid=ItemMarket` },
  travel: { label: 'Travel', url: `${TORN}/page.php?sid=travel` },
  faction: { label: 'Faction', url: `${TORN}/factions.php?step=your` },
  education: { label: 'Education', url: `${TORN}/education.php` },
  bank: { label: 'Bank', url: `${TORN}/bank.php` },
  jobs: { label: 'Job centre', url: `${TORN}/joblist.php` },
  company: { label: 'Company', url: `${TORN}/companies.php` },
  vault: { label: 'Property vault', url: `${TORN}/properties.php` },
  city: { label: 'City', url: `${TORN}/city.php` },
  hospital: { label: 'Hospital', url: `${TORN}/hospitalview.php` },
  jail: { label: 'Jail', url: `${TORN}/jailview.php` },
  casino: { label: 'Casino', url: `${TORN}/casino.php` },
  stocks: { label: 'Stock market', url: `${TORN}/page.php?sid=stocks` },
  missions: { label: 'Missions', url: `${TORN}/loader.php?sid=missions` },
  events: { label: 'Events', url: `${TORN}/page.php?sid=events` },
  messages: { label: 'Messages', url: `${TORN}/messages.php` },
  forums: { label: 'Forums', url: `${TORN}/forums.php` }
} as const

export type TornPage = keyof typeof TORN_PAGES

export function pageLabel(url: string): string | null {
  for (const page of Object.values(TORN_PAGES)) {
    if (page.url === url) return page.label
  }
  return null
}

export interface Bookmark {
  title: string
  url: string
}

export const BOOKMARK_LIMIT = 24

export const DEFAULT_BOOKMARKS: Bookmark[] = (['gym', 'crimes', 'items', 'market', 'travel', 'faction', 'bank'] as const).map(
  (page) => ({ title: TORN_PAGES[page].label, url: TORN_PAGES[page].url })
)

export const ZOOM_LEVELS = [0.67, 0.75, 0.8, 0.9, 1, 1.1, 1.25] as const

export const TORN_LAYOUT_WIDTH = 1120

export function autoZoom(width: number): number {
  return Math.max(0.67, Math.min(1, Math.floor((width / TORN_LAYOUT_WIDTH) * 100) / 100))
}

export interface DailyItem {
  id: string
  text: string
}

export interface Notebook {
  notes: string
  daily: DailyItem[]
  dailyDone: string[]
  dailyDay: string | null
}

export const DEFAULT_DAILY: DailyItem[] = [
  { id: 'refills', text: 'Use your energy and nerve refills' },
  { id: 'gym', text: 'Train at the gym' },
  { id: 'crimes', text: 'Spend your nerve on crimes' },
  { id: 'drug', text: 'Take a drug or booster when the cooldown is over' },
  { id: 'casino', text: 'Spin the wheels at the casino' },
  { id: 'cash', text: 'Put your cash somewhere safe before you log off' }
]

export const NOTES_LIMIT = 20_000

export type TornStatus =
  | { state: 'off' }
  | { state: 'practice' }
  | { state: 'checking' }
  | { state: 'ok'; name: string; id: number }
  | { state: 'error'; message: string; keyRemoved: boolean }

export interface GameState {
  url: string | null
  loading: boolean
  canGoBack: boolean
  canGoForward: boolean
  zoom: number
  autoZoom: boolean
}

export const APP_PAGES = ['torn', 'browser', 'tools', 'war', 'faction', 'company', 'community', 'workshop', 'alerts', 'reminders', 'account', 'settings'] as const

export type AppPage = (typeof APP_PAGES)[number]

export const GAME_ACTIONS = ['back', 'forward', 'reload', 'home', 'browser'] as const

export type GameAction = (typeof GAME_ACTIONS)[number]

export interface GameBounds {
  x: number
  y: number
  width: number
  height: number
}

export interface Snapshot {
  at: number
  practice?: boolean
  playerId?: number
  name: string
  level: number
  ageDays: number
  hasJob: boolean
  inFaction: boolean
  bars: {
    energy: Bar
    nerve: Bar
    happy: Bar
    life: Bar
  }
  cooldowns: {
    drug: number | null
    booster: number | null
    medical: number | null
  }
  travel: {
    destination: string | null
    landsAt: number | null
  }
  status: {
    state: PlayerState
    until: number | null
  }
  chain: {
    current: number
    timeoutAt: number | null
  }
  organisedCrimeReadyAt: number | null
  educationEndsAt: number | null
  bankInvestmentEndsAt: number | null
  walletCash: number
}

export const ALERT_IDS = [
  'energy_full',
  'nerve_full',
  'happy_full',
  'landed',
  'drug_cooldown_over',
  'booster_cooldown_over',
  'medical_cooldown_over',
  'out_of_hospital_or_jail',
  'chain_dropping',
  'organised_crime_ready',
  'education_finished',
  'bank_investment_finished',
  'wallet_exposed',
  'war_retal',
  'war_bonus',
  'war_cap',
  'price_alert',
  'restock_alert'
] as const

export type AlertId = (typeof ALERT_IDS)[number]

export const SOUNDS = [
  'none',
  'chime',
  'bell',
  'alarm',
  'glass',
  'chord',
  'cloud',
  'calm',
  'glisten',
  'koto',
  'doorbell',
  'sonar',
  'alarmed',
  'beeper',
  'beeper_x3',
  'sharp',
  'whistleronic',
  'newsflash'
] as const

export type Sound = (typeof SOUNDS)[number]

export const SOUND_LABELS: Record<Sound, string> = {
  none: 'None',
  chime: 'Chime',
  bell: 'Bell',
  alarm: 'Alarm',
  glass: 'Glass',
  chord: 'Chord',
  cloud: 'Cloud',
  calm: 'Calm',
  glisten: 'Glisten',
  koto: 'Koto',
  doorbell: 'Doorbell',
  sonar: 'Sonar',
  alarmed: 'Single beep',
  beeper: 'Beeper',
  beeper_x3: 'Beeper, three times',
  sharp: 'Sharp',
  whistleronic: 'Whistle',
  newsflash: 'Newsflash'
}

export const SOUND_GROUPS: Array<{ title: string; sounds: Sound[] }> = [
  { title: 'Standard', sounds: ['chime', 'bell', 'alarm'] },
  { title: 'Soft', sounds: ['glass', 'chord', 'cloud', 'calm', 'glisten', 'koto'] },
  { title: 'Bells', sounds: ['doorbell', 'sonar'] },
  { title: 'Urgent', sounds: ['alarmed', 'beeper', 'beeper_x3', 'sharp', 'whistleronic', 'newsflash'] }
]

export interface AlertSetting {
  on: boolean
  sticky: boolean
  sound: Sound
}

export type AlertSettings = Record<AlertId, AlertSetting>

export const ALERT_LABELS: Record<AlertId, string> = {
  energy_full: 'Energy full',
  nerve_full: 'Nerve full',
  happy_full: 'Happy full',
  landed: 'Landed',
  drug_cooldown_over: 'Drug cooldown over',
  booster_cooldown_over: 'Booster cooldown over',
  medical_cooldown_over: 'Medical cooldown over',
  out_of_hospital_or_jail: 'Out of hospital or jail',
  chain_dropping: 'Chain about to drop',
  organised_crime_ready: 'Organised crime ready',
  education_finished: 'Education finished',
  bank_investment_finished: 'Bank investment finished',
  wallet_exposed: 'Carrying too much cash',
  war_retal: 'Retaliation chance',
  war_bonus: 'Chain bonus coming up',
  war_cap: 'War hit limit',
  price_alert: 'Item price alert',
  restock_alert: 'Travel restock'
}

export const DEFAULT_ALERT_SETTINGS: AlertSettings = {
  energy_full: { on: true, sticky: false, sound: 'chime' },
  nerve_full: { on: true, sticky: false, sound: 'chime' },
  happy_full: { on: false, sticky: false, sound: 'none' },
  landed: { on: true, sticky: true, sound: 'bell' },
  drug_cooldown_over: { on: true, sticky: false, sound: 'chime' },
  booster_cooldown_over: { on: true, sticky: false, sound: 'chime' },
  medical_cooldown_over: { on: false, sticky: false, sound: 'none' },
  out_of_hospital_or_jail: { on: true, sticky: false, sound: 'bell' },
  chain_dropping: { on: true, sticky: true, sound: 'alarm' },
  organised_crime_ready: { on: true, sticky: false, sound: 'bell' },
  education_finished: { on: true, sticky: false, sound: 'none' },
  bank_investment_finished: { on: true, sticky: true, sound: 'bell' },
  wallet_exposed: { on: true, sticky: true, sound: 'alarm' },
  war_retal: { on: true, sticky: false, sound: 'chime' },
  war_bonus: { on: true, sticky: true, sound: 'alarm' },
  war_cap: { on: true, sticky: true, sound: 'bell' },
  price_alert: { on: true, sticky: true, sound: 'bell' },
  restock_alert: { on: true, sticky: false, sound: 'chime' }
}

export const ALERT_HELP: Record<AlertId, string> = {
  energy_full: 'Energy is what you spend at the gym and on attacks.',
  nerve_full: 'Nerve is what you spend on crimes.',
  happy_full: 'Happy makes gym training more effective.',
  landed: 'Your flight has arrived.',
  drug_cooldown_over: 'You can take another drug, such as Xanax.',
  booster_cooldown_over: 'You can use another booster, such as an energy drink.',
  medical_cooldown_over: 'You can use medical items again.',
  out_of_hospital_or_jail: 'You can act again.',
  chain_dropping: 'Your faction chain is close to timing out.',
  organised_crime_ready: 'Your faction crime can be started.',
  education_finished: 'Your course is done, so you can start the next one.',
  bank_investment_finished: 'Your investment has paid out and the money is idle.',
  wallet_exposed: 'Cash on hand can be mugged. Money in a vault or bank cannot.',
  war_retal: 'During a war, an enemy just hit someone in your faction. Hospitalising them in the next 5 minutes gives 1.5x.',
  war_bonus: 'During a war, the next chain hit is a bonus hit. Make it a war target.',
  war_cap: 'Your leader set a hit or score limit for this war and you are close to it.',
  price_alert: 'An item you watch in Tools is at the price you set on the Item Market.',
  restock_alert: 'A country you watch in Tools has restocked an item, or it is time to fly to land on the restock.'
}

export const ALERT_TARGETS: Record<AlertId, TornPage> = {
  energy_full: 'gym',
  nerve_full: 'crimes',
  happy_full: 'gym',
  landed: 'home',
  drug_cooldown_over: 'items',
  booster_cooldown_over: 'items',
  medical_cooldown_over: 'items',
  out_of_hospital_or_jail: 'home',
  chain_dropping: 'faction',
  organised_crime_ready: 'faction',
  education_finished: 'education',
  bank_investment_finished: 'bank',
  wallet_exposed: 'vault',
  war_retal: 'faction',
  war_bonus: 'faction',
  war_cap: 'faction',
  price_alert: 'market',
  restock_alert: 'travel'
}

export const ALERT_GROUPS: Array<{ title: string; ids: AlertId[] }> = [
  {
    title: 'Everyday',
    ids: [
      'energy_full',
      'nerve_full',
      'happy_full',
      'drug_cooldown_over',
      'booster_cooldown_over',
      'medical_cooldown_over',
      'landed',
      'out_of_hospital_or_jail',
      'education_finished'
    ]
  },
  { title: 'Money', ids: ['wallet_exposed', 'bank_investment_finished'] },
  { title: 'Faction', ids: ['chain_dropping'] },
  { title: 'War', ids: ['war_retal', 'war_bonus', 'war_cap'] },
  { title: 'Tools', ids: ['price_alert', 'restock_alert'] }
]

export const WALLET_WARN = { min: 100_000, max: 100_000_000_000 } as const

export function walletLimit(setting: number | null, level: number): number {
  if (setting !== null) return setting
  if (level < 15) return 250_000
  if (level < 30) return 1_000_000
  if (level < 60) return 5_000_000
  if (level < 100) return 20_000_000
  return 100_000_000
}

export const CHAIN_WARN_SECONDS = [60, 90, 120, 180] as const

export type ChainWarnSeconds = (typeof CHAIN_WARN_SECONDS)[number]

export const CHAIN_POLL_SECONDS = 10

export interface QuietHours {
  on: boolean
  from: string
  to: string
}

export const POLL_SECONDS_OPTIONS = [30, 60, 120] as const

export type PollSeconds = (typeof POLL_SECONDS_OPTIONS)[number]

export interface AlertEvent {
  id: AlertId
  title: string
  body: string
  sticky: boolean
  sound: Sound
  at: number
  target: TornPage | null
}

export type ActivityKind = AlertId | 'reminder' | 'catch_up' | 'premium' | 'announcement' | 'test' | 'tool'

export interface ActivityEntry {
  id: string
  kind: ActivityKind
  title: string
  body: string
  at: number
  link: string | null
  seen: boolean
  quiet: boolean
}

export const ACTIVITY_LIMIT = 50

export interface AppSettings {
  alerts: AlertSettings
  pollSeconds: PollSeconds
  walletWarnAt: number | null
  chainWarnSeconds: ChainWarnSeconds
  quiet: QuietHours
  launchAtLogin: boolean
  noticeSeen: boolean
  onboarded: boolean
  starterDismissed: boolean
  premiumWarnedFor: string | null
  seenAnnouncementId: number | null
  seenUpdateId: number | null
  notifiedAnnouncementId: number | null
  bookmarks: Bookmark[]
  showBookmarks: boolean
  zoom: number | null
  warJoined: boolean
  theme: Theme
  inGame: boolean
}

export const THEMES = ['system', 'light', 'dark'] as const

export type Theme = (typeof THEMES)[number]

export type GeneralPatch = Partial<
  Pick<
    AppSettings,
    | 'walletWarnAt'
    | 'chainWarnSeconds'
    | 'quiet'
    | 'launchAtLogin'
    | 'noticeSeen'
    | 'onboarded'
    | 'starterDismissed'
    | 'bookmarks'
    | 'showBookmarks'
    | 'zoom'
    | 'theme'
    | 'inGame'
  >
>

export const REMINDER_CLOCKS = ['local', 'tct'] as const

export type ReminderClock = (typeof REMINDER_CLOCKS)[number]

export const REMINDER_HOURS = [1, 2, 3, 4, 6, 8, 12] as const

export type ReminderHours = (typeof REMINDER_HOURS)[number]

export type ReminderWhen =
  | { kind: 'open' }
  | { kind: 'daily'; time: string; clock: ReminderClock; days: number[] }
  | { kind: 'every'; hours: ReminderHours }

export const REMINDER_CONDITIONS = {
  always: 'Always',
  energy_full: 'Only when energy is full',
  nerve_full: 'Only when nerve is full',
  drug_ready: 'Only when the drug cooldown is over',
  in_torn: 'Only when I am not travelling'
} as const

export type ReminderCondition = keyof typeof REMINDER_CONDITIONS

export const REMINDER_TARGETS: Record<ReminderCondition, TornPage | null> = {
  always: null,
  energy_full: 'gym',
  nerve_full: 'crimes',
  drug_ready: 'items',
  in_torn: null
}

export interface ReminderDraft {
  text: string
  when: ReminderWhen
  onlyIf: ReminderCondition
  link: string | null
}

export interface Reminder extends ReminderDraft {
  id: string
  on: boolean
  lastFiredDay: string | null
  lastFiredAt: number | null
}

export interface StarterStep {
  id: 'key' | 'job' | 'education' | 'faction'
  title: string
  help: string
  target: TornPage | null
}

export const STARTER_STEPS: StarterStep[] = [
  { id: 'key', title: 'Connect your Torn account', help: 'Add an API key so the app can see your bars.', target: null },
  { id: 'job', title: 'Get a job', help: 'A job pays you every day and builds working stats.', target: 'jobs' },
  { id: 'education', title: 'Start a course', help: 'Courses run in the background and give permanent perks.', target: 'education' },
  { id: 'faction', title: 'Join a faction', help: 'Factions give perks, protection and people to ask.', target: 'faction' }
]

export function isNewPlayer(snapshot: Pick<Snapshot, 'level' | 'ageDays'>): boolean {
  return snapshot.level < 15 && snapshot.ageDays < 60
}

export const PREMIUM_WARN_DAYS = 3

export const NOTICE_SECONDS = 5

export const REMINDER_LIMITS = { count: 30, textLength: 120 } as const

export interface MeResponse {
  email: string
  tornId: number | null
  linkCode: string
  premiumUntil: string | null
  premiumLifetime: boolean
  premium: boolean
  displayName: string | null
}

export interface VerifyResponse {
  token: string
}

export type PostKind = 'announcement' | 'update'

export interface FeedPost {
  id: number
  kind: PostKind
  title: string
  body: string
  at: string
}

export interface FeedResponse {
  announcement: FeedPost | null
  update: FeedPost | null
}

export const FEED_CHECK_MINUTES = 15

export interface AccountStatus {
  signedIn: boolean
  me: MeResponse | null
  error: string | null
}

export * from './war.js'
export * from './tools.js'
export * from './community.js'
