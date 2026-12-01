import { useState, useDeferredValue } from 'react';
import { useQuery, useMutation, useQueryClient, keepPreviousData } from '@tanstack/react-query';
import { muh, hataMesaji } from '../../api/muhasebe.js';
import { tl, tarihTR, bugun, TURLER, MUKERRER } from './bicim.js';
import { Rozet, Tutar, Yukleniyor, HataKutusu, Bos, Panel, Alan, CariListesi } from './ortak.jsx';

export default function Hareketler() {
  const [f, setF] = useState({ q: '', cari: '', tur: '', bas: '', bit: '', mukerrer: '' });
  const [renkli, setRenkli] = useState(false);
  const [duzenle, setDuzenle] = useState(null);   // null | {} (yeni) | kayıt
  const ara = useDeferredValue(f);
  const q = useQuery({
    queryKey: ['muh', 'hareketler', ara],
    queryFn: () => muh.hareketler(Object.fromEntries(Object.entries(ara).filter(([, v]) => v))),
    placeholderData: keepPreviousData,
  });
  const cariler = useQuery({ queryKey: ['muh', 'cariler'], queryFn: muh.cariler });
  const filtreVar = Object.values(f).some(Boolean);

  return (
    <>
      <div className="muh-arac">
        <Alan etiket="Ara">
          <input type="search" placeholder="Cari, açıklama, belge no" value={f.q} onChange={e => setF({ ...f, q: e.target.value })} style={{ width: 220 }} />
        </Alan>
        <Alan etiket="Cari">
          <input list="muh-cari-filtre" value={f.cari} onChange={e => setF({ ...f, cari: e.target.value })} style={{ width: 240 }} />
        </Alan>
        <CariListesi id="muh-cari-filtre" cariler={cariler.data} />
        <Alan etiket="İşlem türü">
          <select value={f.tur} onChange={e => setF({ ...f, tur: e.target.value })}>
            <option value="">Tümü</option>
            {TURLER.map(t => <option key={t.kod} value={t.kod}>{t.kod} — {t.ad}</option>)}
          </select>
        </Alan>
        <Alan etiket="Başlangıç"><input type="date" value={f.bas} onChange={e => setF({ ...f, bas: e.target.value })} /></Alan>
        <Alan etiket="Bitiş"><input type="date" value={f.bit} onChange={e => setF({ ...f, bit: e.target.value })} /></Alan>
        {filtreVar && <button className="muh-btn" onClick={() => setF({ q: '', cari: '', tur: '', bas: '', bit: '', mukerrer: '' })}>Filtreleri temizle</button>}
        <span className="bosluk" />
        <button className="muh-btn birincil" onClick={() => setDuzenle({})}>Hareket ekle</button>
      </div>

      <div className="muh-arac" style={{ alignItems: 'center' }}>
        <label style={{ display: 'flex', gap: 6, alignItems: 'center', fontSize: 13 }}>
          <input type="checkbox" checked={renkli} onChange={e => setRenkli(e.target.checked)} /> Mükerrer kontrol renklerini göster
        </label>
        {renkli && (
          <div className="muh-lejant" role="group" aria-label="Mükerrer seviyesine göre süz">
            {MUKERRER.map(m => (
              <button key={m.seviye} aria-pressed={f.mukerrer === String(m.seviye)}
                      onClick={() => setF({ ...f, mukerrer: f.mukerrer === String(m.seviye) ? '' : String(m.seviye) })}>
                <i style={{ background: m.renk }} />{m.ad}
              </button>
            ))}
          </div>
        )}
      </div>

      <HataKutusu hata={q.error} />
      {q.isLoading ? <Yukleniyor /> : q.data && (
        q.data.kayitlar.length === 0 ? (
          <Bos>{filtreVar ? 'Bu filtrelere uyan hareket yok.' : 'Henüz cari hareket yok.'}
            {filtreVar
              ? <div style={{ marginTop: 8 }}><button className="muh-btn" onClick={() => setF({ q: '', cari: '', tur: '', bas: '', bit: '', mukerrer: '' })}>Filtreleri temizle</button></div>
              : <div style={{ marginTop: 8 }}><button className="muh-btn birincil" onClick={() => setDuzenle({})}>İlk hareketi ekle</button></div>}
          </Bos>
        ) : (
          <div className="muh-tablo-kap yuksek">
            <table>
              <thead>
                <tr>
                  <th>Tarih</th><th>Cari</th><th>İşlem Türü</th><th>Belge No</th><th>Açıklama</th>
                  <th className="sayi">Tutar</th><th className="sayi">Borç</th><th className="sayi">Alacak</th>
                </tr>
              </thead>
              <tbody>
                {q.data.kayitlar.map(h => (
                  <tr key={h.id} className={`tiklanir${renkli && h.seviye ? ` mk-${h.seviye}` : ''}`}
                      onClick={() => setDuzenle(h)} tabIndex={0}
                      onKeyDown={e => { if (e.key === 'Enter') setDuzenle(h); }}>
                    <td className="kisa">{h.tarih ? tarihTR(h.tarih) : <span className="eksi">tarih yok</span>}</td>
                    <td>{h.cari}</td>
                    <td><Rozet tur={h.islem_turu} /></td>
                    <td className="kisa soluk">{h.belge_no || ''}</td>
                    <td className="aciklama">{h.aciklama || ''}</td>
                    <td className="sayi"><Tutar n={h.tutar} renkli /></td>
                    <td className="sayi borc">{h.borc ? tl(h.borc) : ''}</td>
                    <td className="sayi alacak">{h.alacak ? tl(h.alacak) : ''}</td>
                  </tr>
                ))}
              </tbody>
              <tfoot>
                <tr>
                  <td colSpan={5}>{q.data.kayitlar.length} kayıt</td>
                  <td className="sayi" />
                  <td className="sayi borc">{tl(q.data.toplam.borc)}</td>
                  <td className="sayi alacak">{tl(q.data.toplam.alacak)}</td>
                </tr>
              </tfoot>
            </table>
          </div>
        )
      )}
      <p className="muh-not">Borç sütunu ALACAK ve GİDER, Alacak sütunu GELİR ve BORÇ kayıtlarının tutarını gösterir (e-tablodaki formülle aynı). Düzenlemek için satıra tıklayın.</p>

      {duzenle && <HareketPaneli kayit={duzenle} cariler={cariler.data} onKapat={() => setDuzenle(null)} />}
    </>
  );
}

export function HareketPaneli({ kayit, cariler, onKapat, sabitCari }) {
  const qc = useQueryClient();
  const yeni = !kayit.id;
  const [form, setForm] = useState({
    tarih: kayit.tarih || bugun(), cari: kayit.cari || sabitCari || '', islem_turu: kayit.islem_turu || 'ALACAK',
    belge_no: kayit.belge_no || '', aciklama: kayit.aciklama || '', tutar: kayit.tutar ?? '',
  });
  const [silOnay, setSilOnay] = useState(false);
  const bitti = () => { qc.invalidateQueries({ queryKey: ['muh'] }); onKapat(); };
  const kaydet = useMutation({ mutationFn: () => (yeni ? muh.hareketEkle(form) : muh.hareketKaydet(kayit.id, form)), onSuccess: bitti });
  const sil = useMutation({ mutationFn: () => muh.hareketSil(kayit.id), onSuccess: bitti });
  const set = (k) => (e) => setForm({ ...form, [k]: e.target.value });
  const tur = TURLER.find(t => t.kod === form.islem_turu);

  return (
    <Panel baslik={yeni ? 'Yeni cari hareket' : 'Cari hareketi düzenle'} onKapat={onKapat} altBilgi={<>
      {!yeni && (silOnay
        ? <button className="muh-btn tehlike" onClick={() => sil.mutate()} disabled={sil.isPending}>{tl(kayit.tutar)} tutarlı hareketi sil</button>
        : <button className="muh-btn tehlike" onClick={() => setSilOnay(true)}>Sil…</button>)}
      <span style={{ flex: 1 }} />
      <button className="muh-btn" onClick={onKapat}>Vazgeç</button>
      <button className="muh-btn birincil" onClick={() => kaydet.mutate()} disabled={kaydet.isPending}>
        {kaydet.isPending ? 'Kaydediliyor…' : yeni ? 'Hareketi ekle' : 'Değişiklikleri kaydet'}
      </button>
    </>}>
      {(kaydet.error || sil.error) && <div className="muh-uyari" role="alert">{hataMesaji(kaydet.error || sil.error)}</div>}
      <div className="iki-sutun">
        <Alan etiket="Tarih"><input type="date" value={form.tarih} onChange={set('tarih')} required /></Alan>
        <Alan etiket="İşlem türü">
          <select value={form.islem_turu} onChange={set('islem_turu')}>
            {TURLER.map(t => <option key={t.kod} value={t.kod}>{t.kod} — {t.ad}</option>)}
          </select>
        </Alan>
      </div>
      <p className="muh-not" style={{ marginTop: -4 }}>{tur?.aciklama}</p>
      <Alan etiket="Cari">
        <input list="muh-cari-form" value={form.cari} onChange={set('cari')} readOnly={!!sabitCari} />
      </Alan>
      <CariListesi id="muh-cari-form" cariler={cariler} />
      <div className="iki-sutun">
        <Alan etiket="Belge no"><input value={form.belge_no} onChange={set('belge_no')} placeholder="ör. BIG2026000000002 veya BANKA" /></Alan>
        <Alan etiket="Tutar (₺)"><input type="number" step="0.01" inputMode="decimal" value={form.tutar} onChange={set('tutar')} /></Alan>
      </div>
      <Alan etiket="Açıklama"><textarea value={form.aciklama} onChange={set('aciklama')} /></Alan>
      {!yeni && kayit.kaynak_satir && <p className="muh-not">E-tablodaki Hareketler sayfasının {kayit.kaynak_satir}. satırından aktarıldı.</p>}
    </Panel>
  );
}
