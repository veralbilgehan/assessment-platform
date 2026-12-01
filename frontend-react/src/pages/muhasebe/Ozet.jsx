import { useState, useMemo } from 'react';
import { useQuery } from '@tanstack/react-query';
import { muh } from '../../api/muhasebe.js';
import { tl } from './bicim.js';
import { Tutar, Yukleniyor, HataKutusu, Bos, Alan } from './ortak.jsx';

const SIRALAMA = {
  ad: (a, b) => a.cari.localeCompare(b.cari, 'tr'),
  bakiye: (a, b) => b.bakiye - a.bakiye,
  fatura: (a, b) => b.fatura - a.fatura,
};

export default function Ozet({ onEkstre }) {
  const q = useQuery({ queryKey: ['muh', 'ozet'], queryFn: muh.ozet });
  const [kapsam, setKapsam] = useState('musteri');
  const [ara, setAra] = useState('');
  const [sira, setSira] = useState('ad');
  const [bakiyeli, setBakiyeli] = useState(false);

  const liste = useMemo(() => {
    const s = ara.trim().toLocaleLowerCase('tr');
    return (q.data || [])
      .filter(r => kapsam === 'tum' || r.musteri)
      .filter(r => !bakiyeli || Math.abs(r.bakiye) >= 0.005)
      .filter(r => !s || r.cari.toLocaleLowerCase('tr').includes(s))
      .sort(SIRALAMA[sira]);
  }, [q.data, kapsam, ara, sira, bakiyeli]);

  const disarida = useMemo(() => (q.data || []).filter(r => !r.musteri), [q.data]);
  const disToplam = disarida.reduce((a, r) => ({
    fatura: a.fatura + r.fatura, tahsilat: a.tahsilat + r.tahsilat, gelen_fatura: a.gelen_fatura + r.gelen_fatura, odeme: a.odeme + r.odeme,
  }), { fatura: 0, tahsilat: 0, gelen_fatura: 0, odeme: 0 });

  const satirlar = kapsam === 'musteri' && !ara && !bakiyeli
    ? [...liste, { cari: `Müşteri listesinde olmayan cariler (${disarida.length})`, diger: true, ...disToplam,
                   bakiye: disToplam.fatura + disToplam.odeme - disToplam.tahsilat - disToplam.gelen_fatura }]
    : liste;
  const t = satirlar.reduce((a, r) => ({
    fatura: a.fatura + r.fatura, tahsilat: a.tahsilat + r.tahsilat, gelen_fatura: a.gelen_fatura + r.gelen_fatura,
    odeme: a.odeme + r.odeme, bakiye: a.bakiye + r.bakiye,
  }), { fatura: 0, tahsilat: 0, gelen_fatura: 0, odeme: 0, bakiye: 0 });

  return (
    <>
      <div className="muh-arac">
        <Alan etiket="Kapsam">
          <select value={kapsam} onChange={e => setKapsam(e.target.value)}>
            <option value="musteri">Müşteri listesi</option>
            <option value="tum">Tüm cariler</option>
          </select>
        </Alan>
        <Alan etiket="Ara"><input type="search" value={ara} onChange={e => setAra(e.target.value)} style={{ width: 240 }} /></Alan>
        <Alan etiket="Sırala">
          <select value={sira} onChange={e => setSira(e.target.value)}>
            <option value="ad">Ada göre</option><option value="bakiye">Bakiyeye göre</option><option value="fatura">Faturaya göre</option>
          </select>
        </Alan>
        <label style={{ display: 'flex', gap: 6, alignItems: 'center', fontSize: 13, alignSelf: 'center' }}>
          <input type="checkbox" checked={bakiyeli} onChange={e => setBakiyeli(e.target.checked)} /> Yalnızca bakiyesi olanlar
        </label>
      </div>
      <HataKutusu hata={q.error} />
      {q.isLoading ? <Yukleniyor /> : satirlar.length === 0 ? <Bos>Eşleşen cari yok.</Bos> : (
        <div className="muh-tablo-kap yuksek">
          <table>
            <thead>
              <tr>
                <th>{kapsam === 'musteri' ? 'Müşteri' : 'Cari'}</th><th className="sayi">Fatura (Alacak)</th><th className="sayi">Tahsilat</th>
                <th className="sayi">Gelen Fatura (Borç)</th><th className="sayi">Ödeme</th><th className="sayi">Bakiye</th>
              </tr>
            </thead>
            <tbody>
              {satirlar.map(r => (
                <tr key={r.cari} className={r.diger ? 'baslik-satir' : 'tiklanir'} tabIndex={r.diger ? undefined : 0}
                    onClick={r.diger ? undefined : () => onEkstre(r.cari)}
                    onKeyDown={r.diger ? undefined : (e) => { if (e.key === 'Enter') onEkstre(r.cari); }}>
                  <td>{r.cari}{kapsam === 'tum' && !r.musteri && <span className="soluk" style={{ fontSize: 11 }}> · listede yok</span>}</td>
                  <td className="sayi">{tl(r.fatura)}</td><td className="sayi">{tl(r.tahsilat)}</td>
                  <td className="sayi">{tl(r.gelen_fatura)}</td><td className="sayi">{tl(r.odeme)}</td>
                  <td className="sayi"><strong><Tutar n={r.bakiye} renkli /></strong></td>
                </tr>
              ))}
            </tbody>
            <tfoot>
              <tr>
                <td>GENEL TOPLAM</td>
                <td className="sayi">{tl(t.fatura)}</td><td className="sayi">{tl(t.tahsilat)}</td>
                <td className="sayi">{tl(t.gelen_fatura)}</td><td className="sayi">{tl(t.odeme)}</td>
                <td className="sayi"><Tutar n={t.bakiye} renkli /></td>
              </tr>
            </tfoot>
          </table>
        </div>
      )}
      <p className="muh-not">Bakiye = Fatura + Ödeme − Tahsilat − Gelen fatura. Ekstresini açmak için satıra tıklayın.</p>
    </>
  );
}
