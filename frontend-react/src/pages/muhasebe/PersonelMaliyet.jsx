import { useState, useMemo } from 'react';
import { useQuery, useMutation, useQueryClient } from '@tanstack/react-query';
import { pm } from '../../api/personelMaliyet.js';
import { hataMesaji } from '../../api/muhasebe.js';
import { tl, sayi, tarihTR, bugun } from './bicim.js';
import { Yukleniyor, HataKutusu, Bos, Panel, Alan, Tutar } from './ortak.jsx';
import DegerlemeRaporu from './DegerlemeRaporu.jsx';
import KatkiAnalizi from './KatkiAnalizi.jsx';
import HumaniusAktarim from './HumaniusAktarim.jsx';

const KADEME_SIRA = ['personel', 'uzman', 'yonetici', 'mudur_yardimcisi', 'mudur', 'direktor', 'genel_mudur_yardimcisi', 'genel_mudur'];
const DONEMLER = [
  ['gunluk', 'Günlük'], ['aylik', 'Aylık'], ['yillik', 'Yıllık'], ['yil5', '5 yıl'], ['yil10', '10 yıl'],
  ['yil20', '20 yıl'], ['yil25', '25 yıl'], ['tum', 'Tüm çalışma süresi'], ['ozel', 'Tarih aralığı'],
];
const GRUPLAR = [['kisi', 'Kişi bazında'], ['departman', 'Departman bazında'], ['yaka', 'Yaka bazında'], ['kademe', 'Kademe bazında']];

/** Kademe: tanınanlar kısa anahtarla, İK programının kendi kademeleri yazıldığı gibi saklanır */
const kademeAdi = (kademeler, k) => (k ? kademeler[k] || k : '—');
/** Verideki kademeler: önce tanınanlar hiyerarşi sırasıyla, sonra diğerleri alfabetik */
const verideKademeler = (kayitlar) => {
  const var_ = new Set(kayitlar.map(k => k.kademe).filter(Boolean));
  return [...KADEME_SIRA.filter(k => var_.has(k)), ...[...var_].filter(k => !KADEME_SIRA.includes(k)).sort((a, b) => a.localeCompare(b, 'tr'))];
};

export default function PersonelMaliyet() {
  const [gorunum, setGorunum] = useState('hesap');
  const q = useQuery({ queryKey: ['pm', 'personel'], queryFn: pm.personel });
  return (
    <>
      <div className="muh-lejant" role="tablist" aria-label="Personel maliyeti görünümü" style={{ marginBottom: '.75rem' }}>
        <button role="tab" aria-pressed={gorunum === 'hesap'} onClick={() => setGorunum('hesap')}>Hesaplama</button>
        <button role="tab" aria-pressed={gorunum === 'humanius'} onClick={() => setGorunum('humanius')}>Humanius aktarımı</button>
        <button role="tab" aria-pressed={gorunum === 'personel'} onClick={() => setGorunum('personel')}>Personel kartları</button>
        <button role="tab" aria-pressed={gorunum === 'degerleme'} onClick={() => setGorunum('degerleme')}>Değerleme raporu</button>
        <button role="tab" aria-pressed={gorunum === 'katki'} onClick={() => setGorunum('katki')}>Gelir katkısı analizi</button>
        <button role="tab" aria-pressed={gorunum === 'parametre'} onClick={() => setGorunum('parametre')}>Yasal parametreler</button>
      </div>
      {gorunum === 'parametre' ? <Parametreler /> : q.isLoading ? <Yukleniyor /> : q.error ? <HataKutusu hata={q.error} /> :
        gorunum === 'hesap' ? <Hesaplama veri={q.data} onPersonel={() => setGorunum('personel')} /> : gorunum === 'personel' ? <PersonelListesi veri={q.data} /> : null}
      {/* Form, sekme değişince kaybolmasın diye açık kalır */}
      {q.data && <div hidden={gorunum !== 'degerleme'}><DegerlemeRaporu veri={q.data} /></div>}
      {gorunum === 'katki' && <KatkiAnalizi />}
      {gorunum === 'humanius' && <HumaniusAktarim onPersonel={() => setGorunum('personel')} />}
    </>
  );
}

/* ═══════════════════════ HESAPLAMA ═══════════════════════ */
function Secici({ etiket, secenekler, secili, onChange }) {
  const degistir = (d) => onChange(secili.includes(d) ? secili.filter(x => x !== d) : [...secili, d]);
  return (
    <div>
      <div className="pm-etiket">{etiket}</div>
      <div className="muh-lejant" role="group" aria-label={etiket}>
        {secenekler.map(([d, ad]) => <button key={d} aria-pressed={secili.includes(d)} onClick={() => degistir(d)}>{ad}</button>)}
      </div>
    </div>
  );
}

function Hesaplama({ veri, onPersonel }) {
  const { kayitlar, kademeler, yakalar } = veri;
  const [secim, setSecim] = useState({ personel_ids: [], departmanlar: [], yakalar: [], kademeler: [] });
  const [kisiAra, setKisiAra] = useState('');
  const [donem, setDonem] = useState({ tur: 'aylik', baslangic: '', bitis: '' });
  const [hesapTarihi, setHesapTarihi] = useState(bugun());
  const [ucretArtis, setUcretArtis] = useState('');
  const [tavanArtis, setTavanArtis] = useState('');
  const [grupla, setGrupla] = useState('kisi');
  const hesap = useMutation({ mutationFn: pm.hesapla });
  const rapor = useMutation({ mutationFn: pm.raporIndir });

  const departmanlar = useMemo(() => [...new Set(kayitlar.map(k => k.departman).filter(Boolean))].sort((a, b) => a.localeCompare(b, 'tr')), [kayitlar]);
  const kapsam = kayitlar.filter(k =>
    (!secim.personel_ids.length || secim.personel_ids.includes(k.id)) &&
    (!secim.departmanlar.length || secim.departmanlar.includes(k.departman)) &&
    (!secim.yakalar.length || secim.yakalar.includes(k.yaka)) &&
    (!secim.kademeler.length || secim.kademeler.includes(k.kademe)));
  const s = kisiAra.trim().toLocaleLowerCase('tr');
  const kisiListesi = kayitlar.filter(k => !s || `${k.ad_soyad} ${k.sicil_no || ''} ${k.departman || ''}`.toLocaleLowerCase('tr').includes(s));
  const set = (k) => (v) => setSecim({ ...secim, [k]: v });
  const uzun = ['yil5', 'yil10', 'yil20', 'yil25', 'ozel', 'tum'].includes(donem.tur) || donem.tur === 'yillik';

  if (!kayitlar.length) {
    return <Bos>Henüz personel kartı yok. <button className="muh-btn kucuk" onClick={onPersonel}>Personel ekle veya İK dosyası aktar</button></Bos>;
  }

  const artislar = {
    ucret_artis_yuzde: ucretArtis === '' ? 0 : Number(ucretArtis),
    tavan_artis_yuzde: tavanArtis === '' ? 0 : Number(tavanArtis),
  };
  const calistir = () => hesap.mutate({ secim, donem, hesap_tarihi: hesapTarihi, grupla, ...artislar });
  const raporAl = () => rapor.mutate({ secim, hesap_tarihi: hesapTarihi, ...artislar });

  return (
    <>
      <div className="muh-kart"><div className="muh-kart-ic pm-form">
        <h2>Kimin için?</h2>
        <p className="muh-not" style={{ marginTop: -6 }}>Seçimler birlikte uygulanır. Hiçbir şey seçmezseniz tüm personel hesaplanır.</p>
        <div className="pm-secim">
          <div>
            <div className="pm-etiket">Kişiler {secim.personel_ids.length > 0 && <>({secim.personel_ids.length} seçili · <button className="pm-bag" onClick={() => set('personel_ids')([])}>temizle</button>)</>}</div>
            <input type="search" value={kisiAra} onChange={e => setKisiAra(e.target.value)} placeholder="Ad, sicil, departman" aria-label="Kişi ara" />
            <div className="pm-kisiler">
              {kisiListesi.map(k => (
                <label key={k.id}>
                  <input type="checkbox" checked={secim.personel_ids.includes(k.id)}
                    onChange={e => set('personel_ids')(e.target.checked ? [...secim.personel_ids, k.id] : secim.personel_ids.filter(x => x !== k.id))} />
                  <span>{k.ad_soyad}</span><span className="soluk">{k.departman || ''}</span>
                </label>
              ))}
            </div>
          </div>
          <div className="pm-filtreler">
            {departmanlar.length > 0 && <Secici etiket="Departman" secenekler={departmanlar.map(d => [d, d])} secili={secim.departmanlar} onChange={set('departmanlar')} />}
            <Secici etiket="Yaka" secenekler={Object.entries(yakalar)} secili={secim.yakalar} onChange={set('yakalar')} />
            <Secici etiket="Kademe" secenekler={verideKademeler(kayitlar).map(k => [k, kademeAdi(kademeler, k)])} secili={secim.kademeler} onChange={set('kademeler')} />
            <p className="muh-not"><strong>{kapsam.length}</strong> kişi hesaba girecek.</p>
          </div>
        </div>

        <h2 style={{ marginTop: '1rem' }}>Hangi dönem?</h2>
        <div className="muh-lejant" role="group" aria-label="Dönem">
          {DONEMLER.map(([d, ad]) => <button key={d} aria-pressed={donem.tur === d} onClick={() => setDonem({ ...donem, tur: d })}>{ad}</button>)}
        </div>
        <div className="muh-arac" style={{ marginTop: '.75rem' }}>
          {donem.tur === 'ozel' ? <>
            <Alan etiket="Başlangıç"><input type="date" value={donem.baslangic} onChange={e => setDonem({ ...donem, baslangic: e.target.value })} /></Alan>
            <Alan etiket="Bitiş"><input type="date" value={donem.bitis} onChange={e => setDonem({ ...donem, bitis: e.target.value })} /></Alan>
          </> : null}
          <Alan etiket={donem.tur === 'tum' ? 'Hesap tarihi (çıkmamışlar için bitiş)' : donem.tur === 'ozel' ? 'Hesap tarihi (artış başlangıcı)' : 'Hesap tarihi (dönem başlangıcı)'}>
            <input type="date" value={hesapTarihi} onChange={e => setHesapTarihi(e.target.value)} />
          </Alan>
          {uzun && <>
            <Alan etiket="Yıllık ücret artışı (%)"><input type="number" min="0" step="0.1" value={ucretArtis} onChange={e => setUcretArtis(e.target.value)} placeholder="0" style={{ width: 120 }} /></Alan>
            <Alan etiket="Yıllık tavan artışı (%)"><input type="number" min="0" step="0.1" value={tavanArtis} onChange={e => setTavanArtis(e.target.value)} placeholder="0" style={{ width: 120 }} /></Alan>
          </>}
          <Alan etiket="Gösterim">
            <select value={grupla} onChange={e => setGrupla(e.target.value)}>{GRUPLAR.map(([d, ad]) => <option key={d} value={d}>{ad}</option>)}</select>
          </Alan>
          <span className="bosluk" />
          <button className="muh-btn" onClick={raporAl} disabled={rapor.isPending || !kapsam.length}
            title="Seçili personel için günlük, aylık, yıllık, 5/10/20/25 yıl ve tüm çalışma süresi; hesap tarihi ve artış oranlarıyla">
            {rapor.isPending ? 'Rapor hazırlanıyor…' : 'Excel raporu indir'}
          </button>
          <button className="muh-btn birincil" onClick={calistir} disabled={hesap.isPending || !kapsam.length}>{hesap.isPending ? 'Hesaplanıyor…' : 'Maliyeti hesapla'}</button>
        </div>
        {uzun && <p className="muh-not">Artış oranı boş bırakılırsa gelecek yıllar bugünkü ücret ve tavanlarla hesaplanır. Ücret artışı hesap tarihinden sonraki her takvim yılı başında uygulanır.</p>}
        <p className="muh-not">Excel raporu, seçili personelin kayıtlı kartları ve yasal parametrelerle tüm dönemleri (günlük – tüm çalışma süresi) hesap tarihinden itibaren tek dosyada verir: özet, departman / yaka / kademe kırılımları, kişi bazında ayrıntı, uyarılar ve kaynaklı parametreler.</p>
      </div></div>

      {hesap.error && <div className="muh-uyari" role="alert" style={{ marginTop: '1rem' }}>{hataMesaji(hesap.error)}</div>}
      {rapor.error && <div className="muh-uyari" role="alert" style={{ marginTop: '1rem' }}>Rapor hazırlanamadı: {hataMesaji(rapor.error)}</div>}
      {hesap.data && <Sonuc s={hesap.data} grupla={grupla} kademeler={kademeler} yakalar={yakalar} />}
    </>
  );
}

function Sonuc({ s, grupla, kademeler, yakalar }) {
  const tanim = s.bilesen_tanimlari;
  const nakitBilesen = tanim.filter(b => b.grup === 'nakit' && s.bilesenler[b.anahtar] !== 0);
  const grupAdi = (ad) => (grupla === 'kademe' ? kademeAdi(kademeler, ad) : grupla === 'yaka' ? yakalar[ad] || ad : ad);
  const donemMetni = s.donem.tur === 'tum' ? `her kişinin işe girişinden ${tarihTR(s.hesap_tarihi)} tarihine (ya da çıkışına) kadar`
    : `${tarihTR(s.donem.baslangic)} – ${tarihTR(s.donem.bitis)}`;

  const csvIndir = () => {
    const bas = ['Sicil No', 'Ad Soyad', 'Departman', 'Yaka', 'Kademe', 'Çalışılan gün', ...tanim.map(b => b.ad), 'Dönem maliyeti', 'Karşılıklar dahil', 'Çıkış halinde yükümlülük'];
    const satir = s.kisiler.map(k => [k.sicil_no, k.ad_soyad, k.departman, yakalar[k.yaka] || '', k.kademe ? kademeAdi(kademeler, k.kademe) : '', k.calisilan_gun,
      ...tanim.map(b => k.bilesenler[b.anahtar]), k.toplam.nakit, k.toplam.karsilik_dahil, k.cikis_halinde?.toplam ?? 0]);
    const hucre = (v) => (typeof v === 'number' ? String(v).replace('.', ',') : `"${String(v ?? '').replace(/"/g, '""')}"`);
    const metin = '﻿' + [bas, ...satir].map(r => r.map(hucre).join(';')).join('\r\n');
    const a = document.createElement('a');
    a.href = URL.createObjectURL(new Blob([metin], { type: 'text/csv;charset=utf-8' }));
    a.download = `personel-maliyeti-${s.donem.tur}-${s.hesap_tarihi}.csv`;
    a.click();
    URL.revokeObjectURL(a.href);
  };

  return (
    <div style={{ marginTop: '1rem' }}>
      <div className="muh-arac">
        <div><strong>{s.donem.ad}</strong> <span className="soluk">· {donemMetni} · {s.kisi_sayisi} kişi</span></div>
        <span className="bosluk" />
        <button className="muh-btn" onClick={csvIndir}>Excel'e aktar (CSV)</button>
      </div>
      <div className="muh-kpi">
        <div><div className="etiket">Dönem maliyeti</div><div className="deger">{tl(s.toplam.nakit)}</div><div className="alt">Ücret, ikramiye, mesai, SGK, yan hak, amortisman</div></div>
        <div><div className="etiket">Kıdem + ihbar karşılığı</div><div className="deger">{tl(s.bilesenler.kidem_karsiligi + s.bilesenler.ihbar_karsiligi)}</div><div className="alt">Dönemde biriken yükümlülük</div></div>
        <div><div className="etiket">Karşılıklar dahil toplam</div><div className="deger">{tl(s.toplam.karsilik_dahil)}</div></div>
        <div><div className="etiket">Dönem sonunda çıkış halinde</div><div className="deger">{tl(s.cikis_halinde.toplam)}</div><div className="alt">Kıdem {tl(s.cikis_halinde.kidem_tazminati)} · İhbar {tl(s.cikis_halinde.ihbar_tazminati)} · İzin {tl(s.cikis_halinde.izin_ucreti)}</div></div>
      </div>

      <div className="muh-izgara iki">
        <div className="muh-kart"><div className="muh-kart-ic">
          <h2>Maliyet kalemleri</h2>
          <table>
            <tbody>
              {nakitBilesen.map(b => (
                <tr key={b.anahtar}><td>{b.ad}</td><td className="sayi">{tl(s.bilesenler[b.anahtar])}</td>
                  <td className="sayi soluk">{s.toplam.nakit ? `%${sayi(s.bilesenler[b.anahtar] / s.toplam.nakit * 100)}` : ''}</td></tr>
              ))}
              <tr className="baslik-satir"><td>Dönem maliyeti</td><td className="sayi">{tl(s.toplam.nakit)}</td><td /></tr>
              <tr><td>Kıdem tazminatı karşılığı</td><td className="sayi"><Tutar n={s.bilesenler.kidem_karsiligi} renkli /></td><td /></tr>
              <tr><td>İhbar tazminatı karşılığı</td><td className="sayi"><Tutar n={s.bilesenler.ihbar_karsiligi} renkli /></td><td /></tr>
              <tr className="baslik-satir"><td>Karşılıklar dahil</td><td className="sayi">{tl(s.toplam.karsilik_dahil)}</td><td /></tr>
            </tbody>
          </table>
        </div></div>
        <div className="muh-kart"><div className="muh-kart-ic">
          <h2>Yıllık ücretli izin</h2>
          <p style={{ margin: 0, fontSize: 13 }}>Dönemde hak edilen izin: <strong>{sayi(s.izin.donemde_hak_edilen_gun)} gün</strong>
            {s.izin.ucret_degeri > 0 && <> · ücret değeri <strong>{tl(s.izin.ucret_degeri)}</strong></>}</p>
          <p className="muh-not">İzin günlerinin ücreti brüt ücretin içindedir; ek maliyet olarak toplanmaz. Çıkışta ödenecek kullanılmamış izin ücreti, personel kartındaki izin bakiyesinden hesaplanır.</p>
          {s.uyarilar.length > 0 && <>
            <h2 style={{ marginTop: '1rem' }}>Uyarılar</h2>
            <ul className="pm-uyarilar">{s.uyarilar.map(u => <li key={u}>{u}</li>)}</ul>
          </>}
        </div></div>
      </div>

      {s.gruplar.length > 0 && (
        <div className="muh-tablo-kap" style={{ marginTop: '1rem' }}>
          <table>
            <thead><tr><th>{GRUPLAR.find(g => g[0] === grupla)[1].replace(' bazında', '')}</th><th className="sayi">Kişi</th>
              <th className="sayi">Dönem maliyeti</th><th className="sayi">Kıdem karş.</th><th className="sayi">İhbar karş.</th><th className="sayi">Karşılıklar dahil</th><th className="sayi">Pay</th></tr></thead>
            <tbody>
              {s.gruplar.map(g => (
                <tr key={g.ad}><td>{grupAdi(g.ad)}</td><td className="sayi">{g.kisi_sayisi}</td><td className="sayi">{tl(g.toplam.nakit)}</td>
                  <td className="sayi">{tl(g.bilesenler.kidem_karsiligi)}</td><td className="sayi">{tl(g.bilesenler.ihbar_karsiligi)}</td>
                  <td className="sayi"><strong>{tl(g.toplam.karsilik_dahil)}</strong></td>
                  <td className="sayi soluk">{s.toplam.karsilik_dahil ? `%${sayi(g.toplam.karsilik_dahil / s.toplam.karsilik_dahil * 100)}` : ''}</td></tr>
              ))}
            </tbody>
          </table>
        </div>
      )}

      <div className="muh-tablo-kap yuksek" style={{ marginTop: '1rem' }}>
        <table>
          <thead><tr><th>Personel</th><th>Departman</th><th>Kademe</th><th className="sayi">Gün</th><th className="sayi">Brüt + ikramiye</th>
            <th className="sayi">Fazla mesai</th><th className="sayi">SGK + işsizlik</th><th className="sayi">Yan hak</th><th className="sayi">Amortisman</th>
            <th className="sayi">Dönem maliyeti</th><th className="sayi">Kıdem karş.</th><th className="sayi">İhbar karş.</th><th className="sayi">Çıkış halinde</th></tr></thead>
          <tbody>
            {s.kisiler.map(k => {
              const b = k.bilesenler;
              return (
                <tr key={k.id} title={k.uyarilar.join('\n')}>
                  <td><strong>{k.ad_soyad}</strong>{k.uyarilar.length > 0 && <span className="pm-isaret" aria-label={k.uyarilar.join('; ')}> ⓘ</span>}
                    <div className="soluk" style={{ fontSize: 11 }}>{k.sicil_no || ''} · {yakalar[k.yaka] || ''}</div></td>
                  <td>{k.departman || '—'}</td><td className="kisa">{kademeAdi(kademeler, k.kademe)}</td>
                  <td className="sayi">{k.calisilan_gun}</td>
                  <td className="sayi">{tl(b.brut_ucret + b.ikramiye)}</td><td className="sayi">{tl(b.fazla_mesai)}</td>
                  <td className="sayi">{tl(b.sgk_isveren + b.issizlik_isveren)}</td>
                  <td className="sayi">{tl(b.yemek + b.yol + b.saglik_sigortasi + b.bes + b.diger_yan_hak)}</td>
                  <td className="sayi">{tl(b.amortisman)}</td>
                  <td className="sayi"><strong>{tl(k.toplam.nakit)}</strong></td>
                  <td className="sayi"><Tutar n={b.kidem_karsiligi} renkli /></td><td className="sayi"><Tutar n={b.ihbar_karsiligi} renkli /></td>
                  <td className="sayi" title={k.cikis_halinde ? `${tarihTR(k.cikis_halinde.tarih)} itibarıyla · hizmet ${sayi(k.cikis_halinde.hizmet_yili)} yıl · ihbar ${k.cikis_halinde.ihbar_gun} gün` : ''}>
                    {tl(k.cikis_halinde?.toplam ?? 0)}</td>
                </tr>
              );
            })}
          </tbody>
        </table>
      </div>
      <p className="muh-not">
        Kıdem: min(giydirilmiş brüt, kıdem tavanı) × hizmet yılı (1475 m.14; 1 yıl dolmadan 0). İhbar: giydirilmiş günlük brüt × 14/28/42/56 gün (4857 m.17).
        Giydirilmiş brüt = brüt + ikramiye/12 + yan haklar; fazla mesai dahil edilmez. Karşılık = dönem sonu yükümlülüğü − dönem başı yükümlülüğü.
        Fazla mesai = saat × (brüt ÷ aylık çalışma saati) × çarpan (4857 m.41). SGK matrahı asgari ücret ile SGK tavanı arasında sınırlanır; ikramiye aylara eşit dağıtılmış kabul edilir.
        Geçmiş dönemler kartlardaki bugünkü ücretle hesaplanır. Gelir ve damga vergisi çalışanın brütünden kesildiği için ayrıca eklenmez.
      </p>
    </div>
  );
}

/* ═══════════════════════ PERSONEL KARTLARI ═══════════════════════ */
function PersonelListesi({ veri }) {
  const { kayitlar, kademeler, yakalar } = veri;
  const [ara, setAra] = useState('');
  const [duzenle, setDuzenle] = useState(null);
  const [aktar, setAktar] = useState(false);
  const s = ara.trim().toLocaleLowerCase('tr');
  const liste = kayitlar.filter(k => !s || `${k.ad_soyad} ${k.sicil_no || ''} ${k.departman || ''}`.toLocaleLowerCase('tr').includes(s));
  const departmanlar = [...new Set(kayitlar.map(k => k.departman).filter(Boolean))];
  const kademeSecenekleri = [...new Set([...KADEME_SIRA, ...verideKademeler(kayitlar)])].map(k => kademeAdi(kademeler, k));

  return (
    <>
      <div className="muh-arac">
        <Alan etiket="Ara"><input type="search" value={ara} onChange={e => setAra(e.target.value)} placeholder="Ad, sicil, departman" style={{ width: 240 }} /></Alan>
        <span className="bosluk" />
        <button className="muh-btn" onClick={() => setAktar(true)}>İK programından aktar</button>
        <button className="muh-btn birincil" onClick={() => setDuzenle({})}>Personel ekle</button>
      </div>
      {liste.length === 0 ? <Bos>{ara ? 'Eşleşen personel yok.' : 'Henüz personel kartı yok. Elle ekleyin ya da İK programınızdan Excel/CSV dosyası aktarın.'}</Bos> : (
        <div className="muh-tablo-kap yuksek">
          <table>
            <thead><tr><th>Sicil</th><th>Ad Soyad</th><th>Departman</th><th>Yaka</th><th>Kademe</th><th>İşe giriş</th><th>Çıkış</th>
              <th className="sayi">Brüt ücret</th><th className="sayi">Yan haklar</th><th className="sayi">FM saat</th><th>Kaynak</th></tr></thead>
            <tbody>
              {liste.map(k => (
                <tr key={k.id} className="tiklanir" tabIndex={0} onClick={() => setDuzenle(k)} onKeyDown={e => { if (e.key === 'Enter') setDuzenle(k); }}>
                  <td className="kisa">{k.sicil_no || '—'}</td><td><strong>{k.ad_soyad}</strong></td><td>{k.departman || '—'}</td>
                  <td className="kisa">{yakalar[k.yaka] || '—'}</td><td className="kisa">{kademeAdi(kademeler, k.kademe)}</td>
                  <td className="kisa">{tarihTR(k.ise_giris)}</td><td className="kisa">{tarihTR(k.cikis)}</td>
                  <td className="sayi">{tl(k.brut_ucret)}</td>
                  <td className="sayi">{tl(k.yemek + k.yol + k.saglik_sigortasi + k.bes + k.diger_yan_hak)}</td>
                  <td className="sayi">{sayi(k.aylik_fazla_mesai_saat)}</td>
                  <td className="kisa soluk">{k.kaynak === 'ik' ? 'İK aktarımı' : 'Elle'}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      )}
      <p className="muh-not">Düzenlemek için satıra tıklayın. Tutarlar aylık işveren maliyetidir; ikramiye yıllık toplamdır.</p>
      {duzenle && <PersonelPaneli kayit={duzenle} kademeler={kademeler} kademeSecenekleri={kademeSecenekleri} yakalar={yakalar} departmanlar={departmanlar} onKapat={() => setDuzenle(null)} />}
      {aktar && <IkAktarPaneli onKapat={() => setAktar(false)} />}
    </>
  );
}

const PARA_ALANLARI = [
  ['brut_ucret', 'Aylık brüt ücret (TL)'], ['yillik_ikramiye', 'Yıllık ikramiye (TL)'],
  ['yemek', 'Aylık yemek (TL)'], ['yol', 'Aylık yol (TL)'], ['saglik_sigortasi', 'Aylık özel sağlık sigortası (TL)'],
  ['bes', 'Aylık BES işveren katkısı (TL)'], ['diger_yan_hak', 'Aylık diğer yan haklar (TL)'],
  ['aylik_fazla_mesai_saat', 'Aylık ortalama fazla mesai (saat)'], ['kullanilmamis_izin_gun', 'Kullanılmamış izin bakiyesi (gün)'],
];

function PersonelPaneli({ kayit, kademeler, kademeSecenekleri, yakalar, departmanlar, onKapat }) {
  const qc = useQueryClient();
  const yeni = !kayit.id;
  const [form, setForm] = useState(() => ({
    sicil_no: kayit.sicil_no || '', ad_soyad: kayit.ad_soyad || '', departman: kayit.departman || '',
    yaka: kayit.yaka || '', kademe: kayit.kademe ? kademeAdi(kademeler, kayit.kademe) : '', ise_giris: kayit.ise_giris || '', cikis: kayit.cikis || '',
    dogum_tarihi: kayit.dogum_tarihi || '',
    ...Object.fromEntries(PARA_ALANLARI.map(([a]) => [a, kayit[a] ?? ''])),
  }));
  const [varliklar, setVarliklar] = useState(kayit.varliklar || []);
  const [silOnay, setSilOnay] = useState(false);
  const bitti = () => { qc.invalidateQueries({ queryKey: ['pm'] }); onKapat(); };
  const govde = () => ({ ...form, varliklar });
  const kaydet = useMutation({ mutationFn: () => (yeni ? pm.personelEkle(govde()) : pm.personelKaydet(kayit.id, govde())), onSuccess: bitti });
  const sil = useMutation({ mutationFn: () => pm.personelSil(kayit.id), onSuccess: bitti });
  const set = (k) => (e) => setForm({ ...form, [k]: e.target.value });
  const vSet = (i, k) => (e) => setVarliklar(varliklar.map((v, j) => (j === i ? { ...v, [k]: e.target.value } : v)));

  return (
    <Panel genis baslik={yeni ? 'Personel ekle' : `${kayit.ad_soyad}`} onKapat={onKapat} altBilgi={<>
      {!yeni && (silOnay
        ? <button className="muh-btn tehlike" onClick={() => sil.mutate()} disabled={sil.isPending}>"{kayit.ad_soyad}" kartını sil</button>
        : <button className="muh-btn tehlike" onClick={() => setSilOnay(true)}>Sil…</button>)}
      <span style={{ flex: 1 }} />
      <button className="muh-btn" onClick={onKapat}>Vazgeç</button>
      <button className="muh-btn birincil" onClick={() => kaydet.mutate()} disabled={kaydet.isPending}>{yeni ? 'Personeli ekle' : 'Değişiklikleri kaydet'}</button>
    </>}>
      {(kaydet.error || sil.error) && <div className="muh-uyari" role="alert">{hataMesaji(kaydet.error || sil.error)}</div>}
      <div className="pm-uc">
        <Alan etiket="Ad soyad *"><input value={form.ad_soyad} onChange={set('ad_soyad')} /></Alan>
        <Alan etiket="Sicil no"><input value={form.sicil_no} onChange={set('sicil_no')} /></Alan>
        <Alan etiket="Departman"><input list="pm-departmanlar" value={form.departman} onChange={set('departman')} /></Alan>
        <Alan etiket="Yaka"><select value={form.yaka} onChange={set('yaka')}><option value="">—</option>{Object.entries(yakalar).map(([d, a]) => <option key={d} value={d}>{a}</option>)}</select></Alan>
        <Alan etiket="Kademe"><input list="pm-kademeler" value={form.kademe} onChange={set('kademe')} placeholder="Listeden seçin ya da yazın" /></Alan>
        <Alan etiket="Doğum tarihi (izin yaş kuralı)"><input type="date" value={form.dogum_tarihi} onChange={set('dogum_tarihi')} /></Alan>
        <Alan etiket="İşe giriş tarihi *"><input type="date" value={form.ise_giris} onChange={set('ise_giris')} /></Alan>
        <Alan etiket="Çıkış tarihi"><input type="date" value={form.cikis} onChange={set('cikis')} /></Alan>
      </div>
      <datalist id="pm-departmanlar">{departmanlar.map(d => <option key={d} value={d} />)}</datalist>
      <datalist id="pm-kademeler">{kademeSecenekleri.map(d => <option key={d} value={d} />)}</datalist>
      <div className="pm-uc">
        {PARA_ALANLARI.map(([a, etiket]) => (
          <Alan key={a} etiket={etiket + (a === 'brut_ucret' ? ' *' : '')}><input type="number" min="0" step="0.01" value={form[a]} onChange={set(a)} /></Alan>
        ))}
      </div>
      <div>
        <div className="pm-etiket">Zimmetli varlıklar (amortisman)</div>
        {varliklar.length === 0 && <p className="muh-not" style={{ marginTop: 0 }}>Bilgisayar, araç, telefon gibi personele zimmetli demirbaşların bedeli faydalı ömrüne bölünerek maliyete eklenir.</p>}
        {varliklar.map((v, i) => (
          <div className="pm-varlik" key={v.id ?? `y${i}`}>
            <Alan etiket="Varlık"><input value={v.ad ?? ''} onChange={vSet(i, 'ad')} /></Alan>
            <Alan etiket="Bedel (TL)"><input type="number" min="0" step="0.01" value={v.bedel ?? ''} onChange={vSet(i, 'bedel')} /></Alan>
            <Alan etiket="Faydalı ömür (yıl)"><input type="number" min="0.5" step="0.5" value={v.faydali_omur_yil ?? ''} onChange={vSet(i, 'faydali_omur_yil')} /></Alan>
            <Alan etiket="Alım tarihi"><input type="date" value={v.alim_tarihi ?? ''} onChange={vSet(i, 'alim_tarihi')} /></Alan>
            <button className="muh-btn kucuk tehlike" onClick={() => setVarliklar(varliklar.filter((_, j) => j !== i))} aria-label="Varlığı kaldır">✕</button>
          </div>
        ))}
        <button className="muh-btn kucuk" onClick={() => setVarliklar([...varliklar, { ad: '', bedel: '', faydali_omur_yil: '', alim_tarihi: '' }])}>Varlık ekle</button>
        <p className="muh-not">Faydalı ömür için VUK amortisman listesindeki süreyi girin.</p>
      </div>
    </Panel>
  );
}

function IkAktarPaneli({ onKapat }) {
  const qc = useQueryClient();
  const [dosya, setDosya] = useState(null);
  const onizle = useMutation({ mutationFn: () => pm.ikAktar(dosya, false) });
  const aktar = useMutation({ mutationFn: () => pm.ikAktar(dosya, true), onSuccess: () => qc.invalidateQueries({ queryKey: ['pm'] }) });
  const sablon = useMutation({ mutationFn: pm.ikSablonIndir });
  const o = onizle.data;

  return (
    <Panel genis baslik="İK programından aktar" onKapat={onKapat} altBilgi={<>
      <span style={{ flex: 1 }} />
      <button className="muh-btn" onClick={onKapat}>{aktar.data ? 'Kapat' : 'Vazgeç'}</button>
      {!aktar.data && (o && !o.hatali.length && o.gecerli.length
        ? <button className="muh-btn birincil" onClick={() => aktar.mutate()} disabled={aktar.isPending}>{o.gecerli.length} kaydı aktar</button>
        : <button className="muh-btn birincil" onClick={() => onizle.mutate()} disabled={!dosya || onizle.isPending}>{onizle.isPending ? 'Okunuyor…' : 'Dosyayı kontrol et'}</button>)}
    </>}>
      <p style={{ margin: 0, fontSize: 13 }}>
        İK / bordro programınızdan personel listesini Excel (.xlsx) ya da CSV olarak alın. Sütun adları şablondakiyle aynı olmasa da yaygın adlar (ör. "Brüt Maaş", "Bölüm", "Giriş Tarihi") tanınır.
        Kayıtlar <strong>sicil numarasına</strong> göre eşleşir: var olan kart güncellenir, olmayan eklenir. Dosyada bulunmayan sütunlar kartta olduğu gibi kalır.
      </p>
      <div className="muh-arac">
        <button className="muh-btn" onClick={() => sablon.mutate()} disabled={sablon.isPending}>Boş şablonu indir</button>
        <input type="file" accept=".xlsx,.xls,.csv" aria-label="İK dosyası"
          onChange={e => { setDosya(e.target.files[0] || null); onizle.reset(); aktar.reset(); }} />
      </div>
      {(onizle.error || aktar.error || sablon.error) && <div className="muh-uyari" role="alert">{hataMesaji(onizle.error || aktar.error || sablon.error)}</div>}
      {aktar.data && <div className="pm-basari" role="status">Aktarıldı: {aktar.data.eklenen} yeni kart, {aktar.data.guncellenen} güncellenen kart.</div>}
      {o && !aktar.data && <>
        <p style={{ margin: 0, fontSize: 13 }}><strong>{o.gecerli.length}</strong> satır aktarıma hazır{o.hatali.length > 0 && <>, <strong className="eksi">{o.hatali.length}</strong> satır hatalı — dosyayı düzeltip yeniden seçin</>}.</p>
        {o.atlanan?.length > 0 && <p className="muh-not" style={{ margin: 0 }}>Özet satırı olduğu için atlanan: {o.atlanan.map(a => `satır ${a.satir} (${a.metin})`).join(', ')}</p>}
        {o.taninmayan_sutunlar.length > 0 && <p className="muh-not" style={{ margin: 0 }}>Kullanılmayan sütunlar: {o.taninmayan_sutunlar.join(', ')}</p>}
        {o.hatali.length > 0 && (
          <div className="muh-tablo-kap"><table>
            <thead><tr><th>Satır</th><th>Sicil</th><th>Ad Soyad</th><th>Sorun</th></tr></thead>
            <tbody>{o.hatali.map(h => <tr key={h.satir}><td>{h.satir}</td><td>{h.sicil_no || '—'}</td><td>{h.ad_soyad || '—'}</td><td>{h.hatalar.join(' · ')}</td></tr>)}</tbody>
          </table></div>
        )}
        {o.gecerli.length > 0 && (
          <div className="muh-tablo-kap"><table>
            <thead><tr><th>Satır</th><th>Sicil</th><th>Ad Soyad</th><th>Departman</th><th>İşe giriş</th><th className="sayi">Brüt ücret</th></tr></thead>
            <tbody>{o.gecerli.slice(0, 200).map(g => <tr key={g.satir}><td>{g.satir}</td><td>{g.sicil_no}</td><td>{g.ad_soyad}</td><td>{g.departman || '—'}</td><td>{tarihTR(g.ise_giris)}</td><td className="sayi">{tl(g.brut_ucret)}</td></tr>)}</tbody>
          </table></div>
        )}
      </>}
    </Panel>
  );
}

/* ═══════════════════════ PARAMETRELER ═══════════════════════ */
function Parametreler() {
  const q = useQuery({ queryKey: ['pm', 'parametreler'], queryFn: pm.parametreler });
  const [duzenle, setDuzenle] = useState(null);
  if (q.isLoading) return <Yukleniyor />;
  if (q.error) return <HataKutusu hata={q.error} />;
  const { kayitlar, tanimlar } = q.data;
  const birimli = (r) => (tanimlar[r.anahtar].birim === 'TL' ? tl(r.deger) : `${sayi(r.deger)} ${tanimlar[r.anahtar].birim}`);

  return (
    <>
      <div className="muh-arac">
        <p className="muh-not" style={{ margin: 0 }}>Her değer, geçerlilik başlangıcından bir sonraki kayda kadar kullanılır. Yeni dönem tutarı açıklandığında yeni başlangıç tarihiyle ekleyin.</p>
        <span className="bosluk" />
        <button className="muh-btn birincil" onClick={() => setDuzenle({})}>Değer ekle</button>
      </div>
      <div className="muh-tablo-kap">
        <table>
          <thead><tr><th>Parametre</th><th>Geçerlilik başlangıcı</th><th className="sayi">Değer</th><th>Kaynak</th></tr></thead>
          <tbody>
            {Object.keys(tanimlar).map(a => {
              const satirlar = kayitlar.filter(r => r.anahtar === a);
              if (!satirlar.length) return <tr key={a}><td>{tanimlar[a].ad}</td><td colSpan={3} className="eksi">Girilmemiş — hesaplama yapılamaz</td></tr>;
              return satirlar.map((r, i) => (
                <tr key={a + r.baslangic} className={`tiklanir${i === 0 ? ' grup-bas' : ''}`} tabIndex={0}
                    onClick={() => setDuzenle(r)} onKeyDown={e => { if (e.key === 'Enter') setDuzenle(r); }}>
                  <td>{i === 0 ? <strong>{tanimlar[a].ad}</strong> : ''}</td><td className="kisa">{tarihTR(r.baslangic)}</td>
                  <td className="sayi">{birimli(r)}</td><td className="aciklama">{r.kaynak || '—'}</td>
                </tr>
              ));
            })}
          </tbody>
        </table>
      </div>
      {duzenle && <ParametrePaneli kayit={duzenle} tanimlar={tanimlar} onKapat={() => setDuzenle(null)} />}
    </>
  );
}

function ParametrePaneli({ kayit, tanimlar, onKapat }) {
  const qc = useQueryClient();
  const yeni = !kayit.anahtar;
  const [form, setForm] = useState({ anahtar: kayit.anahtar || Object.keys(tanimlar)[0], baslangic: kayit.baslangic || '', deger: kayit.deger ?? '', kaynak: kayit.kaynak || '' });
  const [silOnay, setSilOnay] = useState(false);
  const bitti = () => { qc.invalidateQueries({ queryKey: ['pm', 'parametreler'] }); onKapat(); };
  const kaydet = useMutation({ mutationFn: () => pm.parametreKaydet(form), onSuccess: bitti });
  const sil = useMutation({ mutationFn: () => pm.parametreSil({ baslangic: kayit.baslangic, anahtar: kayit.anahtar }), onSuccess: bitti });
  const set = (k) => (e) => setForm({ ...form, [k]: e.target.value });

  return (
    <Panel baslik={yeni ? 'Parametre değeri ekle' : tanimlar[kayit.anahtar].ad} onKapat={onKapat} altBilgi={<>
      {!yeni && (silOnay
        ? <button className="muh-btn tehlike" onClick={() => sil.mutate()} disabled={sil.isPending}>{tarihTR(kayit.baslangic)} değerini sil</button>
        : <button className="muh-btn tehlike" onClick={() => setSilOnay(true)}>Sil…</button>)}
      <span style={{ flex: 1 }} />
      <button className="muh-btn" onClick={onKapat}>Vazgeç</button>
      <button className="muh-btn birincil" onClick={() => kaydet.mutate()} disabled={kaydet.isPending}>Kaydet</button>
    </>}>
      {(kaydet.error || sil.error) && <div className="muh-uyari" role="alert">{hataMesaji(kaydet.error || sil.error)}</div>}
      <Alan etiket="Parametre">
        <select value={form.anahtar} onChange={set('anahtar')} disabled={!yeni}>{Object.entries(tanimlar).map(([a, t]) => <option key={a} value={a}>{t.ad}</option>)}</select>
      </Alan>
      <div className="iki-sutun">
        <Alan etiket="Geçerlilik başlangıcı"><input type="date" value={form.baslangic} onChange={set('baslangic')} disabled={!yeni} /></Alan>
        <Alan etiket={`Değer (${tanimlar[form.anahtar].birim})`}><input type="number" min="0" step="0.0001" value={form.deger} onChange={set('deger')} /></Alan>
      </div>
      <Alan etiket="Kaynak (genelge, kanun maddesi)"><textarea value={form.kaynak} onChange={set('kaynak')} /></Alan>
    </Panel>
  );
}
