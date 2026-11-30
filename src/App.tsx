import { Route, Routes } from 'react-router-dom';
import { Demo } from './pages/Demo';
import { HostCreate, HostRoom } from './pages/HostPages';
import { Landing } from './pages/Landing';
import { PlayerRoom } from './pages/PlayerRoom';

export default function App() {
  return (
    <Routes>
      <Route path="/" element={<Landing />} />
      <Route path="/play/:code" element={<PlayerRoom />} />
      <Route path="/host" element={<HostCreate />} />
      <Route path="/host/:roomId" element={<HostRoom />} />
      <Route path="/demo" element={<Demo />} />
      <Route path="*" element={<Landing />} />
    </Routes>
  );
}
