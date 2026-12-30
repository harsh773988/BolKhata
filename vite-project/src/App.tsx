import { VoiceScreen } from './screens/voice-screen'
import { TestLogScreen } from './screens/test-log-screen'

function App() {
  if (import.meta.env.DEV && window.location.pathname === '/test') {
    return <TestLogScreen />
  }
  return <VoiceScreen />
}

export default App
