import { useState } from 'react';
import { useQuery, useMutation, useQueryClient } from '@tanstack/react-query';
import { muh, hataMesaji } from '../../api/muhasebe.js';
import { Tutar, Yukleniyor, HataKutusu, AylikGrafik, AylikTablo, Panel, Alan } from './ortak.jsx';

/* Pano!A3:B10 — etiketler e-tablodakiyle aynı */
const KALEMLER = [
  ['giden_faturalar',  'Giden faturalar (Alacaklarım)', 'Tüm ALACAK kayıtları'],
  ['bankaya_gelen',    'Bankaya gelen (Gelirlerim)',    'Tüm GELİR kayıtları'],
  ['tahsil_edilmemis', 'Tahsil edilmemiş alacak',       'Giden faturalar − Bankaya gelen'],
  ['gelen_faturalar',  'Gelen faturalar (Borçlarım)',   'Tüm BORÇ kayıtları'],
  ['bankadan_giden',   'Bankadan giden (Giderlerim)',   'Tüm GİDER kayıtları'],
  ['borc_gider_farki', 'Borç − gider farkı',            'Gelen faturalar − Bankadan giden'],
  ['kasa_banka',       'Kasa / Banka bakiyesi',         'Bankaya gelen − Bankadan giden'],
  ['net_durum',        'Net durum',                     'Tahsil edilmemiş − Borç/gider farkı'],
];

export default function Pano() {
  const [yil, setYil] = useState(null);
  const q = useQuery({ queryKey: ['muh', 'pano', yil], queryFn: () => muh.pano(yil ?? undefined) });
  const firma = useQuery({ queryKey: ['muh', 'firma'], queryFn: muh.firma });
  const [firmaDuzenle, setFirmaDuzenle] = useState(false);

  if (q.isLoading) return <Yukleniyor />;
  if (q.error) return <HataKutusu hata={q.error} />;
  const d = q.data;

  return (
    <>
      <div className="muh-kpi">
        {KALEMLER.map(([k, etiket, alt]) => (
          <div key={k}>
            <div className="etiket">{etiket}</div>
            <div className="deger"><Tutar n={d.kalemler[k]} renkli /></div>
            <div className="alt">{alt}</div>
          </div>
        ))}
      </div>

      <div className="muh-izgara iki">
        <section className="muh-kart muh-kart-ic">
          <div className="muh-arac" style={{ justifyContent: 'space-between' }}>
            <h2 style={{ margin: 0 }}>Aylık gelir & gider — {d.yil}</h2>
            {d.yillar.length > 1 && (
              <select aria-label="Yıl" value={d.yil} onChange={e => setYil(+e.target.value)}>
                {d.yillar.map(y => <option key={y} value={y}>{y}</option>)}
              </select>
            )}
          </div>
          <AylikGrafik aylik={d.aylik} />
          <p className="muh-not">{d.hareket_sayisi} cari hareketin tamamı üzerinden hesaplanır.</p>
        </section>

        <section className="muh-kart muh-kart-ic">
          <div className="muh-arac" style={{ justifyContent: 'space-between' }}>
            <h2 style={{ margin: 0 }}>Firma bilgileri</h2>
            <button className="muh-btn kucuk" onClick={() => setFirmaDuzenle(true)} disabled={!firma.data}>Düzenle</button>
          </div>
          <HataKutusu hata={firma.error} />
          <table>
            <tbody>
              {(firma.data || []).map(f => (
                <tr key={f.anahtar}><td className="soluk kisa">{f.etiket}</td><td>{f.deger || '—'}</td></tr>
              ))}
            </tbody>
          </table>
          <p className="muh-not">Teklif mektuplarında "Teklif veren" bölümüne bu bilgiler basılır.</p>
        </section>
      </div>

      <section style={{ marginTop: '1rem' }}>
        <AylikTablo aylik={d.aylik} />
      </section>

      {firmaDuzenle && <FirmaPaneli kayitlar={firma.data} onKapat={() => setFirmaDuzenle(false)} />}
    </>
  );
}

function FirmaPaneli({ kayitlar, onKapat }) {
  const qc = useQueryClient();
  const [form, setForm] = useState(() => Object.fromEntries(kayitlar.map(k => [k.anahtar, k.deger || ''])));
  const m = useMutation({
    mutationFn: () => muh.firmaKaydet(form),
    onSuccess: () => { qc.invalidateQueries({ queryKey: ['muh'] }); onKapat(); },
  });
  return (
    <Panel baslik="Firma bilgilerini düzenle" onKapat={onKapat} altBilgi={<>
      <button className="muh-btn" onClick={onKapat}>Vazgeç</button>
      <button className="muh-btn birincil" onClick={() => m.mutate()} disabled={m.isPending}>{m.isPending ? 'Kaydediliyor…' : 'Bilgileri kaydet'}</button>
    </>}>
      {m.error && <div className="muh-uyari">{hataMesaji(m.error)}</div>}
      {kayitlar.map(k => (
        <Alan key={k.anahtar} etiket={k.etiket}>
          <input value={form[k.anahtar]} onChange={e => setForm({ ...form, [k.anahtar]: e.target.value })} />
        </Alan>
      ))}
    </Panel>
  );
}
