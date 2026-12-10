/**
 * Personel maliyeti ve gelir katkısı analizi
 * Personel kartlarındaki maliyet bilgisine, kartlarda olmayan dönem bilgileri eklenir: önce Excel'den (puantaj / bordro
 * dökümü) aktarılır, eksik kalanlar soru-cevap formuyla tek tek sorulur. "Bilmiyorum" denen ya da boş kalan bilgi
 * tahminle doldurulmaz; Word raporunda "bilgi bulunamadı" yazılır.
 */
import { useState, useMemo } from 'react';
import { useQuery, useMutation, useQueryClient } from '@tanstack/react-query';
import { pm } from '../../api/personelMaliyet.js';
import { hataMesaji } from '../../api/muhasebe.js';
import { tl, sayi, tarihTR, bugun } from './bicim.js';
import { Yukleniyor, HataKutusu, Bos, Alan } from './ortak.jsx';

const BILINMIYOR = 'bilinmiyor';
const BB = 'bilgi bulunamadı';
const DAGITIM = [['kisi', 'Kişi sayısına göre'], ['saat', 'Çalışma saatine göre'], ['maliyet', 'Personel maliyetine göre'], ['departman', 'Belirli departmana']];
const tlB = (v) => (v === null || v === undefined ? BB : tl(v));
const sayiB = (v) => (v === null || v === undefined ? BB : sayi(v));

export default function KatkiAnalizi() {
  const [seciliId, setSeciliId] = useState(null);
  return seciliId ? <AnalizEkrani id={seciliId} onGeri={() => setSeciliId(null)} /> : <AnalizListesi onSec={setSeciliId} />;
}

/* ═══════════════════════ LİSTE ═══════════════════════ */
function AnalizListesi({ onSec }) {
  const qc = useQueryClient();
  const q = useQuery({ queryKey: ['pm', 'katki'], queryFn: pm.katkiListe });
  const [form, setForm] = useState({ ad: '', sirket: '', baslangic: `${bugun().slice(0, 4)}-01-01`, bitis: bugun() });
  const olustur = useMutation({
    mutationFn: pm.katkiOlustur,
    onSuccess: (d) => { qc.invalidateQueries({ queryKey: ['pm', 'katki'] }); qc.setQueryData(['pm', 'katki', d.analiz.id], d); onSec(d.analiz.id); },
  });
  const set = (a) => (e) => setForm({ ...form, [a]: e.target.value });
  const eksik = !form.ad.trim() || !form.baslangic || !form.bitis || form.bitis < form.baslangic;

  return (
    <>
      <p className="muh-not" style={{ marginTop: 0 }}>
        Personelin dönem maliyetini (ücret, ikramiye, prim, fazla mesai, SGK, yan haklar, karşılıklar), çalıştığı saati ve izinlerini,
        genel giderlerden payını ve departman ile kişi bazında şirkete kazandırdığı geliri hesaplar; sonucu Word raporu olarak verir.
        Personel kartlarında olmayan bilgiler Excel'den aktarılır, eksik kalanlar soru-cevapla sorulur. <strong>Bilinmeyen bilgi tahminle doldurulmaz</strong>; raporda "bilgi bulunamadı" yazılır.
      </p>
      <div className="muh-kart"><div className="muh-kart-ic pm-form">
        <h2>Yeni analiz</h2>
        <div className="pm-uc">
          <Alan etiket="Analiz adı *"><input value={form.ad} onChange={set('ad')} placeholder="ör. 2026 Ocak–Kasım katkı analizi" /></Alan>
          <Alan etiket="Şirket adı"><input value={form.sirket} onChange={set('sirket')} /></Alan>
          <Alan etiket="Dönem başlangıcı *"><input type="date" value={form.baslangic} onChange={set('baslangic')} /></Alan>
          <Alan etiket="Dönem bitişi *"><input type="date" value={form.bitis} onChange={set('bitis')} /></Alan>
        </div>
        <div className="muh-arac" style={{ marginTop: '.75rem' }}>
          <span className="muh-not" style={{ margin: 0 }}>Geçmiş bir dönem (ör. yılbaşından bugüne) fiili puantaj ve ciroyla en doğru sonucu verir.</span>
          <span className="bosluk" />
          <button className="muh-btn birincil" disabled={eksik || olustur.isPending} onClick={() => olustur.mutate(form)}>Analizi başlat</button>
        </div>
        {olustur.error && <div className="muh-uyari" role="alert">{hataMesaji(olustur.error)}</div>}
      </div></div>

      <div className="muh-kart" style={{ marginTop: '1rem' }}><div className="muh-kart-ic">
        <h2>Kayıtlı analizler</h2>
        {q.isLoading ? <Yukleniyor /> : q.error ? <HataKutusu hata={q.error} /> : !q.data.kayitlar.length ? <Bos>Henüz analiz yok.</Bos> : (
          <div className="muh-tablo-kap"><table>
            <thead><tr><th>Analiz</th><th>Şirket</th><th>Dönem</th><th>Son değişiklik</th><th /></tr></thead>
            <tbody>{q.data.kayitlar.map(a => (
              <tr key={a.id}>
                <td><strong>{a.ad}</strong></td><td>{a.sirket || '—'}</td>
                <td>{tarihTR(a.baslangic)} – {tarihTR(a.bitis)}</td>
                <td>{new Date(a.guncelleme).toLocaleString('tr-TR')}</td>
                <td><button className="muh-btn kucuk" onClick={() => onSec(a.id)}>Aç</button></td>
              </tr>
            ))}</tbody>
          </table></div>
        )}
      </div></div>
    </>
  );
}

/* ═══════════════════════ ANALİZ ═══════════════════════ */
function AnalizEkrani({ id, onGeri }) {
  const qc = useQueryClient();
  const q = useQuery({ queryKey: ['pm', 'katki', id], queryFn: () => pm.katkiGetir(id) });
  const [bolum, setBolum] = useState('sorular');
  const guncelle = (d) => qc.setQueryData(['pm', 'katki', id], d);
  if (q.isLoading) return <Yukleniyor />;
  if (q.error) return <HataKutusu hata={q.error} />;
  const { analiz, ozet } = q.data;

  return (
    <div className="pm-katki">
      <div className="muh-arac" style={{ marginBottom: '.75rem' }}>
        <button className="muh-btn kucuk" onClick={onGeri}>← Analizler</button>
        <strong>{analiz.ad}</strong>
        <span className="muh-not" style={{ margin: 0 }}>{analiz.sirket || 'şirket adı girilmedi'} · {tarihTR(analiz.baslangic)} – {tarihTR(analiz.bitis)}</span>
        <span className="bosluk" />
        <div className="muh-lejant" role="tablist" aria-label="Analiz bölümü">
          <button role="tab" aria-pressed={bolum === 'bilgi'} onClick={() => setBolum('bilgi')}>1. Analiz bilgileri</button>
          <button role="tab" aria-pressed={bolum === 'excel'} onClick={() => setBolum('excel')}>2. Excel'den aktar</button>
          <button role="tab" aria-pressed={bolum === 'sorular'} onClick={() => setBolum('sorular')}>3. Soru-cevap ({ozet.bos} boş)</button>
          <button role="tab" aria-pressed={bolum === 'sonuc'} onClick={() => setBolum('sonuc')}>4. Sonuç ve rapor</button>
        </div>
      </div>
      {bolum === 'bilgi' && <AnalizBilgileri analiz={analiz} onKaydet={guncelle} onSil={() => { qc.invalidateQueries({ queryKey: ['pm', 'katki'] }); onGeri(); }} />}
      {bolum === 'excel' && <ExcelAktar analiz={analiz} onAktarildi={(d) => { guncelle(d); }} onSorular={() => setBolum('sorular')} />}
      {bolum === 'sorular' && <SoruCevap veri={q.data} onGuncelle={guncelle} onBitti={() => setBolum('sonuc')} onExcel={() => setBolum('excel')} />}
      {bolum === 'sonuc' && <Sonuc analiz={analiz} ozet={ozet} onSorular={() => setBolum('sorular')} />}
    </div>
  );
}

function AnalizBilgileri({ analiz, onKaydet, onSil }) {
  const [form, setForm] = useState({ ad: analiz.ad, sirket: analiz.sirket || '', baslangic: analiz.baslangic, bitis: analiz.bitis });
  const [silOnay, setSilOnay] = useState(false);
  const kaydet = useMutation({ mutationFn: (d) => pm.katkiKaydet(analiz.id, d), onSuccess: onKaydet });
  const sil = useMutation({ mutationFn: () => pm.katkiSil(analiz.id), onSuccess: onSil });
  const set = (a) => (e) => setForm({ ...form, [a]: e.target.value });
  return (
    <div className="muh-kart"><div className="muh-kart-ic pm-form">
      <h2>Analiz bilgileri</h2>
      <div className="pm-uc">
        <Alan etiket="Analiz adı *"><input value={form.ad} onChange={set('ad')} /></Alan>
        <Alan etiket="Şirket adı (raporun başlığında)"><input value={form.sirket} onChange={set('sirket')} /></Alan>
        <Alan etiket="Dönem başlangıcı *"><input type="date" value={form.baslangic} onChange={set('baslangic')} /></Alan>
        <Alan etiket="Dönem bitişi *"><input type="date" value={form.bitis} onChange={set('bitis')} /></Alan>
      </div>
      <p className="muh-not">Dönem değişirse ciro, gider ve puantaj yanıtlarının yeni döneme ait olduğundan emin olun; yanıtlar silinmez.</p>
      <div className="muh-arac">
        {!silOnay
          ? <button className="muh-btn kucuk tehlike" onClick={() => setSilOnay(true)}>Analizi sil</button>
          : <><span className="muh-not" style={{ margin: 0 }}>"{analiz.ad}" ve bütün yanıtları silinsin mi?</span>
            <button className="muh-btn kucuk tehlike" onClick={() => sil.mutate()} disabled={sil.isPending}>"{analiz.ad}" analizini sil</button>
            <button className="muh-btn kucuk" onClick={() => setSilOnay(false)}>Vazgeç</button></>}
        <span className="bosluk" />
        <button className="muh-btn birincil" onClick={() => kaydet.mutate(form)} disabled={kaydet.isPending}>Bilgileri kaydet</button>
      </div>
      {(kaydet.error || sil.error) && <div className="muh-uyari" role="alert">{hataMesaji(kaydet.error || sil.error)}</div>}
      {kaydet.isSuccess && <div className="pm-basari" role="status">Kaydedildi.</div>}
    </div></div>
  );
}

/* ── Excel'den aktarım ── */
function ExcelAktar({ analiz, onAktarildi, onSorular }) {
  const [dosya, setDosya] = useState(null);
  const sablon = useMutation({ mutationFn: () => pm.katkiSablonIndir(analiz) });
  const onizle = useMutation({ mutationFn: (f) => pm.katkiPuantaj(analiz.id, f, false) });
  const aktar = useMutation({ mutationFn: () => pm.katkiPuantaj(analiz.id, dosya, true), onSuccess: onAktarildi });
  const sec = (f) => { setDosya(f); aktar.reset(); onizle.reset(); if (f) onizle.mutate(f); };
  const o = aktar.data || onizle.data;
  const gecmis = analiz.girdiler?._aktarimlar || [];
  return (
    <div className="muh-kart"><div className="muh-kart-ic pm-form">
      <h2>Kişi bazında dönem bilgilerini Excel'den aktar</h2>
      <p className="muh-not" style={{ marginTop: 0 }}>
        Puantaj ya da bordro programından alınan döküm yüklenebilir. Sicil No sütunu zorunludur; tanınan sütunlar: kullanılan yıllık izin (gün),
        rapor / mazeret / ücretsiz izin (gün), fiili fazla mesai (saat), ödenen prim (TL), SGK dışı diğer ödeme (TL), kişisel ciro (TL).
        Boş bırakılan hücreler soru-cevap bölümünde kişi kişi sorulur. Şablon, dönemde çalışan personelin listesiyle hazır gelir.
      </p>
      <div className="muh-arac">
        <Alan etiket="Puantaj / bordro dosyası (.xlsx, .xls, .csv)"><input type="file" accept=".xlsx,.xls,.csv" onChange={e => sec(e.target.files[0] || null)} /></Alan>
        <span className="bosluk" />
        <button className="muh-btn" onClick={() => sablon.mutate()} disabled={sablon.isPending}>Personel listeli şablonu indir</button>
      </div>
      {onizle.isPending && <p className="muh-not">Dosya okunuyor…</p>}
      {(onizle.error || aktar.error || sablon.error) && <div className="muh-uyari" role="alert">{hataMesaji(onizle.error || aktar.error || sablon.error)}</div>}
      {o && <>
        <p style={{ fontSize: 13 }}>
          <strong>{o.eslesen}</strong> / {o.kapsam} kişi eşleşti · okunan sütunlar: {o.alanlar.join(', ')}
          {o.eksik_hucre > 0 && <> · {o.eksik_hucre} boş hücre (soru olarak sorulacak)</>}
          {o.eslesmeyen.length > 0 && <> · <span className="eksi">{o.eslesmeyen.length} satır eşleşmedi</span> (sicil dönemde çalışan personelde yok)</>}
          {o.hatali.length > 0 && <> · <strong className="eksi">{o.hatali.length} satır hatalı</strong></>}
        </p>
        {o.hatali.length > 0 && (
          <div className="muh-tablo-kap"><table>
            <thead><tr><th>Satır</th><th>Sicil</th><th>Ad Soyad</th><th>Sorun</th></tr></thead>
            <tbody>{o.hatali.map(h => <tr key={h.satir}><td>{h.satir}</td><td>{h.sicil_no}</td><td>{h.ad_soyad}</td><td>{h.hatalar.join(' · ')}</td></tr>)}</tbody>
          </table></div>
        )}
        {o.eslesmeyen.length > 0 && <p className="muh-not">Eşleşmeyen siciller: {o.eslesmeyen.slice(0, 30).map(e => e.sicil_no || `satır ${e.satir}`).join(', ')}{o.eslesmeyen.length > 30 ? '…' : ''}</p>}
        {o.kaydedildi
          ? <div className="pm-basari" role="status">{o.eslesen} kişinin bilgisi analize yazıldı. <button className="pm-bag" onClick={onSorular}>Eksik kalanları soru-cevapla tamamla →</button></div>
          : <div className="muh-arac"><span className="bosluk" /><button className="muh-btn birincil" disabled={!o.eslesen || o.hatali.length > 0 || aktar.isPending} onClick={() => aktar.mutate()}>{o.eslesen} kişinin bilgisini analize aktar</button></div>}
      </>}
      {gecmis.length > 0 && <p className="muh-not">Önceki aktarımlar: {gecmis.map(a => `${a.dosya_adi} (${tarihTR(a.tarih)}, ${a.eslesen} kişi)`).join(' · ')}</p>}
    </div></div>
  );
}

/* ── Soru-cevap ── */
function SoruCevap({ veri, onGuncelle, onBitti, onExcel }) {
  const { analiz, sorular, ozet } = veri;
  const [mod, setMod] = useState('bos');
  const [aktifKod, setAktifKod] = useState(null);
  const [tumunuGoster, setTumunuGoster] = useState(false);
  const yanitla = useMutation({ mutationFn: (y) => pm.katkiYanitla(analiz.id, y) });

  const liste = mod === 'bos' ? sorular.filter(s => s.durum === 'bos') : sorular;
  const aktif = sorular.find(s => s.kod === aktifKod && (mod === 'tum' || s.durum === 'bos')) || liste[0] || null;
  const departmanlar = useMemo(() => [...new Set(sorular.filter(s => s.yol[0] === 'departmanlar').map(s => s.yol[1]))], [sorular]);
  const grupKalan = aktif ? sorular.filter(s => s.grup === aktif.grup && s.kisi && s.durum === 'bos') : [];

  const gonder = (yanitlar, ilerle = true) => yanitla.mutate(yanitlar, {
    onSuccess: (d) => {
      onGuncelle(d);
      if (!ilerle) return;
      const i = d.sorular.findIndex(s => s.kod === aktif.kod);
      const sonra = d.sorular.slice(i + 1).find(s => mod === 'tum' || s.durum === 'bos') || d.sorular.find(s => s.durum === 'bos');
      setAktifKod(sonra?.kod || null);
    },
  });
  const sira = aktif ? liste.findIndex(s => s.kod === aktif.kod) : -1;
  const git = (n) => { const s = liste[sira + n]; if (s) { yanitla.reset(); setAktifKod(s.kod); } };
  const yuzde = ozet.toplam ? Math.round((ozet.toplam - ozet.bos) / ozet.toplam * 100) : 100;

  return (
    <>
      <div className="muh-kart"><div className="muh-kart-ic">
        <div className="muh-arac">
          <div style={{ flex: 1 }}>
            <div className="pm-ilerleme" role="progressbar" aria-valuenow={yuzde} aria-valuemin={0} aria-valuemax={100} aria-label="Yanıtlanan sorular"><div style={{ width: `${yuzde}%` }} /></div>
            <span className="muh-not" style={{ margin: 0 }}>{ozet.toplam} sorudan {ozet.yanitli} yanıtlandı, {ozet.bilinmiyor} "bilinmiyor", {ozet.bos} boş. Soru sayısı yanıtlara göre değişir (ör. kâr merkezi seçilince ciro sorulur).</span>
          </div>
          <div className="muh-lejant" role="group" aria-label="Gösterilen sorular">
            <button aria-pressed={mod === 'bos'} onClick={() => setMod('bos')}>Boş olanlar</button>
            <button aria-pressed={mod === 'tum'} onClick={() => setMod('tum')}>Tümü (yanıtları değiştir)</button>
          </div>
        </div>
      </div></div>

      {!aktif ? (
        <div className="muh-kart" style={{ marginTop: '1rem' }}><div className="muh-kart-ic">
          <div className="pm-basari" role="status">Boş soru kalmadı. {ozet.bilinmiyor > 0 && `${ozet.bilinmiyor} bilgi "bilinmiyor" olarak yanıtlandı; raporda "bilgi bulunamadı" yazılacak.`}</div>
          <div className="muh-arac" style={{ marginTop: '.75rem' }}><span className="bosluk" /><button className="muh-btn birincil" onClick={onBitti}>Sonucu hesapla →</button></div>
        </div></div>
      ) : (
        <SoruKarti key={aktif.kod} soru={aktif} sira={sira} toplam={liste.length} departmanlar={departmanlar}
          bekliyor={yanitla.isPending} hata={yanitla.error}
          onKaydet={(deger) => gonder([{ yol: aktif.yol, deger }])}
          onBilinmiyor={() => gonder([{ yol: aktif.yol, deger: BILINMIYOR }])}
          onTemizle={aktif.durum !== 'bos' ? () => gonder([{ yol: aktif.yol, deger: null }], false) : null}
          onGeri={sira > 0 ? () => git(-1) : null}
          onAtla={sira < liste.length - 1 ? () => git(1) : null}
          grupKalan={grupKalan.length > 1 ? grupKalan : null}
          onGrupBilinmiyor={() => gonder(grupKalan.map(s => ({ yol: s.yol, deger: BILINMIYOR })))}
          onExcel={aktif.kisi || aktif.tur === 'kaynak' ? onExcel : null} />
      )}

      <div className="muh-kart" style={{ marginTop: '1rem' }}><div className="muh-kart-ic">
        <button className="pm-bag" onClick={() => setTumunuGoster(!tumunuGoster)}>{tumunuGoster ? 'Soru listesini gizle' : `Bütün soruları listele (${sorular.length})`}</button>
        {tumunuGoster && (
          <div className="muh-tablo-kap yuksek" style={{ marginTop: '.5rem' }}><table>
            <thead><tr><th>Grup</th><th>Soru</th><th>Yanıt</th><th /></tr></thead>
            <tbody>{sorular.map(s => (
              <tr key={s.kod}>
                <td className="soluk">{s.grup}</td><td>{s.metin}</td>
                <td>{s.durum === 'bos' ? <span className="eksi">boş</span> : s.durum === 'bilinmiyor' ? 'bilinmiyor' : yanitMetni(s)}</td>
                <td><button className="muh-btn kucuk" onClick={() => { setMod('tum'); setAktifKod(s.kod); window.scrollTo({ top: 0 }); }}>{s.durum === 'bos' ? 'Yanıtla' : 'Değiştir'}</button></td>
              </tr>
            ))}</tbody>
          </table></div>
        )}
      </div></div>
    </>
  );
}

function yanitMetni(s) {
  if (s.tur === 'liste') return Array.isArray(s.deger) ? (s.deger.length ? `${s.deger.length} kalem, ${tl(s.deger.reduce((a, x) => a + x.tutar, 0))}` : 'genel gider yok') : '';
  if (s.secenekler) return s.secenekler.find(([v]) => v === s.deger)?.[1] ?? String(s.deger);
  return s.birim === 'TL' ? tl(s.deger) : `${sayi(s.deger)} ${s.birim || ''}`;
}

function SoruKarti({ soru, sira, toplam, departmanlar, bekliyor, hata, onKaydet, onBilinmiyor, onTemizle, onGeri, onAtla, grupKalan, onGrupBilinmiyor, onExcel }) {
  const [deger, setDeger] = useState(() => (soru.durum === 'var' ? soru.deger : soru.tur === 'liste' ? [] : ''));
  const sayiDeger = typeof deger === 'number' ? deger : Number(String(deger).replace(',', '.'));
  const gecerli = soru.tur === 'liste'
    ? deger.every(x => x.ad.trim() && Number(String(x.tutar).replace(',', '.')) >= 0 && String(x.tutar).trim() !== '' && (x.dagitim !== 'departman' || x.departman))
    : soru.secenekler ? soru.secenekler.some(([v]) => v === deger)
      : String(deger).trim() !== '' && Number.isFinite(sayiDeger) && (soru.min === undefined || sayiDeger >= soru.min) && (soru.max === undefined || sayiDeger <= soru.max);
  const kaydet = () => onKaydet(soru.tur === 'liste' ? deger.map(x => ({ ...x, tutar: Number(String(x.tutar).replace(',', '.')) })) : soru.secenekler ? deger : sayiDeger);

  return (
    <div className="muh-kart pm-soru" style={{ marginTop: '1rem' }}><div className="muh-kart-ic">
      <div className="pm-soru-ust"><span className="pm-rozet">{soru.grup}</span><span className="muh-not" style={{ margin: 0 }}>{sira + 1} / {toplam}</span>
        {soru.durum !== 'bos' && <span className="muh-not" style={{ margin: 0 }}>· şu anki yanıt: <strong>{soru.durum === 'bilinmiyor' ? 'bilinmiyor' : yanitMetni(soru)}</strong></span>}</div>
      <h2 className="pm-soru-metin">{soru.metin}</h2>
      {soru.aciklama && <p className="muh-not">{soru.aciklama}</p>}

      <form onSubmit={(e) => { e.preventDefault(); if (gecerli && !bekliyor) kaydet(); }}>
        {soru.secenekler ? (
          <div className="pm-secenekler" role="radiogroup" aria-label={soru.metin}>
            {soru.secenekler.map(([v, ad]) => (
              <label key={String(v)} className={deger === v ? 'secili' : undefined}>
                <input type="radio" name={soru.kod} checked={deger === v} onChange={() => setDeger(v)} /> {ad}
              </label>
            ))}
          </div>
        ) : soru.tur === 'liste' ? (
          <GiderListesi liste={deger} onChange={setDeger} departmanlar={departmanlar} />
        ) : (
          <div className="muh-arac">
            <Alan etiket={`Yanıt${soru.birim ? ` (${soru.birim})` : ''}`}>
              <input type="number" step="any" min={soru.min} max={soru.max} value={deger} onChange={e => setDeger(e.target.value)} autoFocus style={{ width: 200 }} />
            </Alan>
            {soru.oneri !== undefined && String(deger) === '' && <button type="button" className="muh-btn kucuk" onClick={() => setDeger(soru.oneri)}>{soru.oneri} {soru.birim} yaz</button>}
          </div>
        )}
        {hata && <div className="muh-uyari" role="alert" style={{ marginTop: '.5rem' }}>{hataMesaji(hata)}</div>}
        <div className="muh-arac" style={{ marginTop: '.9rem' }}>
          <button type="button" className="muh-btn kucuk" onClick={onGeri} disabled={!onGeri || bekliyor}>← Önceki</button>
          <button type="button" className="muh-btn kucuk" onClick={onAtla} disabled={!onAtla || bekliyor}>Atla</button>
          {onTemizle && <button type="button" className="muh-btn kucuk" onClick={onTemizle} disabled={bekliyor}>Yanıtı sil</button>}
          <span className="bosluk" />
          {onExcel && <button type="button" className="pm-bag" onClick={onExcel}>Excel'den yükle</button>}
          {grupKalan && <button type="button" className="muh-btn" onClick={onGrupBilinmiyor} disabled={bekliyor} title="Bu gruptaki boş kişi sorularının hepsini 'bilinmiyor' yapar">Kalan {grupKalan.length} kişi için bilinmiyor</button>}
          <button type="button" className="muh-btn" onClick={onBilinmiyor} disabled={bekliyor}>Bilmiyorum</button>
          <button type="submit" className="muh-btn birincil" disabled={!gecerli || bekliyor}>{bekliyor ? 'Kaydediliyor…' : 'Kaydet ve devam'}</button>
        </div>
        <p className="muh-not">"Bilmiyorum" denen bilgi tahminle doldurulmaz; raporda "bilgi bulunamadı" yazılır ve hesapta hangi kuralın uygulandığı belirtilir.</p>
      </form>
    </div></div>
  );
}

function GiderListesi({ liste, onChange, departmanlar }) {
  const set = (i, a) => (e) => onChange(liste.map((x, j) => (j === i ? { ...x, [a]: e.target.value, ...(a === 'dagitim' && e.target.value !== 'departman' ? { departman: undefined } : {}) } : x)));
  const toplam = liste.reduce((a, x) => a + (Number(String(x.tutar).replace(',', '.')) || 0), 0);
  return (
    <div>
      {liste.map((x, i) => (
        <div className="pm-gider" key={i}>
          <Alan etiket="Gider kalemi *"><input value={x.ad} onChange={set(i, 'ad')} placeholder="ör. Kira" /></Alan>
          <Alan etiket="Dönem tutarı (TL) *"><input type="number" min="0" step="0.01" value={x.tutar} onChange={set(i, 'tutar')} /></Alan>
          <Alan etiket="Dağıtım ölçüsü"><select value={x.dagitim} onChange={set(i, 'dagitim')}>{DAGITIM.map(([v, a]) => <option key={v} value={v}>{a}</option>)}</select></Alan>
          {x.dagitim === 'departman'
            ? <Alan etiket="Departman *"><select value={x.departman || ''} onChange={set(i, 'departman')}><option value="">Seçin</option>{departmanlar.map(d => <option key={d} value={d}>{d}</option>)}</select></Alan>
            : <span />}
          <button type="button" className="muh-btn kucuk tehlike" onClick={() => onChange(liste.filter((_, j) => j !== i))} aria-label={`${x.ad || `Gider ${i + 1}`} satırını kaldır`}>✕</button>
        </div>
      ))}
      <div className="muh-arac">
        <button type="button" className="muh-btn kucuk" onClick={() => onChange([...liste, { ad: '', tutar: '', dagitim: 'kisi' }])}>Gider kalemi ekle</button>
        <span className="bosluk" />
        <span className="muh-not" style={{ margin: 0 }}>{liste.length ? `${liste.length} kalem · toplam ${tl(toplam)}` : 'Liste boş kaydedilirse "genel gider yok" kabul edilir.'}</span>
      </div>
    </div>
  );
}

/* ── Sonuç ── */
function Sonuc({ analiz, ozet, onSorular }) {
  const h = useQuery({ queryKey: ['pm', 'katki', analiz.id, 'sonuc', analiz.girdiler, analiz.baslangic, analiz.bitis], queryFn: () => pm.katkiHesapla(analiz.id) });
  const [hazirlayan, setHazirlayan] = useState('');
  const [ara, setAra] = useState('');
  const rapor = useMutation({ mutationFn: () => pm.katkiRaporIndir(analiz, hazirlayan) });
  if (h.isLoading) return <Yukleniyor />;
  if (h.error) return <HataKutusu hata={h.error} />;
  const S = h.data, T = S.toplam;
  const saatlik = T.fiili_saat ? T.tam_maliyet / T.fiili_saat : null;
  const s = ara.trim().toLocaleLowerCase('tr');
  const kisiler = S.kisiler.filter(k => !s || `${k.ad_soyad} ${k.sicil_no || ''} ${k.departman}`.toLocaleLowerCase('tr').includes(s));

  return (
    <>
      {ozet.bos > 0 && <div className="muh-uyari" role="status">{ozet.bos} soru boş; bu bilgiler raporda "bilgi bulunamadı" olarak yazılacak. <button className="pm-bag" onClick={onSorular}>Soruları yanıtla</button></div>}
      <div className="muh-kpi" style={{ marginTop: '.75rem' }}>
        <div><div className="etiket">Personel maliyeti</div><div className="deger">{tl(T.personel_maliyeti)}</div><div className="alt">{T.kisi} kişi · karşılıklar dahil</div></div>
        <div><div className="etiket">Tam maliyet</div><div className="deger">{tl(T.tam_maliyet)}</div><div className="alt">Genel gider payı {Array.isArray(S.giderler) ? tl(T.genel_gider_dagitilan) : BB}</div></div>
        <div><div className="etiket">Fiili çalışma</div><div className="deger">{T.fiili_saat === null ? BB : `${sayi(Math.round(T.fiili_saat))} saat`}</div><div className="alt">Saatlik tam maliyet {saatlik === null ? BB : tl(saatlik)}</div></div>
        <div><div className="etiket">Ciro / brüt kâr</div><div className="deger">{tlB(T.ciro)}</div><div className="alt">Brüt kâr {tlB(T.brut_kar)}</div></div>
        <div><div className="etiket">Net katkı</div><div className={`deger ${T.net_katki < 0 ? 'eksi' : ''}`}>{tlB(T.net_katki)}</div><div className="alt">Brüt kâr − tam maliyet</div></div>
      </div>

      <div className="muh-kart"><div className="muh-kart-ic">
        <h2>Word raporu</h2>
        <div className="muh-arac">
          <Alan etiket="Hazırlayan (isteğe bağlı)"><input value={hazirlayan} onChange={e => setHazirlayan(e.target.value)} /></Alan>
          <span className="bosluk" />
          <button className="muh-btn birincil" onClick={() => rapor.mutate()} disabled={rapor.isPending}>{rapor.isPending ? 'Hazırlanıyor…' : 'Word raporunu indir'}</button>
        </div>
        <p className="muh-not">Rapor; sonuç, veri kaynakları ve bulunamayan bilgiler, yöntem, personel giderleri, çalışma saatleri ve izinler, genel giderler, departman ve kişi bazında gelir ile katkı, uyarılar ve sınırlamalar bölümlerinden oluşur.</p>
        {rapor.error && <div className="muh-uyari" role="alert">Rapor hazırlanamadı: {hataMesaji(rapor.error)}</div>}
        {rapor.isSuccess && <div className="pm-basari" role="status">Rapor indirildi.</div>}
      </div></div>

      {S.eksikler.length > 0 && (
        <div className="muh-kart" style={{ marginTop: '1rem' }}><div className="muh-kart-ic">
          <h2>Bilgi bulunamayan konular ({S.eksikler.length})</h2>
          <ul className="pm-uyarilar">{S.eksikler.map((e, i) => <li key={i}><strong>{e.konu}</strong> — {e.sonuc}</li>)}</ul>
        </div></div>
      )}

      <div className="muh-kart" style={{ marginTop: '1rem' }}><div className="muh-kart-ic">
        <h2>Departmanlar</h2>
        <div className="muh-tablo-kap"><table>
          <thead><tr><th>Departman</th><th>Tür</th><th className="sayi">Kişi</th><th className="sayi">Personel maliyeti</th><th className="sayi">Genel gider</th><th className="sayi">Tam maliyet</th>
            <th className="sayi">Fiili saat</th><th className="sayi">Destek payı</th><th className="sayi">Ciro</th><th className="sayi">Brüt kâr</th><th className="sayi">Net katkı</th></tr></thead>
          <tbody>{S.departmanlar.map(d => (
            <tr key={d.ad}>
              <td>{d.ad}</td><td>{d.tur === 'kar' ? 'Kâr merkezi' : d.tur === 'destek' ? 'Destek' : <span className="eksi">{BB}</span>}</td>
              <td className="sayi">{d.kisi}</td><td className="sayi">{tl(d.personel_maliyeti)}</td><td className="sayi">{tl(d.genel_gider_payi)}</td><td className="sayi">{tl(d.tam_maliyet)}</td>
              <td className="sayi">{sayiB(d.fiili_saat === null ? null : Math.round(d.fiili_saat))}</td><td className="sayi">{d.tur === 'kar' ? tl(d.destek_payi) : '—'}</td>
              <td className="sayi">{d.tur === 'kar' ? tlB(d.ciro) : '—'}</td><td className="sayi">{d.tur === 'kar' ? tlB(d.brut_kar) : '—'}</td>
              <td className={`sayi ${d.net_katki < 0 ? 'eksi' : ''}`}>{d.tur === 'kar' ? tlB(d.net_katki) : '—'}</td>
            </tr>
          ))}</tbody>
        </table></div>
      </div></div>

      <div className="muh-kart" style={{ marginTop: '1rem' }}><div className="muh-kart-ic">
        <div className="muh-arac"><h2 style={{ margin: 0 }}>Kişiler</h2><span className="bosluk" />
          <Alan etiket="Ara"><input type="search" value={ara} onChange={e => setAra(e.target.value)} placeholder="Ad, sicil, departman" /></Alan></div>
        <div className="muh-tablo-kap yuksek"><table>
          <thead><tr><th>Kişi</th><th className="sayi">Fiili saat</th><th className="sayi">FM saat</th><th className="sayi">İzin (gün)</th><th className="sayi">Personel maliyeti</th>
            <th className="sayi">Tam maliyet</th><th className="sayi">Saatlik</th><th className="sayi">Gelir</th><th className="sayi">Net katkı</th></tr></thead>
          <tbody>{kisiler.slice(0, 300).map(k => (
            <tr key={k.anahtar}>
              <td><strong>{k.ad_soyad}</strong><div className="soluk">{k.sicil_no || '—'} · {k.departman}</div></td>
              <td className="sayi">{sayiB(k.fiili_saat === null ? null : Math.round(k.fiili_saat))}</td><td className="sayi">{sayi(k.fm_saat)}</td>
              <td className="sayi" title={k.izin_tahmini ? 'Bilgi bulunamadı: izin hakkı çalışılan süreye oranlanarak tahmin edildi' : undefined}>{sayi(k.izin_gun)}{k.izin_tahmini ? '*' : ''}</td>
              <td className="sayi">{tl(k.personel_maliyeti)}</td><td className="sayi">{tl(k.tam_maliyet)}</td>
              <td className="sayi">{k.fiili_saat ? tl(k.tam_maliyet / k.fiili_saat) : BB}</td>
              <td className="sayi">{k.departman_turu === 'kar' ? <>{tlB(k.gelir)}{k.gelir_kaynagi === 'dagitim' && <span className="soluk"> (dağıtım)</span>}</> : '—'}</td>
              <td className={`sayi ${k.net_katki < 0 ? 'eksi' : ''}`}>{k.departman_turu === 'kar' ? tlB(k.net_katki) : '—'}</td>
            </tr>
          ))}</tbody>
        </table></div>
        {kisiler.length > 300 && <p className="muh-not">İlk 300 kişi gösteriliyor; arama kullanın. Raporda herkes yer alır.</p>}
        <p className="muh-not">* Kullanılan izin bilgisi bulunamadı; izin hakkı çalışılan süreye oranlanarak tahmin edildi.</p>
      </div></div>

      {S.uyarilar.length > 0 && (
        <div className="muh-kart" style={{ marginTop: '1rem' }}><div className="muh-kart-ic">
          <h2>Uyarılar</h2><ul className="pm-uyarilar">{S.uyarilar.map((u, i) => <li key={i}>{u}</li>)}</ul>
        </div></div>
      )}
    </>
  );
}
