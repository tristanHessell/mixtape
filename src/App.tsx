import { Route, Routes } from 'react-router-dom';
import { Layout } from './components/Layout';
import { HomePage } from './pages/HomePage';
import { CallbackPage } from './pages/CallbackPage';
import { NewMixtapePage } from './pages/NewMixtapePage';
import { EditMixtapePage } from './pages/EditMixtapePage';
import { SharedMixtapePage } from './pages/SharedMixtapePage';
import { NotFoundPage } from './pages/NotFoundPage';

export function App() {
  return (
    <Routes>
      <Route element={<Layout />}>
        <Route index element={<HomePage />} />
        <Route path="callback" element={<CallbackPage />} />
        <Route path="new" element={<NewMixtapePage />} />
        <Route path="mixtapes/:id" element={<EditMixtapePage />} />
        <Route path="shared" element={<SharedMixtapePage />} />
        <Route path="*" element={<NotFoundPage />} />
      </Route>
    </Routes>
  );
}
