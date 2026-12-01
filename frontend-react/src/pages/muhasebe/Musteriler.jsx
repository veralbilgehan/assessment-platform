import { useState, useMemo } from 'react';
import { useQuery, useMutation, useQueryClient } from '@tanstack/react-query';
import { muh, hataMesaji } from '../../api/muhasebe.js';
import { tl } from './bicim.js';
import { Tutar, Yukleniyor, HataKutusu, Bos, Panel, Alan } from './ortak.jsx';

const ALANLAR = [
  ['unvan', 'Firma / Ünvan'], ['vergi_no', 'Vergi Dairesi / No'], ['adres', 'Adres'],
  ['ilgili_kisi', 'İlgili Kişi'], ['iletisim', 'Telefon / E-posta'], ['proje_referans', 'Proje / Referans'],
];

export default function Musteriler({ onEkstre }) {
  const q = useQuery({ queryKey: ['muh', 'musteriler'], queryFn: muh.musteriler });
  const [ara, setAra] = useState('');
  const [duzenle, setDuzenle] = useState(null);
  const liste = useMemo(() => {
    const s = ara.trim().toLocaleLowerCase('tr');
    return (q.data || []).filter(m => !s || [m.unvan, m.vergi_no, m.ilgili_kisi, m.proje_referans]
      .some(v => (v || '').toLocaleLowerCase('tr').includes(s)));
  }, [q.data, ara]);

  return (
    <>
      <div className="muh-arac">
        <Alan etiket="Ara">
          <input type="search" placeholder="Ünvan, vergi no, ilgili kişi" value={ara} onChange={e => setAra(e.target.value)} style={{ width: 280 }} />
        </Alan>
        <span className="bosluk" />
        <button className="muh-btn birincil" onClick={() => setDuzenle({})}>Müşteri ekle</button>
      </div>
      <HataKutusu hata={q.error} />
      {q.isLoading ? <Yukleniyor /> : liste.length === 0 ? (
        <Bos>{ara ? `"${ara}" ile eşleşen müşteri yok.` : 'Henüz müşteri yok.'}
          <div style={{ marginTop: 8 }}>{ara
            ? <button className="muh-btn" onClick={() => setAra('')}>Aramayı temizle</button>
            : <button className="muh-btn birincil" onClick={() => setDuzenle({})}>İlk müşteriyi ekle</button>}</div>
        </Bos>
      ) : (
        <div className="muh-tablo-kap yuksek">
          <table>
            <thead>
              <tr>
                <th>Firma / Ünvan</th><th>Vergi No</th><th>İlgili Kişi</th><th>Telefon / E-posta</th><th>Proje / Referans</th>
                <th className="sayi">Fatura</th><th className="sayi">Tahsilat</th><th className="sayi">Bakiye</th><th />
              </tr>
            </thead>
            <tbody>
              {liste.map(m => (
                <tr key={m.id}>
                  <td>{m.unvan}</td>
                  <td className="kisa soluk">{m.vergi_no || '—'}</td>
                  <td>{m.ilgili_kisi || <span className="soluk">—</span>}</td>
                  <td>{m.iletisim || <span className="soluk">—</span>}</td>
                  <td>{m.proje_referans || <span className="soluk">—</span>}</td>
                  <td className="sayi">{tl(m.fatura)}</td>
                  <td className="sayi">{tl(m.tahsilat)}</td>
                  <td className="sayi"><strong><Tutar n={m.bakiye} renkli /></strong></td>
                  <td className="kisa">
                    <button className="muh-btn kucuk" onClick={() => onEkstre(m.unvan)}>Ekstre</button>{' '}
                    <button className="muh-btn kucuk" onClick={() => setDuzenle(m)}>Düzenle</button>
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      )}
      <p className="muh-not">{(q.data || []).length} müşteri. Bakiye = Fatura + Ödeme − Tahsilat − Gelen fatura.</p>
      {duzenle && <MusteriPaneli kayit={duzenle} onKapat={() => setDuzenle(null)} />}
    </>
  );
}

function MusteriPaneli({ kayit, onKapat }) {
  const qc = useQueryClient();
  const yeni = !kayit.id;
  const [form, setForm] = useState(() => Object.fromEntries(ALANLAR.map(([k]) => [k, kayit[k] || ''])));
  const [silOnay, setSilOnay] = useState(false);
  const bitti = () => { qc.invalidateQueries({ queryKey: ['muh'] }); onKapat(); };
  const kaydet = useMutation({ mutationFn: () => (yeni ? muh.musteriEkle(form) : muh.musteriKaydet(kayit.id, form)), onSuccess: bitti });
  const sil = useMutation({ mutationFn: () => muh.musteriSil(kayit.id), onSuccess: bitti });
  const unvanDegisti = !yeni && form.unvan.trim() !== kayit.unvan;

  return (
    <Panel baslik={yeni ? 'Yeni müşteri' : 'Müşteriyi düzenle'} onKapat={onKapat} altBilgi={<>
      {!yeni && (silOnay
        ? <button className="muh-btn tehlike" onClick={() => sil.mutate()} disabled={sil.isPending}>"{kayit.unvan.slice(0, 28)}" müşterisini sil</button>
        : <button className="muh-btn tehlike" onClick={() => setSilOnay(true)}>Sil…</button>)}
      <span style={{ flex: 1 }} />
      <button className="muh-btn" onClick={onKapat}>Vazgeç</button>
      <button className="muh-btn birincil" onClick={() => kaydet.mutate()} disabled={kaydet.isPending}>
        {kaydet.isPending ? 'Kaydediliyor…' : yeni ? 'Müşteriyi ekle' : 'Değişiklikleri kaydet'}
      </button>
    </>}>
      {(kaydet.error || sil.error) && <div className="muh-uyari" role="alert">{hataMesaji(kaydet.error || sil.error)}</div>}
      {ALANLAR.map(([k, etiket]) => (
        <Alan key={k} etiket={etiket}>
          {k === 'adres'
            ? <textarea value={form[k]} onChange={e => setForm({ ...form, [k]: e.target.value })} />
            : <input value={form[k]} onChange={e => setForm({ ...form, [k]: e.target.value })} />}
        </Alan>
      ))}
      {unvanDegisti && kayit.hareket_sayisi > 0 && (
        <p className="muh-not">Bu müşterinin {kayit.hareket_sayisi} cari hareketi yeni ünvana taşınacak.</p>
      )}
      {silOnay && kayit.hareket_sayisi > 0 && (
        <p className="muh-not">Müşteri kartı silinir; {kayit.hareket_sayisi} cari hareketi silinmez, Özet'te "listede olmayan cari" olarak kalır.</p>
      )}
    </Panel>
  );
}
