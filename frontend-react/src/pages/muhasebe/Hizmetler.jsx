import { useState, useMemo } from 'react';
import { useQuery, useMutation, useQueryClient } from '@tanstack/react-query';
import { muh, hataMesaji } from '../../api/muhasebe.js';
import { tl, tarihTR } from './bicim.js';
import { Yukleniyor, HataKutusu, Bos, Panel, Alan } from './ortak.jsx';

const PERIYOTLAR = ['Aylık', 'Yıllık', 'Adet'];

export default function Hizmetler() {
  const [gorunum, setGorunum] = useState('firma');
  return (
    <>
      <div className="muh-lejant" role="tablist" aria-label="Hizmet görünümü" style={{ marginBottom: '.75rem' }}>
        <button role="tab" aria-pressed={gorunum === 'firma'} onClick={() => setGorunum('firma')}>Firmaların aldığı hizmetler</button>
        <button role="tab" aria-pressed={gorunum === 'katalog'} onClick={() => setGorunum('katalog')}>Uygulama fiyat listesi</button>
      </div>
      {gorunum === 'firma' ? <FirmaHizmetleri /> : <Katalog />}
    </>
  );
}

/* ── Uygulama Fiyat Tablosu J:R — firmaların aldığı hizmetler ── */
function FirmaHizmetleri() {
  const [yil, setYil] = useState(null);
  const [ara, setAra] = useState('');
  const [duzenle, setDuzenle] = useState(null);
  const q = useQuery({ queryKey: ['muh', 'firma-hizmetleri', yil], queryFn: () => muh.firmaHizmetleri(yil ?? undefined) });

  const gruplar = useMemo(() => {
    const g = new Map();
    for (const r of q.data?.kayitlar || []) {
      if (!g.has(r.firma)) g.set(r.firma, { firma: r.firma, baslangic: r.baslangic, satirlar: [], aylik: 0, yillik: 0 });
      const x = g.get(r.firma);
      x.satirlar.push(r);
      if (r.periyot === 'Aylık') x.aylik += r.toplam;          // e-tablo: Aylık Fatura Bedeli
      if (r.periyot === 'Yıllık') x.yillik += r.toplam;        // e-tablo: Yıllık Fatura Bedeli
    }
    const s = ara.trim().toLocaleLowerCase('tr');
    return [...g.values()].filter(x => !s || x.firma.toLocaleLowerCase('tr').includes(s)
      || x.satirlar.some(r => `${r.birim || ''} ${r.hizmet}`.toLocaleLowerCase('tr').includes(s)));
  }, [q.data, ara]);

  const top = gruplar.reduce((a, g) => ({ aylik: a.aylik + g.aylik, yillik: a.yillik + g.yillik }), { aylik: 0, yillik: 0 });
  const firmaAdlari = [...new Set((q.data?.kayitlar || []).map(r => r.firma))];

  if (q.isLoading) return <Yukleniyor />;
  if (q.error) return <HataKutusu hata={q.error} />;
  const d = q.data;

  return (
    <>
      <div className="muh-kpi">
        <div><div className="etiket">Firma sayısı</div><div className="deger">{gruplar.length}</div></div>
        <div><div className="etiket">Aylık fatura bedeli toplamı</div><div className="deger">{tl(top.aylik)}</div><div className="alt">KDV hariç</div></div>
        <div><div className="etiket">Yıllık fatura bedeli toplamı</div><div className="deger">{tl(top.yillik)}</div><div className="alt">KDV hariç</div></div>
        <div><div className="etiket">{d.yil} yıllık toplam ciro beklentisi</div><div className="deger">{tl(top.aylik * 12 + top.yillik)}</div><div className="alt">Aylık × 12 + yıllık</div></div>
      </div>
      <div className="muh-arac">
        {d.yillar.length > 1 && (
          <Alan etiket="Yıl">
            <select value={d.yil} onChange={e => setYil(+e.target.value)}>{d.yillar.map(y => <option key={y}>{y}</option>)}</select>
          </Alan>
        )}
        <Alan etiket="Ara"><input type="search" value={ara} onChange={e => setAra(e.target.value)} placeholder="Firma, birim, hizmet" style={{ width: 240 }} /></Alan>
        <span className="bosluk" />
        <button className="muh-btn birincil" onClick={() => setDuzenle({ yil: d.yil })}>Hizmet satırı ekle</button>
      </div>
      {gruplar.length === 0 ? <Bos>{ara ? 'Eşleşen firma yok.' : `${d.yil} için kayıtlı firma hizmeti yok.`}</Bos> : (
        <div className="muh-tablo-kap yuksek">
          <table>
            <thead>
              <tr>
                <th>Firma</th><th>Başlangıç</th><th>Birim</th><th>Hizmet</th><th>Periyot</th>
                <th className="sayi">Miktar</th><th className="sayi">Birim Fiyat</th><th className="sayi">Toplam</th>
                <th className="sayi">Aylık Fatura</th><th className="sayi">Yıllık Fatura</th>
              </tr>
            </thead>
            <tbody>
              {gruplar.map(g => g.satirlar.map((r, i) => (
                <tr key={r.id} className={`tiklanir${i === 0 ? ' grup-bas' : ''}`} tabIndex={0}
                    onClick={() => setDuzenle(r)} onKeyDown={e => { if (e.key === 'Enter') setDuzenle(r); }}>
                  <td>{i === 0 ? <strong>{g.firma}</strong> : ''}</td>
                  <td className="kisa">{i === 0 ? tarihTR(g.baslangic) : ''}</td>
                  <td className="soluk">{r.birim || ''}</td>
                  <td>{r.hizmet}</td>
                  <td className="kisa">{r.periyot || '—'}</td>
                  <td className="sayi">{r.miktar}</td>
                  <td className="sayi">{tl(r.birim_fiyat)}</td>
                  <td className="sayi">{tl(r.toplam)}</td>
                  <td className="sayi">{i === 0 ? <strong>{tl(g.aylik)}</strong> : ''}</td>
                  <td className="sayi">{i === 0 && g.yillik ? <strong>{tl(g.yillik)}</strong> : ''}</td>
                </tr>
              )))}
            </tbody>
          </table>
        </div>
      )}
      <p className="muh-not">Toplam = Miktar × Birim fiyat. Aylık/Yıllık fatura bedeli, firmanın o periyottaki satırlarının toplamıdır. Düzenlemek için satıra tıklayın.</p>
      {duzenle && <FirmaHizmetPaneli kayit={duzenle} firmalar={firmaAdlari} onKapat={() => setDuzenle(null)} />}
    </>
  );
}

function FirmaHizmetPaneli({ kayit, firmalar, onKapat }) {
  const qc = useQueryClient();
  const yeni = !kayit.id;
  const [form, setForm] = useState({
    yil: kayit.yil, firma: kayit.firma || '', birim: kayit.birim || '', baslangic: kayit.baslangic || '',
    hizmet: kayit.hizmet || '', periyot: kayit.periyot || 'Aylık', miktar: kayit.miktar ?? 1, birim_fiyat: kayit.birim_fiyat ?? '',
  });
  // E-tablodan gelen satırlarda toplam elle girilmiş olabilir (ör. TSM: 1 × 500 = 0). Formülle uyumsuzsa koru.
  const elleToplam = !yeni && Math.abs(kayit.toplam - kayit.miktar * kayit.birim_fiyat) > 0.005;
  const [toplamKoru, setToplamKoru] = useState(elleToplam);
  const [silOnay, setSilOnay] = useState(false);
  const katalog = useQuery({ queryKey: ['muh', 'katalog'], queryFn: muh.katalog });
  const bitti = () => { qc.invalidateQueries({ queryKey: ['muh'] }); onKapat(); };
  const govde = () => ({ ...form, toplam: toplamKoru ? kayit.toplam : undefined });
  const kaydet = useMutation({ mutationFn: () => (yeni ? muh.firmaHizmetEkle(govde()) : muh.firmaHizmetKaydet(kayit.id, govde())), onSuccess: bitti });
  const sil = useMutation({ mutationFn: () => muh.firmaHizmetSil(kayit.id), onSuccess: bitti });
  const set = (k) => (e) => setForm({ ...form, [k]: e.target.value });
  const hesap = (Number(form.miktar) || 0) * (Number(form.birim_fiyat) || 0);

  return (
    <Panel baslik={yeni ? 'Firma hizmeti ekle' : 'Firma hizmetini düzenle'} onKapat={onKapat} altBilgi={<>
      {!yeni && (silOnay
        ? <button className="muh-btn tehlike" onClick={() => sil.mutate()} disabled={sil.isPending}>"{kayit.hizmet}" satırını sil</button>
        : <button className="muh-btn tehlike" onClick={() => setSilOnay(true)}>Sil…</button>)}
      <span style={{ flex: 1 }} />
      <button className="muh-btn" onClick={onKapat}>Vazgeç</button>
      <button className="muh-btn birincil" onClick={() => kaydet.mutate()} disabled={kaydet.isPending}>{yeni ? 'Satırı ekle' : 'Değişiklikleri kaydet'}</button>
    </>}>
      {(kaydet.error || sil.error) && <div className="muh-uyari" role="alert">{hataMesaji(kaydet.error || sil.error)}</div>}
      <div className="iki-sutun">
        <Alan etiket="Firma"><input list="muh-firmalar" value={form.firma} onChange={set('firma')} /></Alan>
        <Alan etiket="Birim (isteğe bağlı)"><input value={form.birim} onChange={set('birim')} placeholder="ör. Sigorta, Balıkesir" /></Alan>
      </div>
      <datalist id="muh-firmalar">{firmalar.map(f => <option key={f} value={f} />)}</datalist>
      <div className="iki-sutun">
        <Alan etiket="Yıl"><input type="number" value={form.yil} onChange={set('yil')} /></Alan>
        <Alan etiket="Başlangıç tarihi"><input type="date" value={form.baslangic} onChange={set('baslangic')} /></Alan>
      </div>
      <Alan etiket="Hizmet">
        <input list="muh-katalog" value={form.hizmet} onChange={e => {
          const k = (katalog.data || []).find(x => x.ad === e.target.value);
          setForm({ ...form, hizmet: e.target.value, ...(k && yeni ? { birim_fiyat: k.fiyat ?? form.birim_fiyat, periyot: k.periyot || form.periyot } : {}) });
        }} />
      </Alan>
      <datalist id="muh-katalog">{(katalog.data || []).filter(k => k.secilebilir).map(k => <option key={k.id} value={k.ad} />)}</datalist>
      <div className="iki-sutun">
        <Alan etiket="Periyot">
          <select value={form.periyot} onChange={set('periyot')}>{PERIYOTLAR.map(p => <option key={p}>{p}</option>)}</select>
        </Alan>
        <Alan etiket="Miktar"><input type="number" step="1" value={form.miktar} onChange={set('miktar')} /></Alan>
      </div>
      <Alan etiket="Birim fiyat (₺, KDV hariç)"><input type="number" step="0.01" value={form.birim_fiyat} onChange={set('birim_fiyat')} /></Alan>
      <p className="muh-not" style={{ margin: 0 }}>
        Toplam: <strong>{tl(toplamKoru ? kayit.toplam : hesap)}</strong>
      </p>
      {elleToplam && (
        <label style={{ display: 'flex', gap: 6, alignItems: 'flex-start', fontSize: 12 }}>
          <input type="checkbox" checked={toplamKoru} onChange={e => setToplamKoru(e.target.checked)} />
          <span>E-tablodaki toplamı koru ({tl(kayit.toplam)}). Kaldırırsanız toplam {tl(hesap)} olarak yeniden hesaplanır.</span>
        </label>
      )}
    </Panel>
  );
}

/* ── Uygulama Fiyat Tablosu A:E — uygulama fiyat listesi ── */
function Katalog() {
  const q = useQuery({ queryKey: ['muh', 'katalog'], queryFn: muh.katalog });
  const [duzenle, setDuzenle] = useState(null);
  if (q.isLoading) return <Yukleniyor />;
  if (q.error) return <HataKutusu hata={q.error} />;
  return (
    <>
      <div className="muh-arac">
        <span className="bosluk" />
        <button className="muh-btn birincil" onClick={() => setDuzenle({})}>Uygulama ekle</button>
      </div>
      {q.data.length === 0 ? <Bos>Fiyat listesi boş.</Bos> : (
        <div className="muh-tablo-kap yuksek">
          <table>
            <thead><tr><th>Uygulama</th><th className="sayi">Fiyat</th><th>Süre</th><th>Teklife ekle</th></tr></thead>
            <tbody>
              {q.data.map(k => (
                <tr key={k.id} className={`tiklanir${!k.secilebilir && k.fiyat === null ? ' baslik-satir' : ''}`} tabIndex={0}
                    onClick={() => setDuzenle(k)} onKeyDown={e => { if (e.key === 'Enter') setDuzenle(k); }}>
                  <td style={{ paddingLeft: k.secilebilir ? 24 : undefined }}>{k.ad}</td>
                  <td className="sayi">{k.fiyat === null ? '' : tl(k.fiyat)}</td>
                  <td className="kisa">{k.periyot || ''}</td>
                  <td>{k.secilebilir ? (k.secili ? '✓ seçili' : '') : ''}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      )}
      <p className="muh-not">Kalın satırlar ürün grubu başlığıdır. "Teklife ekle" işaretli uygulamalar yeni teklif hazırlarken kalem olarak önerilir.</p>
      {duzenle && <KatalogPaneli kayit={duzenle} onKapat={() => setDuzenle(null)} />}
    </>
  );
}

function KatalogPaneli({ kayit, onKapat }) {
  const qc = useQueryClient();
  const yeni = !kayit.id;
  const [form, setForm] = useState({
    ad: kayit.ad || '', fiyat: kayit.fiyat ?? '', periyot: kayit.periyot || '',
    secilebilir: yeni ? true : kayit.secilebilir, secili: !!kayit.secili,
  });
  const [silOnay, setSilOnay] = useState(false);
  const bitti = () => { qc.invalidateQueries({ queryKey: ['muh'] }); onKapat(); };
  const kaydet = useMutation({ mutationFn: () => (yeni ? muh.katalogEkle(form) : muh.katalogKaydet(kayit.id, form)), onSuccess: bitti });
  const sil = useMutation({ mutationFn: () => muh.katalogSil(kayit.id), onSuccess: bitti });
  return (
    <Panel baslik={yeni ? 'Uygulama ekle' : 'Uygulamayı düzenle'} onKapat={onKapat} altBilgi={<>
      {!yeni && (silOnay
        ? <button className="muh-btn tehlike" onClick={() => sil.mutate()} disabled={sil.isPending}>"{kayit.ad}" satırını sil</button>
        : <button className="muh-btn tehlike" onClick={() => setSilOnay(true)}>Sil…</button>)}
      <span style={{ flex: 1 }} />
      <button className="muh-btn" onClick={onKapat}>Vazgeç</button>
      <button className="muh-btn birincil" onClick={() => kaydet.mutate()} disabled={kaydet.isPending}>{yeni ? 'Uygulamayı ekle' : 'Değişiklikleri kaydet'}</button>
    </>}>
      {(kaydet.error || sil.error) && <div className="muh-uyari" role="alert">{hataMesaji(kaydet.error || sil.error)}</div>}
      <Alan etiket="Uygulama"><input value={form.ad} onChange={e => setForm({ ...form, ad: e.target.value })} /></Alan>
      <div className="iki-sutun">
        <Alan etiket="Fiyat (₺)"><input type="number" step="0.01" value={form.fiyat} onChange={e => setForm({ ...form, fiyat: e.target.value })} /></Alan>
        <Alan etiket="Süre">
          <select value={form.periyot} onChange={e => setForm({ ...form, periyot: e.target.value })}>
            <option value="">—</option>{PERIYOTLAR.map(p => <option key={p}>{p}</option>)}
          </select>
        </Alan>
      </div>
      <label style={{ display: 'flex', gap: 6, fontSize: 13 }}>
        <input type="checkbox" checked={!form.secilebilir} onChange={e => setForm({ ...form, secilebilir: !e.target.checked, secili: false })} />
        Grup başlığı (fiyatlı ürün değil)
      </label>
      {form.secilebilir && (
        <label style={{ display: 'flex', gap: 6, fontSize: 13 }}>
          <input type="checkbox" checked={form.secili} onChange={e => setForm({ ...form, secili: e.target.checked })} />
          Yeni tekliflere kalem olarak öner
        </label>
      )}
    </Panel>
  );
}
