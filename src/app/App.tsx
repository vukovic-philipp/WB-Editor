import { Navigate, Route, Routes } from 'react-router-dom';
import { useViewportHeight } from '../ui/useViewportHeight';
import { BoardPage } from './BoardPage';
import { HomePage } from './HomePage';

export function App() {
  useViewportHeight();
  return (
    <Routes>
      <Route path="/" element={<HomePage />} />
      <Route path="/b/:boardId" element={<BoardPage />} />
      <Route path="*" element={<Navigate to="/" replace />} />
    </Routes>
  );
}
