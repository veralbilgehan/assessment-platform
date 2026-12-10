import { useState } from 'react';
import { BrowserRouter, Routes, Route, Navigate } from 'react-router-dom';
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { AuthProvider, useAuth } from './context/AuthContext.jsx';
import Sidebar from './components/Sidebar.jsx';
import TopBar from './components/TopBar.jsx';
import Dashboard from './pages/Dashboard.jsx';
import Pozisyonlar from './pages/Pozisyonlar.jsx';
import Degerlendirmeler from './pages/Degerlendirmeler.jsx';
import BelgeAnaliz from './pages/BelgeAnaliz.jsx';
import TestModulu from './pages/TestModulu.jsx';
import AdayKiyasla from './pages/AdayKiyasla.jsx';
import CVKarsilastir from './pages/CVKarsilastir.jsx';
import PerformansRaporu from './pages/PerformansRaporu.jsx';
import UcretsizDenemeTesti from './pages/UcretsizDenemeTesti.jsx';
import EvrakKutusu from './pages/EvrakKutusu.jsx';
import MevzuatTakip from './pages/MevzuatTakip.jsx';
import Muhasebe from './pages/Muhasebe.jsx';
import YetkinlikTesti from './pages/YetkinlikTesti.jsx';
import Ayarlar from './pages/Ayarlar.jsx';
import CVOlustur from './pages/CVOlustur.jsx';
import Login from './pages/Login.jsx';
import TestCoz from './pages/TestCoz.jsx';
import Kullanicilar from './pages/Kullanicilar.jsx';
import EmailSablonlari from './pages/EmailSablonlari.jsx';
import SifreSifirla from './pages/SifreSifirla.jsx';
import DavetKabul from './pages/DavetKabul.jsx';

const qc = new QueryClient({
  defaultOptions: { queries: { retry: 1, staleTime: 30_000 } },
});

function ProtectedRoute({ children }) {
  const { girisli } = useAuth();
  return girisli ? children : <Navigate to="/giris" replace />;
}

function MainApp() {
  const { user, cikisYap } = useAuth();
  const [tab, setTab] = useState('dashboard');
  const [selectedPozId, setSelectedPozId] = useState(null);
  const [mevzuatQuery, setMevzuatQuery] = useState('');

  const handleTabChange = (t) => {
    setTab(t);
    if (t !== 'mevzuat') {
      setMevzuatQuery('');
    }
  };

  return (
    <div style={{ display: 'flex', height: '100vh', overflow: 'hidden' }}>
      {/* Sol Sidebar */}
      <Sidebar
        activeTab={tab}
        onTabChange={handleTabChange}
        selectedId={selectedPozId}
        onSelect={(id) => { setSelectedPozId(id); handleTabChange('pozisyonlar'); }}
        user={user}
        onCikis={cikisYap}
      />

      {/* Sağ: TopBar + İçerik */}
      <div style={{ flex: 1, display: 'flex', flexDirection: 'column', overflow: 'hidden' }}>
        <TopBar
          activeTab={tab}
          user={user}
          onCikis={cikisYap}
          onSearch={(q) => {
            setMevzuatQuery(q);
            setTab('mevzuat');
          }}
        />

        <main style={{ flex: 1, overflowY: 'auto', padding: '1.5rem' }}>
          {tab === 'dashboard' && (
            <Dashboard
              user={user}
              onTabChange={handleTabChange}
              onMevzuatSearch={(q) => {
                setMevzuatQuery(q);
                setTab('mevzuat');
              }}
            />
          )}
          {tab === 'pozisyonlar' && (
            <Pozisyonlar selectedId={selectedPozId} onSelect={setSelectedPozId} />
          )}
          {tab === 'degerlendirmeler' && <Degerlendirmeler />}
          {tab === 'belge'           && <BelgeAnaliz />}
          {tab === 'test'            && <TestModulu />}
          {tab === 'yetkinlik-test'  && <YetkinlikTesti />}
          {tab === 'kiyasla'         && <AdayKiyasla />}
          {tab === 'cvkarsilastir'   && <CVKarsilastir />}
          {tab === 'rapor'           && <PerformansRaporu />}
          {tab === 'deneme'          && <UcretsizDenemeTesti />}
          {tab === 'cv'              && <CVOlustur />}
          {tab === 'evrak'           && <EvrakKutusu />}
          {tab === 'muhasebe'        && <Muhasebe user={user} />}
          {tab === 'mevzuat'         && (
            <MevzuatTakip
              initialQuery={mevzuatQuery}
              onClearQuery={() => setMevzuatQuery('')}
            />
          )}
          {tab === 'ayarlar'         && <Ayarlar />}
          {tab === 'kullanicilar'    && <Kullanicilar />}
          {tab === 'sablonlar'       && <EmailSablonlari />}
        </main>
      </div>
    </div>
  );
}

export default function App() {
  return (
    <QueryClientProvider client={qc}>
      <AuthProvider>
        <BrowserRouter>
          <Routes>
            {/* Açılış sayfası yok: girişliyse uygulama, değilse ProtectedRoute giriş sayfasına yönlendirir */}
            <Route path="/" element={<Navigate to="/app" replace />} />
            <Route path="/giris" element={<Login />} />
            <Route path="/app" element={
              <ProtectedRoute><MainApp /></ProtectedRoute>
            } />
            <Route path="/test" element={<TestCoz />} />
            <Route path="/sifre-sifirla" element={<SifreSifirla />} />
            <Route path="/davet" element={<DavetKabul />} />
            <Route path="*" element={<Navigate to="/" replace />} />
          </Routes>
        </BrowserRouter>
      </AuthProvider>
    </QueryClientProvider>
  );
}
