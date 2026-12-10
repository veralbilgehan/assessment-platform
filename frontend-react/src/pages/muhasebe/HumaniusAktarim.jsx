/**
 * Humanius ile personel maliyeti
 * Humanius İK programından alınan Excel dökümleri (personel listesi, bordro, izin, puantaj / PDKS, masraf, zimmet)
 * sütun eşleştirmesiyle aktarılır; istenirse aynı bilgiler elle girilir. Seçilen dönemin maliyeti bordrodaki fiili
 * tutarlarla, bordrosu olmayan kalemler kart bilgisiyle hesaplanır. Bilinmeyen bilgi tahminle doldurulmaz.
 */
import { useState, useMemo, useEffect } from 'react';
import { useQuery, useMutation, useQueryClient } from '@tanstack/react-query';
import { pm } from '../../api/personelMaliyet.js';
import { hataMesaji } from '../../api/muhasebe.js';
import { tl, sayi, tarihTR, bugun } from './bicim.js';
import { Yukleniyor, HataKutusu, Bos, Panel, Alan } from './ortak.jsx';

const BB = 'bilgi bulunamadı';
const TUR_SIRA = ['personel', 'bordro', 'izin', 'puantaj', 'masraf', 'zimmet'];
/** Elle girilebilen dönem bilgileri (sunucudaki KISI_ALANLARI ile aynı anahtarlar) */
const ELLE_ALANLAR = [
  ['bordro_brut', 'Brüt ücret', 'TL'], ['bordro_fm_tutar', 'Fazla mesai ücreti', 'TL'], ['prim', 'Prim', 'TL'],
  ['bordro_ikramiye', 'İkramiye', 'TL'], ['bordro_yan_hak', 'Yan haklar', 'TL'], ['bordro_sgk_isveren', 'SGK + işsizlik işveren', 'TL'],
  ['sgk_disi_odeme', 'Masraf / SGK dışı', 'TL'], ['fiili_calisma_saat', 'Normal çalışma', 'saat'], ['fiili_fm_saat', 'Fazla mesai', 'saat'],
  ['kullanilan_izin_gun', 'Yıllık izin', 'gün'], ['rapor_gun', 'Rapor / mazeret / ücretsiz', 'gün'],
];
const ALAN_AD = Object.fromEntries(ELLE_ALANLAR.map(([a, ad]) => [a, ad]));
const kisiAnahtari = (p) => (p.sicil_no ? String(p.sicil_no) : `p${p.id}`);
const calisiyorMu = (p, bas, bit) => p.ise_giris <= bit && (!p.cikis || p.cikis >= bas);
const tlB = (v) => (v === null || v === undefined ? BB : tl(v));
const sayiB = (v) => (v === null || v === undefined ? BB : sayi(v));
/** Dönemin ay sayısı (takvim günü / ortalama ay uzunluğu) */
const donemAy = (d) => ((Date.parse(d.bitis) - Date.parse(d.baslangic)) / 86400000 + 1) / (365.25 / 12);
const tarihSaat = (s) => (s ? new Date(s).toLocaleString('tr-TR', { day: '2-digit', month: '2-digit', year: 'numeric', hour: '2-digit', minute: '2-digit' }) : '');

export default function HumaniusAktarim({ onPersonel }) {
  const analizler = useQuery({ queryKey: ['pm', 'katki'], queryFn: pm.katkiListe });
  const [secili, setAnalizId] = useState(null);
  // Seçim yapılmadıysa (ya da seçilen dönem silindiyse) en son değişen dönem
  const liste = analizler.data?.kayitlar || [];
  const analizId = liste.some(a => a.id === secili) ? secili : liste[0]?.id ?? null;

  return (
    <>
      <p className="muh-not" style={{ marginTop: 0 }}>
        Humanius'ta personel, bordro, izin ve puantaj bilgilerini girip Excel dökümünü alın, burada <strong>Excel'den aktar</strong> ile yükleyin.
        Humanius dökümü yoksa aynı bilgileri aşağıdaki tabloya elle girebilirsiniz. Bordrodaki fiili tutarlar kart bilgisiyle yapılan hesabın yerine geçer;
        <strong> bilinmeyen bilgi tahminle doldurulmaz</strong>, raporda "bilgi bulunamadı" yazılır.
      </p>
      <DonemSecici analizler={analizler} analizId={analizId} onSec={setAnalizId} />
      {analizler.isLoading ? <Yukleniyor /> : analizler.error ? <HataKutusu hata={analizler.error} /> : (
        <>
          <Kaynaklar analizId={analizId} onPersonel={onPersonel} />
          {analizId && <ElleGiris analizId={analizId} />}
          {analizId && <MaliyetOzeti analizId={analizId} />}
        </>
      )}
    </>
  );
}

/* ═══════════════════════ DÖNEM ═══════════════════════ */
function DonemSecici({ analizler, analizId, onSec }) {
  const qc = useQueryClient();
  const [yeni, setYeni] = useState(false);
  const [form, setForm] = useState({ ad: '', sirket: '', baslangic: `${bugun().slice(0, 4)}-01-01`, bitis: bugun() });
  const olustur = useMutation({
    mutationFn: pm.katkiOlustur,
    onSuccess: (d) => { qc.invalidateQueries({ queryKey: ['pm', 'katki'] }); qc.setQueryData(['pm', 'katki', d.analiz.id], d); onSec(d.analiz.id); setYeni(false); },
  });
  const set = (a) => (e) => setForm({ ...form, [a]: e.target.value });
  const liste = analizler.data?.kayitlar || [];
  const bosListe = !analizler.isLoading && !liste.length;

  return (
    <div className="muh-kart" style={{ marginBottom: '1rem' }}><div className="muh-kart-ic pm-form">
      <div className="muh-arac">
        <h2 style={{ margin: 0 }}>Maliyet dönemi</h2>
        {liste.length > 0 && (
          <select aria-label="Maliyet dönemi" value={analizId || ''} onChange={(e) => onSec(Number(e.target.value))}>
            {liste.map(a => <option key={a.id} value={a.id}>{a.ad} ({tarihTR(a.baslangic)}–{tarihTR(a.bitis)})</option>)}
          </select>
        )}
        <span className="bosluk" />
        {!yeni && !bosListe && <button className="muh-btn" onClick={() => setYeni(true)}>Yeni dönem</button>}
      </div>
      <p className="muh-not">Bordro, izin, puantaj ve masraf dökümleri seçili döneme yazılır; dönem dışındaki satırlar alınmaz. Aynı dönem "Gelir katkısı analizi" sekmesinde de açılır.</p>
      {(yeni || bosListe) && (
        <>
          <div className="pm-uc" style={{ marginTop: '.75rem' }}>
            <Alan etiket="Dönem adı *"><input value={form.ad} onChange={set('ad')} placeholder="ör. 2026 Ocak–Kasım maliyeti" /></Alan>
            <Alan etiket="Şirket adı"><input value={form.sirket} onChange={set('sirket')} /></Alan>
            <Alan etiket="Başlangıç *"><input type="date" value={form.baslangic} onChange={set('baslangic')} /></Alan>
            <Alan etiket="Bitiş *"><input type="date" value={form.bitis} onChange={set('bitis')} /></Alan>
          </div>
          <div className="muh-arac" style={{ marginTop: '.75rem' }}>
            <span className="bosluk" />
            {!bosListe && <button className="muh-btn" onClick={() => setYeni(false)}>Vazgeç</button>}
            <button className="muh-btn birincil" disabled={!form.ad.trim() || !form.baslangic || !form.bitis || form.bitis < form.baslangic || olustur.isPending}
              onClick={() => olustur.mutate(form)}>Dönemi oluştur</button>
          </div>
          {olustur.error && <div className="muh-uyari" role="alert">{hataMesaji(olustur.error)}</div>}
        </>
      )}
    </div></div>
  );
}

/* ═══════════════════════ VERİ KAYNAKLARI ═══════════════════════ */
function Kaynaklar({ analizId, onPersonel }) {
  const qc = useQueryClient();
  const tanim = useQuery({ queryKey: ['pm', 'humanius', 'tanimlar'], queryFn: pm.humaniusTanimlar, staleTime: 5 * 60 * 1000 });
  const gunluk = useQuery({ queryKey: ['pm', 'humanius', 'gunluk', analizId], queryFn: () => pm.humaniusGunluk(analizId) });
  const analiz = useQuery({ queryKey: ['pm', 'katki', analizId], queryFn: () => pm.katkiGetir(analizId), enabled: !!analizId });
  const [acik, setAcik] = useState(null);
  const geriAl = useMutation({
    mutationFn: (tur) => pm.humaniusGeriAl(tur, analizId),
    onSuccess: (d) => { qc.setQueryData(['pm', 'katki', analizId], d); qc.invalidateQueries({ queryKey: ['pm', 'katki-sonuc', analizId] }); },
  });
  const sablon = useMutation({ mutationFn: pm.humaniusSablonIndir });
  if (tanim.isLoading) return <Yukleniyor />;
  if (tanim.error) return <HataKutusu hata={tanim.error} />;
  const T = tanim.data.turler;
  const son = (tur) => (gunluk.data?.kayitlar || []).find(g => g.tur === tur && (!T[tur].donemli || g.analiz_id === analizId));
  const donemde = analiz.data?.analiz?.girdiler?._humanius || {};

  return (
    <div className="muh-kart" style={{ marginBottom: '1rem' }}><div className="muh-kart-ic">
      <div className="muh-arac">
        <h2 style={{ margin: 0 }}>Humanius dökümleri</h2>
        <span className="bosluk" />
        <button className="muh-btn" onClick={onPersonel}>Personel kartlarını elle düzenle</button>
      </div>
      <div className="muh-tablo-kap" style={{ marginTop: '.75rem' }}><table className="pm-kaynaklar">
        <thead><tr><th>Döküm</th><th>Nereye yazılır</th><th>Son aktarım</th><th /></tr></thead>
        <tbody>{TUR_SIRA.filter(t => T[t]).map(t => {
          const g = son(t);
          const yazili = T[t].donemli ? donemde[t] : null;
          return (
            <tr key={t}>
              <td><strong>{T[t].ad}</strong><div className="soluk" style={{ fontSize: 12, maxWidth: 520 }}>{T[t].aciklama}</div></td>
              <td className="kisa">{{ kart: 'Personel kartları', donem: 'Seçili dönem', varlik: 'Zimmet (amortisman)' }[T[t].hedef]}</td>
              <td className="kisa">
                {T[t].donemli
                  ? (yazili ? <>{tarihTR(yazili.tarih)} · {yazili.kisi} kişi<div className="soluk">{yazili.dosya_adi}</div></> : <span className="soluk">aktarılmadı</span>)
                  : (g ? <>{tarihSaat(g.tarih)}<div className="soluk">{g.dosya_adi}</div></> : <span className="soluk">aktarılmadı</span>)}
              </td>
              <td className="kisa" style={{ textAlign: 'right' }}>
                <button className="muh-btn birincil kucuk" disabled={T[t].donemli && !analizId} onClick={() => setAcik(t)}>Excel'den aktar</button>{' '}
                <button className="muh-btn kucuk" onClick={() => sablon.mutate(t)} title="Humanius dökümü yoksa elle doldurmak için boş başlık satırı">Şablon</button>{' '}
                {yazili && <button className="muh-btn kucuk tehlike" disabled={geriAl.isPending}
                  onClick={() => { if (window.confirm(`${T[t].ad} aktarımı bu dönemden kaldırılsın mı? Diğer dökümlerin verisi kalır.`)) geriAl.mutate(t); }}>Geri al</button>}
              </td>
            </tr>
          );
        })}</tbody>
      </table></div>
      <HataKutusu hata={geriAl.error || sablon.error} />
      {acik && <AktarimPaneli tur={acik} tanim={T[acik]} analizId={analizId} onKapat={() => setAcik(null)} />}
    </div></div>
  );
}

/* ═══════════════════════ AKTARIM PANELİ ═══════════════════════ */
function AktarimPaneli({ tur, tanim, analizId, onKapat }) {
  const qc = useQueryClient();
  const [dosya, setDosya] = useState(null);
  const [sayfa, setSayfa] = useState('');
  const [secim, setSecim] = useState({});
  const [onizleme, setOnizleme] = useState(null);
  const [bitti, setBitti] = useState(null);
  const istek = () => ({ dosya, analiz_id: tanim.donemli ? analizId : undefined, sayfa: sayfa || undefined, eslesme: Object.keys(secim).length ? secim : undefined });
  const onizle = useMutation({ mutationFn: () => pm.humaniusAktar(tur, istek(), false), onSuccess: setOnizleme });
  const kaydet = useMutation({
    mutationFn: () => pm.humaniusAktar(tur, istek(), true),
    onSuccess: (d) => {
      setBitti(d);
      qc.invalidateQueries({ queryKey: ['pm'] });
    },
  });
  // Dosya, sayfa ya da eşleştirme değişince önizleme yenilenir
  useEffect(() => {
    if (!dosya) return;
    onizle.mutate();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [dosya, sayfa, secim]);

  const o = onizleme?.sonuc;
  const hazir = o && !o.hata && !o.hatali.length && !onizle.isPending;
  const sec = (i, alan) => setSecim({ ...secim, [i]: alan || '_yok' });

  return (
    <Panel baslik={`Humanius'tan aktar — ${tanim.ad}`} onKapat={onKapat} genis altBilgi={bitti ? (
      <button className="muh-btn birincil" onClick={onKapat}>Kapat</button>
    ) : (
      <>
        <button className="muh-btn" onClick={onKapat}>Vazgeç</button>
        <button className="muh-btn birincil" disabled={!hazir || kaydet.isPending} onClick={() => kaydet.mutate()}>
          {kaydet.isPending ? 'Aktarılıyor…' : 'Aktar'}
        </button>
      </>
    )}>
      <p className="muh-not" style={{ marginTop: 0 }}>{tanim.aciklama}</p>
      {bitti ? <AktarimSonucu tanim={tanim} d={bitti} /> : (
        <>
          <Alan etiket="Humanius Excel dökümü (.xlsx, .xls, .csv)">
            <input type="file" accept=".xlsx,.xls,.csv" onChange={(e) => { setDosya(e.target.files?.[0] || null); setSayfa(''); setSecim({}); setOnizleme(null); }} />
          </Alan>
          {onizleme?.sayfalar?.length > 1 && (
            <Alan etiket="Sayfa">
              <select value={sayfa || onizleme.sayfa} onChange={(e) => { setSayfa(e.target.value); setSecim({}); }}>
                {onizleme.sayfalar.map(s => <option key={s}>{s}</option>)}
              </select>
            </Alan>
          )}
          {onizle.isPending && <div className="muh-not">Dosya okunuyor…</div>}
          <HataKutusu hata={onizle.error || kaydet.error} />
          {onizleme && (
            <>
              <div>
                <div className="pm-etiket">Sütun eşleştirmesi ({onizleme.baslik_satiri}. satır başlık) — tanınmayan sütunu bir kez seçin, seçim sonraki aktarımlar için saklanır</div>
                <div className="muh-tablo-kap"><table>
                  <thead><tr><th>Dosyadaki sütun</th><th>İlk değer</th><th>Uygulamadaki alan</th></tr></thead>
                  <tbody>{onizleme.sutunlar.map(s => (
                    <tr key={s.i}>
                      <td className="kisa">{s.baslik}</td>
                      <td className="soluk" style={{ maxWidth: 200, overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap' }}>
                        {s.kaynak === 'yoksay' && !s.alan ? <em>gizlendi</em> : (s.ornek ?? '—')}
                      </td>
                      <td>
                        {s.kaynak === 'yoksay'
                          ? <span className="soluk">Aktarılmaz — {s.neden}</span>
                          : (
                            <select aria-label={`${s.baslik} sütununun alanı`} value={s.alan || ''} onChange={(e) => sec(s.i, e.target.value)}>
                              <option value="">— kullanma —</option>
                              {onizleme.alanlar.map(a => <option key={a.anahtar} value={a.anahtar}>{a.ad}</option>)}
                            </select>
                          )}
                        {s.alan && s.kaynak === 'otomatik' && <span className="soluk" style={{ marginLeft: 6, fontSize: 11 }}>otomatik</span>}
                        {s.alan && s.kaynak === 'kayitli' && <span className="soluk" style={{ marginLeft: 6, fontSize: 11 }}>önceki seçim</span>}
                      </td>
                    </tr>
                  ))}</tbody>
                </table></div>
              </div>
              {o?.hata ? <div className="muh-uyari" role="alert">{o.hata}</div> : o && <OnizlemeSonucu tanim={tanim} o={o} />}
            </>
          )}
        </>
      )}
    </Panel>
  );
}

function OnizlemeSonucu({ tanim, o }) {
  const kart = tanim.hedef === 'kart', varlik = tanim.hedef === 'varlik';
  return (
    <>
      <div className={o.hatali.length ? 'muh-uyari' : 'pm-basari'} role="status">
        {kart ? `${o.ozet.kisi} kart: ${o.ozet.yeni} yeni, ${o.ozet.guncel} güncellenecek.`
          : varlik ? `${o.ozet.kisi} kişiye ${o.ozet.varlik} zimmet yazılacak.`
            : `${o.ozet.kisi} kişinin dönem bilgisi yazılacak${o.ozet.alanlar.length ? `: ${o.ozet.alanlar.map(a => ALAN_AD[a] || a).join(', ')}` : ''}.`}
        {o.ozet.kart_guncelle > 0 && ` ${o.ozet.kart_guncelle} kişinin kalan izni karta yazılacak.`}
        {o.hatali.length > 0 && ` ${o.hatali.length} satır hatalı: düzeltilmeden aktarılmaz.`}
      </div>
      {o.hatali.length > 0 && (
        <SatirTablosu baslik="Hatalı satırlar" satirlar={o.hatali.map(h => [h.satir, h.sicil_no, h.ad_soyad, h.hatalar.join(' · ')])} />
      )}
      {o.eslesmeyen.length > 0 && (
        <SatirTablosu baslik={`Kartı bulunmayan kişiler (${o.eslesmeyen.length}) — alınmaz; önce personel listesini aktarın`}
          satirlar={o.eslesmeyen.map(h => [h.satir, h.sicil_no, h.ad_soyad, h.neden])} />
      )}
      {(o.uyarilar.length > 0 || o.atlanan.length > 0) && (
        <ul className="pm-uyarilar">
          {o.uyarilar.map((u, i) => <li key={`u${i}`}>{u}</li>)}
          {o.atlanan.slice(0, 15).map((a, i) => <li key={`a${i}`}>{a.satir ? `Satır ${a.satir}: ` : ''}{a.neden}</li>)}
          {o.atlanan.length > 15 && <li>… ve {o.atlanan.length - 15} satır daha atlandı</li>}
        </ul>
      )}
      {kart && o.kartlar.length > 0 && (
        <SatirTablosu baslik="İlk kayıtlar" basliklar={['Sicil', 'Ad soyad', 'Departman', 'Pozisyon', 'İşe giriş', 'Ücret', '']}
          satirlar={o.kartlar.map(k => [k.sicil_no, k.ad_soyad, k.departman || '—', k.pozisyon || '—', tarihTR(k.ise_giris),
            k.brut_ucret ? tl(k.brut_ucret) : <span className="soluk">bordrodan</span>, k.yeni ? 'yeni' : 'güncelle'])} />
      )}
      {varlik && o.varliklar.length > 0 && (
        <SatirTablosu baslik="İlk zimmetler" basliklar={['Satır', 'Demirbaş', 'Bedel', 'Ömür (yıl)', 'Tarih']}
          satirlar={o.varliklar.map(v => [v.satir, v.ad, tl(v.bedel), sayi(v.faydali_omur_yil), tarihTR(v.alim_tarihi)])} />
      )}
      {!kart && !varlik && o.ornek.length > 0 && (
        <SatirTablosu baslik="İlk kişiler (dönem toplamı)" basliklar={['Sicil', 'Ad soyad', ...o.ozet.alanlar.map(a => ALAN_AD[a] || a)]}
          satirlar={o.ornek.map(k => [k.sicil_no, k.ad_soyad, ...o.ozet.alanlar.map(a => (k.degerler[a] === undefined ? '—' : sayi(k.degerler[a])))])} sayisal={2} />
      )}
    </>
  );
}

function SatirTablosu({ baslik, basliklar = ['Satır', 'Sicil', 'Ad soyad', 'Açıklama'], satirlar, sayisal }) {
  return (
    <div>
      <div className="pm-etiket">{baslik}</div>
      <div className="muh-tablo-kap" style={{ maxHeight: 260, overflowY: 'auto' }}><table>
        <thead><tr>{basliklar.map((b, i) => <th key={i} className={sayisal !== undefined && i >= sayisal ? 'sayi' : undefined}>{b}</th>)}</tr></thead>
        <tbody>{satirlar.map((r, j) => <tr key={j}>{r.map((c, i) => <td key={i} className={sayisal !== undefined && i >= sayisal ? 'sayi' : undefined}>{c ?? '—'}</td>)}</tr>)}</tbody>
      </table></div>
    </div>
  );
}

function AktarimSonucu({ tanim, d }) {
  const o = d.ozet;
  return (
    <>
      <div className="pm-basari" role="status">
        {tanim.hedef === 'kart' ? `Aktarıldı: ${o.eklenen} yeni kart, ${o.guncellenen} kart güncellendi.`
          : tanim.hedef === 'varlik' ? `Aktarıldı: ${o.kisi} kişiye ${o.varlik} zimmet yazıldı.`
            : `Aktarıldı: ${o.kisi} kişinin dönem bilgisi yazıldı.`}
        {o.eslesmeyen > 0 && ` Kartı bulunmayan ${o.eslesmeyen} satır alınmadı.`}
      </div>
      {(d.uyarilar.length > 0 || d.atlanan.length > 0) && (
        <ul className="pm-uyarilar">
          {d.uyarilar.map((u, i) => <li key={`u${i}`}>{u}</li>)}
          {d.atlanan.slice(0, 10).map((a, i) => <li key={`a${i}`}>{a.satir ? `Satır ${a.satir}: ` : ''}{a.neden}</li>)}
        </ul>
      )}
    </>
  );
}

/* ═══════════════════════ ELLE GİRİŞ ═══════════════════════ */
function ElleGiris({ analizId }) {
  const qc = useQueryClient();
  const personel = useQuery({ queryKey: ['pm', 'personel'], queryFn: pm.personel });
  const analiz = useQuery({ queryKey: ['pm', 'katki', analizId], queryFn: () => pm.katkiGetir(analizId) });
  const [ara, setAra] = useState('');
  const [acik, setAcik] = useState(false);
  const yaz = useMutation({
    mutationFn: (yanitlar) => pm.katkiYanitla(analizId, yanitlar),
    onSuccess: (d) => { qc.setQueryData(['pm', 'katki', analizId], d); qc.invalidateQueries({ queryKey: ['pm', 'katki-sonuc', analizId] }); },
  });
  const a = analiz.data?.analiz;
  const kapsam = useMemo(() => {
    if (!a || !personel.data) return [];
    const s = ara.trim().toLocaleLowerCase('tr');
    return personel.data.kayitlar.filter(p => calisiyorMu(p, a.baslangic, a.bitis))
      .filter(p => !s || `${p.sicil_no || ''} ${p.ad_soyad} ${p.departman || ''}`.toLocaleLowerCase('tr').includes(s));
  }, [a, personel.data, ara]);
  if (!a) return null;
  const g = a.girdiler || {};
  const deger = (p, alan) => (g.kisi_alanlari?.[alan] === 'veri' ? g.kisiler?.[kisiAnahtari(p)]?.[alan] : undefined);
  const kaydet = (p, alan, ham) => {
    const s = String(ham).trim();
    const onceki = deger(p, alan);
    if (s === '') { if (onceki !== undefined) yaz.mutate([{ yol: ['kisiler', kisiAnahtari(p), alan], deger: null }]); return; }
    const v = Number(s.replace(/\./g, '').replace(',', '.'));
    if (!Number.isFinite(v) || v < 0 || v === onceki) return;
    yaz.mutate([{ yol: ['kisi_alanlari', alan], deger: 'veri' }, { yol: ['kisiler', kisiAnahtari(p), alan], deger: v }]);
  };

  return (
    <div className="muh-kart" style={{ marginBottom: '1rem' }}><div className="muh-kart-ic">
      <div className="muh-arac">
        <h2 style={{ margin: 0 }}>Dönem bilgilerini elle gir</h2>
        <span className="soluk" style={{ fontSize: 12 }}>{kapsam.length} kişi dönemde çalışıyor</span>
        <span className="bosluk" />
        <button className="muh-btn" aria-expanded={acik} onClick={() => setAcik(!acik)}>{acik ? 'Tabloyu gizle' : 'Tabloyu aç'}</button>
      </div>
      <p className="muh-not">Dönem toplamlarını girin (ör. dönemdeki toplam brüt ücret). Boş hücre "bilgi yok" sayılır: maliyet kart bilgisiyle hesaplanır, izin ve saat için raporda "bilgi bulunamadı" yazılır. Sonraki Humanius aktarımı aynı kişinin aynı alanının üstüne yazar.</p>
      {acik && (personel.isLoading ? <Yukleniyor /> : kapsam.length === 0 && !ara ? <Bos>Bu dönemde çalışan personel yok. Önce personel listesini aktarın ya da kart ekleyin.</Bos> : (
        <>
          <div className="muh-arac" style={{ margin: '.75rem 0 .5rem' }}>
            <input type="search" aria-label="Kişi ara" placeholder="Sicil, ad ya da departman" value={ara} onChange={(e) => setAra(e.target.value)} />
            {yaz.isPending && <span className="soluk" style={{ fontSize: 12 }}>Kaydediliyor…</span>}
          </div>
          <HataKutusu hata={yaz.error} />
          <div className="muh-tablo-kap yuksek"><table className="pm-elle">
            <thead><tr><th>Sicil</th><th>Ad soyad</th>{ELLE_ALANLAR.map(([k, ad, birim]) => <th key={k} className="sayi">{ad}<div style={{ fontWeight: 400 }}>{birim}</div></th>)}</tr></thead>
            <tbody>{kapsam.map(p => (
              <tr key={p.id}>
                <td className="kisa">{p.sicil_no || '—'}</td>
                <td className="kisa">{p.ad_soyad}{!(p.brut_ucret > 0) && <div className="soluk" style={{ fontSize: 11 }}>kartta ücret yok</div>}</td>
                {ELLE_ALANLAR.map(([k, ad]) => {
                  const v = deger(p, k);
                  return (
                    <td key={k} className="sayi">
                      <input key={`${k}-${v ?? ''}`} inputMode="decimal" aria-label={`${p.ad_soyad} — ${ad}`} defaultValue={v === undefined ? '' : String(v).replace('.', ',')}
                        onBlur={(e) => kaydet(p, k, e.target.value)} onKeyDown={(e) => { if (e.key === 'Enter') e.currentTarget.blur(); }} />
                    </td>
                  );
                })}
              </tr>
            ))}</tbody>
          </table></div>
        </>
      ))}
    </div></div>
  );
}

/* ═══════════════════════ MALİYET ÖZETİ ═══════════════════════ */
const KAYNAK_SATIRLARI = [
  ['ucret', 'Brüt ücret'], ['fazla_mesai', 'Fazla mesai'], ['ikramiye', 'İkramiye'], ['prim', 'Prim'],
  ['yan_hak', 'Yan haklar ve zimmet amortismanı'], ['sgk', 'SGK ve işsizlik işveren payı'], ['karsilik', 'Kıdem ve ihbar karşılığı (dönemde biriken)'],
  ['sgk_disi', 'Masraf / SGK dışı ödemeler'],
];
function kaynakMetni(k, b) {
  const x = k?.[b];
  if (b === 'karsilik') return 'yasal hesap';
  if (!x) return '—';
  const p = [];
  if (x.bordro) p.push(`${x.bordro} kişi bordrodan`);
  if (x.kart) p.push(`${x.kart} kişi kart bilgisiyle`);
  if (x.veri) p.push(`${x.veri} kişi dökümden`);
  if (x.yok) p.push(`${x.yok} kişide ${BB}`);
  return p.join(', ');
}

function MaliyetOzeti({ analizId }) {
  const analiz = useQuery({ queryKey: ['pm', 'katki', analizId], queryFn: () => pm.katkiGetir(analizId) });
  const sonuc = useQuery({ queryKey: ['pm', 'katki-sonuc', analizId], queryFn: () => pm.katkiHesapla(analizId), enabled: false, retry: 0 });
  const [hazirlayan, setHazirlayan] = useState('');
  const rapor = useMutation({ mutationFn: (tur) => pm.humaniusRaporIndir(analiz.data.analiz, tur, hazirlayan) });
  const S = sonuc.data, T = S?.toplam;

  return (
    <div className="muh-kart"><div className="muh-kart-ic">
      <div className="muh-arac">
        <h2 style={{ margin: 0 }}>Maliyet</h2>
        <span className="bosluk" />
        <button className="muh-btn birincil" disabled={sonuc.isFetching} onClick={() => sonuc.refetch()}>{sonuc.isFetching ? 'Hesaplanıyor…' : 'Maliyeti hesapla'}</button>
      </div>
      <HataKutusu hata={sonuc.error} />
      {!S && !sonuc.error && <p className="muh-not">Aktarımdan ya da elle girişten sonra hesaplayın. Sonuçta her kalemin bordrodan mı kart bilgisinden mi geldiği gösterilir.</p>}
      {T && (
        <>
          <div className="pm-ozet-serit">
            <div><span className="etiket">Personel maliyeti</span><span className="deger">{tlB(T.personel_maliyeti)}</span></div>
            <div><span className="etiket">Kişi</span><span className="deger">{T.kisi}</span></div>
            <div><span className="etiket">Kişi başı aylık</span><span className="deger">{T.kisi ? tl(T.personel_maliyeti / T.kisi / donemAy(S.donem)) : '—'}</span></div>
            <div><span className="etiket">Kullanılan izin</span><span className="deger">{sayiB(T.izin_gun)} gün</span></div>
            <div><span className="etiket">Fiili çalışma</span><span className="deger">{T.fiili_saat === null ? BB : `${sayi(T.fiili_saat)} saat`}</span></div>
          </div>
          <div className="muh-tablo-kap" style={{ marginTop: '.75rem' }}><table>
            <thead><tr><th>Maliyet kalemi</th><th className="sayi">Tutar</th><th className="sayi">Pay</th><th>Kaynak</th></tr></thead>
            <tbody>{KAYNAK_SATIRLARI.map(([b, ad]) => (
              <tr key={b}><td>{ad}</td><td className="sayi">{tl(T.bilesen[b])}</td>
                <td className="sayi">{T.personel_maliyeti ? `%${sayi(T.bilesen[b] / T.personel_maliyeti * 100)}` : '—'}</td>
                <td className="soluk" style={{ fontSize: 12 }}>{kaynakMetni(T.kaynak, b)}</td></tr>
            ))}</tbody>
            <tfoot><tr><td>Toplam</td><td className="sayi">{tl(T.personel_maliyeti)}</td><td /><td /></tr></tfoot>
          </table></div>
          <div className="pm-uc" style={{ marginTop: '.75rem' }}>
            <div><div className="pm-etiket">Yükümlülükler (dönem sonu)</div>
              <div style={{ fontSize: 13 }}>Kullanılmamış izin: {tl(T.izin_yukumlulugu)}<br />Biriken kıdem: {tl(T.kidem_karsiligi)}<br />Biriken ihbar: {tl(T.ihbar_karsiligi)}</div></div>
            <div><div className="pm-etiket">Çalışma saati kaynağı</div>
              <div style={{ fontSize: 13 }}>{T.kaynak?.saat?.puantaj ? `${T.kaynak.saat.puantaj} kişi puantajdan` : 'Puantaj aktarılmadı'}{T.kaynak?.saat?.takvim ? `, ${T.kaynak.saat.takvim} kişi iş takviminden` : ''}{T.kaynak?.saat?.yok ? `, ${T.kaynak.saat.yok} kişide ${BB}` : ''}</div></div>
            {T.ucretsiz > 0 && <div><div className="pm-etiket">Hesaba katılmayan</div><div style={{ fontSize: 13 }} className="eksi">{T.ucretsiz} kişinin ücreti bilinmiyor (kart ve bordro yok)</div></div>}
          </div>
          {(S.eksikler?.length > 0 || S.uyarilar?.length > 0) && (
            <details style={{ marginTop: '.75rem' }}>
              <summary style={{ cursor: 'pointer', fontSize: 13 }}>Bulunamayan bilgiler ve uyarılar ({(S.eksikler?.length || 0) + (S.uyarilar?.length || 0)})</summary>
              <ul className="pm-uyarilar" style={{ marginTop: '.5rem' }}>
                {S.eksikler?.map((e, i) => <li key={`e${i}`}><strong>{e.konu}:</strong> {e.sonuc}</li>)}
                {S.uyarilar?.map((u, i) => <li key={`u${i}`}>{u}</li>)}
              </ul>
            </details>
          )}
          <div className="muh-arac" style={{ marginTop: '1rem', alignItems: 'flex-end' }}>
            <Alan etiket="Hazırlayan"><input value={hazirlayan} onChange={(e) => setHazirlayan(e.target.value)} /></Alan>
            <span className="bosluk" />
            <button className="muh-btn" disabled={rapor.isPending} onClick={() => rapor.mutate('kisa')}>Kısa rapor (Word)</button>
            <button className="muh-btn birincil" disabled={rapor.isPending} onClick={() => rapor.mutate('ayrintili')}>Ayrıntılı rapor (Word)</button>
          </div>
          <HataKutusu hata={rapor.error} />
        </>
      )}
    </div></div>
  );
}
