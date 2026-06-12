import { ParticleCanvas } from './components/effects/ParticleCanvas';
import { GameScreen } from './screens/GameScreen';
import { HomeScreen } from './screens/HomeScreen';
import { RoomScreen } from './screens/RoomScreen';
import { useGameStore } from './store/gameStore';

export default function App() {
  const screen = useGameStore((s) => s.screen);
  const toast = useGameStore((s) => s.toast);
  return (
    <>
      {screen === 'home' && <HomeScreen />}
      {screen === 'room' && <RoomScreen />}
      {screen === 'game' && <GameScreen />}
      <ParticleCanvas />
      {toast && <div className="toast">{toast}</div>}
    </>
  );
}
