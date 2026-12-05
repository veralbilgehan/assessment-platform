import { useState } from 'react';
import './muhasebe/muhasebe.css';
import Pano from './muhasebe/Pano.jsx';
import Hareketler from './muhasebe/Hareketler.jsx';
import Musteriler from './muhasebe/Musteriler.jsx';
import Ozet from './muhasebe/Ozet.jsx';
import Ekstre from './muhasebe/Ekstre.jsx';
import Hizmetler from './muhasebe/Hizmetler.jsx';
import Teklifler from './muhasebe/Teklifler.jsx';
import PersonelMaliyet from './muhasebe/PersonelMaliyet.jsx';

/* bigsafer-sheets e-tablosunun sayfaları → program sekmeleri */
const SEKMELER = [
  { id: 'pano',       ad: 'Pano' },
  { id: 'hareketler', ad: 'Cari Hareketler' },
  { id: 'musteriler', ad: 'Müşteriler' },
  { id: 'ozet',       ad: 'Özet' },
  { id: 'ekstre',     ad: 'Ekstre' },
  { id: 'hizmetler',  ad: 'Hizmetler & Fiyatlar' },
  { id: 'teklifler',  ad: 'Teklifler' },
  { id: 'personel',   ad: 'Personel Maliyeti' },
];

export default function Muhasebe() {
  const [sekme, setSekme] = useState('pano');
  const [ekstreCari, setEkstreCari] = useState('');
  const ekstreAc = (cari) => { setEkstreCari(cari); setSekme('ekstre'); };

  return (
    <div className="muh">
      <div className="muh-baslik">
        <div>
          <h1>BigSafer Muhasebe</h1>
          <p>Gelir–gider, cari borç–alacak, müşteri hizmetleri ve teklifler</p>
        </div>
      </div>

      <div className="muh-sekmeler" role="tablist">
        {SEKMELER.map(s => (
          <button key={s.id} role="tab" aria-selected={sekme === s.id} onClick={() => setSekme(s.id)}>{s.ad}</button>
        ))}
      </div>

      <div role="tabpanel">
        {sekme === 'pano'       && <Pano />}
        {sekme === 'hareketler' && <Hareketler />}
        {sekme === 'musteriler' && <Musteriler onEkstre={ekstreAc} />}
        {sekme === 'ozet'       && <Ozet onEkstre={ekstreAc} />}
        {sekme === 'ekstre'     && <Ekstre key={ekstreCari} cari={ekstreCari} onCari={setEkstreCari} />}
        {sekme === 'hizmetler'  && <Hizmetler />}
        {sekme === 'teklifler'  && <Teklifler />}
        {sekme === 'personel'   && <PersonelMaliyet />}
      </div>
    </div>
  );
}
