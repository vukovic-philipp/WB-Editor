import { Navigate, Route, Routes } from 'react-router-dom';
import { useViewportHeight } from '../ui/useViewportHeight';
import { BoardPage } from './BoardPage';
import { HomePage } from './HomePage';
import { RequireAuth } from './RequireAuth';
import { SearchPage } from './SearchPage';
import { SettingsPage } from './SettingsPage';
import { TrashPage } from './TrashPage';

export function App() {
  useViewportHeight();
  return (
    <RequireAuth>
      <Routes>
        <Route path="/" element={<HomePage />} />
        <Route path="/b/:boardId" element={<BoardPage />} />
        <Route path="/search" element={<SearchPage />} />
        <Route path="/trash" element={<TrashPage />} />
        <Route path="/settings" element={<SettingsPage />} />
        <Route path="*" element={<Navigate to="/" replace />} />
      </Routes>
    </RequireAuth>
  );
}
