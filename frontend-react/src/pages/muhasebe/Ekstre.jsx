import { useState } from 'react';
import { useQuery } from '@tanstack/react-query';
import { muh } from '../../api/muhasebe.js';
import { tl, tarihTR } from './bicim.js';
import { Rozet, Tutar, Yukleniyor, HataKutusu, Bos, Alan, CariListesi, AylikTablo } from './ortak.jsx';
import { HareketPaneli } from './Hareketler.jsx';

export default function Ekstre({ cari, onCari }) {
  const [giris, setGiris] = useState(cari || '');
  const [yil, setYil] = useState(null);
  const [duzenle, setDuzenle] = useState(null);
  const cariler = useQuery({ queryKey: ['muh', 'cariler'], queryFn: muh.cariler });
  const q = useQuery({ queryKey: ['muh', 'ekstre', cari, yil], queryFn: () => muh.ekstre(cari, yil ?? undefined), enabled: !!cari });

  const sec = (deger) => {
    setGiris(deger);
    if ((cariler.data || []).some(c => c.ad === deger)) { setYil(null); onCari(deger); }
  };

  return (
    <>
      <div className="muh-arac">
        <Alan etiket="Müşteri / cari">
          <input list="muh-cari-ekstre" value={giris} onChange={e => sec(e.target.value)} style={{ width: 420, maxWidth: '100%' }}
                 placeholder="Ünvan yazın ve listeden seçin" />
        </Alan>
        <CariListesi id="muh-cari-ekstre" cariler={cariler.data} />
        {q.data && q.data.yillar.length > 1 && (
          <Alan etiket="Yıl">
            <select value={q.data.yil} onChange={e => setYil(+e.target.value)}>
              {q.data.yillar.map(y => <option key={y} value={y}>{y}</option>)}
            </select>
          </Alan>
        )}
        <span className="bosluk" />
        {cari && <button className="muh-btn birincil" onClick={() => setDuzenle({})}>Bu cariye hareket ekle</button>}
      </div>

      {!cari ? <Bos>Ekstresini görmek istediğiniz müşteriyi yukarıdan seçin.</Bos> : (
        <>
          <HataKutusu hata={q.error} />
          {q.isLoading ? <Yukleniyor /> : q.data && (
            <>
              <div className="muh-izgara ekstre">
                <section className="muh-kart muh-kart-ic">
                  <h2>{q.data.cari}</h2>
                  <table>
                    <tbody>
                      <tr><td>Fatura (Alacak)</td><td className="sayi">{tl(q.data.ozet.fatura)}</td></tr>
                      <tr><td>Tahsilat</td><td className="sayi">{tl(q.data.ozet.tahsilat)}</td></tr>
                      <tr><td>Gelen Fatura (Borç)</td><td className="sayi">{tl(q.data.ozet.gelen_fatura)}</td></tr>
                      <tr><td>Ödeme</td><td className="sayi">{tl(q.data.ozet.odeme)}</td></tr>
                      <tr className="baslik-satir"><td>BAKİYE</td><td className="sayi"><Tutar n={q.data.ozet.bakiye} renkli /></td></tr>
                    </tbody>
                  </table>
                  {q.data.musteri
                    ? <p className="muh-not">Vergi no: {q.data.musteri.vergi_no || '—'}</p>
                    : <p className="muh-not">Bu cari müşteri listesinde kayıtlı değil.</p>}
                </section>
                <section>
                  <h2 style={{ fontSize: 14, margin: '0 0 .5rem' }}>Aylık gelir & gider dağılımı — {q.data.yil}</h2>
                  <AylikTablo aylik={q.data.aylik} />
                </section>
              </div>

              <h2 style={{ fontSize: 14, margin: '1.25rem 0 .5rem' }}>Hareket dökümü</h2>
              {q.data.satirlar.length === 0 ? <Bos>Bu carinin hareketi yok.</Bos> : (
                <div className="muh-tablo-kap">
                  <table>
                    <thead>
                      <tr>
                        <th>Tarih</th><th>İşlem Türü</th><th>Belge No</th><th>Açıklama</th>
                        <th className="sayi">Borç</th><th className="sayi">Alacak</th><th className="sayi">Bakiye</th>
                      </tr>
                    </thead>
                    <tbody>
                      {q.data.satirlar.map(h => (
                        <tr key={h.id} className="tiklanir" tabIndex={0} onClick={() => setDuzenle(h)}
                            onKeyDown={e => { if (e.key === 'Enter') setDuzenle(h); }}>
                          <td className="kisa">{h.tarih ? tarihTR(h.tarih) : <span className="eksi">tarih yok</span>}</td>
                          <td><Rozet tur={h.islem_turu} /></td>
                          <td className="kisa soluk">{h.belge_no || ''}</td>
                          <td className="aciklama">{h.aciklama || ''}</td>
                          <td className="sayi borc">{h.borc ? tl(h.borc) : ''}</td>
                          <td className="sayi alacak">{h.alacak ? tl(h.alacak) : ''}</td>
                          <td className="sayi"><Tutar n={h.yuruyen_bakiye} renkli /></td>
                        </tr>
                      ))}
                    </tbody>
                  </table>
                </div>
              )}
            </>
          )}
        </>
      )}
      {duzenle && <HareketPaneli kayit={duzenle} cariler={cariler.data} sabitCari={duzenle.id ? undefined : cari} onKapat={() => setDuzenle(null)} />}
    </>
  );
}
