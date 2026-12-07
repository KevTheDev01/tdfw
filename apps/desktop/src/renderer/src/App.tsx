import { SoundView } from './Sound'
import { MainView } from './views/Main'
import { TrayView } from './views/Tray'

export function App() {
  const route = window.location.hash.replace(/^#\//, '')
  if (route === 'tray') return <TrayView />
  if (route === 'sound') return <SoundView />
  return <MainView />
}
