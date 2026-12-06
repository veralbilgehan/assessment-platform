/**
 * Değerleme ve denetim raporu formu
 * Veri: kayıtlı personel kartları ya da İK programından Excel/CSV. Form üzerindeki her değişiklik yalnızca rapora uygulanır;
 * kaynak veri değişmez ve raporda "kaynak → rapordaki" olarak denetim izi gösterilir. Çıktı: Word raporu + Excel eki (.zip).
 */
import { useState, useMemo } from 'react';
import { useMutation } from '@tanstack/react-query';
import { pm } from '../../api/personelMaliyet.js';
import { hataMesaji } from '../../api/muhasebe.js';
import { tl, sayi, bugun } from './bicim.js';
import { Alan, Bos } from './ortak.jsx';

const ALANLAR = [
  ['brut_ucret', 'Brüt ücret'], ['yillik_ikramiye', 'İkramiye (yıllık)'], ['yemek', 'Yemek'], ['yol', 'Yol'],
  ['saglik_sigortasi', 'Özel sağlık'], ['bes', 'BES'], ['diger_yan_hak', 'Diğer yan hak'],
  ['aylik_fazla_mesai_saat', 'Fazla mesai (saat)'], ['kullanilmamis_izin_gun', 'İzin bakiyesi (gün)'],
];
const YAN = ['yemek', 'yol', 'saglik_sigortasi', 'bes', 'diger_yan_hak'];
const ISLEMLER = [
  ['zam', 'Brüt ücreti % değiştir', 'yuzde'],
  ['yan_zam', 'Yan hakları % değiştir', 'yuzde'],
  ['izin_ekle', 'İzin bakiyesine gün ekle (eksi: düş)', 'sayi'],
  ['izin_ayarla', 'İzin bakiyesini ayarla (gün)', 'sayi'],
  ['fm_ayarla', 'Aylık fazla mesai saatini ayarla', 'sayi'],
  ['cikis', 'Çıkış tarihi ver (planlı çıkış)', 'tarih'],
  ['cikis_sil', 'Çıkış tarihini kaldır', null],
  ['cikar', 'Rapor kapsamından çıkar', null],
  ['kapsama_al', 'Kapsama geri al', null],
  ['geri_al', 'Düzeltmeleri geri al', null],
];
const GORUNUR_SINIR = 300;
const bosPlan = () => ({ departman: '', yaka: '', kademe: '', kisi_sayisi: '1', brut_ucret: '', yillik_ikramiye: '', aylik_yan_hak: '', ise_giris: '' });
const yuvarla = (v) => Math.round(v * 100) / 100;
const sayiOku = (v) => Number(String(v ?? '').replace(',', '.'));
const orj = (k, alan) => (alan === 'cikis' ? k.cikis || '' : k[alan] ?? 0);
const ayniMi = (alan, a, b) => (alan === 'cikis' ? (a || '') === (b || '') : String(a).trim() !== '' && sayiOku(a) === Number(b || 0));

export default function DegerlemeRaporu({ veri }) {
  const { kayitlar, kademeler, yakalar } = veri;
  const [kaynak, setKaynak] = useState('kayitli');
  const [dosya, setDosya] = useState(null);
  const onizle = useMutation({ mutationFn: (f) => pm.ikAktar(f, false) });
  const sablon = useMutation({ mutationFn: pm.ikSablonIndir });
  const [bilgi, setBilgi] = useState({ sirket: '', hazirlayan: '', hesap_tarihi: bugun(), ucret_artis_yuzde: '', tavan_artis_yuzde: '' });
  const [duz, setDuz] = useState({});         // anahtar → { alan: girilen değer }
  const [cikar, setCikar] = useState([]);     // kapsam dışı anahtarlar
  const [secili, setSecili] = useState([]);
  const [planli, setPlanli] = useState([]);
  const [ara, setAra] = useState('');
  const [dep, setDep] = useState('');
  const [toplu, setToplu] = useState({ islem: 'zam', deger: '' });
  const rapor = useMutation({ mutationFn: pm.degerlemeRaporu });

  const satirlar = useMemo(() => (kaynak === 'kayitli'
    ? kayitlar.map(k => ({ ...k, anahtar: `p${k.id}` }))
    : (onizle.data?.gecerli || []).map(k => ({ ...k, anahtar: `s${k.sicil_no}` }))), [kaynak, kayitlar, onizle.data]);
  const departmanlar = useMemo(() => [...new Set(satirlar.map(k => k.departman).filter(Boolean))].sort((a, b) => a.localeCompare(b, 'tr')), [satirlar]);
  const kademeSecenek = useMemo(() => [...new Set([...Object.values(kademeler), ...satirlar.map(k => (k.kademe ? kademeler[k.kademe] || k.kademe : null)).filter(Boolean)])], [kademeler, satirlar]);

  const sifirla = () => { setDuz({}); setCikar([]); setSecili([]); rapor.reset(); };
  const kaynakDegis = (t) => { setKaynak(t); sifirla(); };
  const dosyaSec = (f) => { setDosya(f); sifirla(); onizle.reset(); if (f) onizle.mutate(f); };

  const deger = (k, alan) => duz[k.anahtar]?.[alan] ?? orj(k, alan);
  /** Bir kişinin düzeltmelerini günceller; kaynak değere dönen alan düzeltmeden silinir */
  const kisiDuzelt = (d, k, guncelle) => {
    const kd = { ...(d[k.anahtar] || {}) };
    guncelle(kd, (alan, v) => { if (ayniMi(alan, v, orj(k, alan))) delete kd[alan]; else kd[alan] = v; });
    const y = { ...d };
    if (Object.keys(kd).length) y[k.anahtar] = kd; else delete y[k.anahtar];
    return y;
  };
  const degistir = (k, alan, v) => setDuz(d => kisiDuzelt(d, k, (_, set) => set(alan, v)));

  const s = ara.trim().toLocaleLowerCase('tr');
  const gorunen = satirlar.filter(k => (!dep || k.departman === dep) && (!s || `${k.ad_soyad} ${k.sicil_no || ''}`.toLocaleLowerCase('tr').includes(s)));
  const hepsiSecili = gorunen.length > 0 && gorunen.every(k => secili.includes(k.anahtar));
  const gorunenSec = (e) => {
    const anahtarlar = gorunen.map(k => k.anahtar);
    setSecili(e.target.checked ? [...new Set([...secili, ...anahtarlar])] : secili.filter(a => !anahtarlar.includes(a)));
  };

  const islem = ISLEMLER.find(i => i[0] === toplu.islem);
  const topluGecerli = secili.length > 0 && (!islem[2] || (islem[2] === 'tarih' ? !!toplu.deger : String(toplu.deger).trim() !== '' && Number.isFinite(sayiOku(toplu.deger))));
  const topluUygula = () => {
    const hedef = satirlar.filter(k => secili.includes(k.anahtar));
    const anahtarlar = hedef.map(k => k.anahtar);
    if (toplu.islem === 'cikar') { setCikar([...new Set([...cikar, ...anahtarlar])]); return; }
    if (toplu.islem === 'kapsama_al') { setCikar(cikar.filter(a => !anahtarlar.includes(a))); return; }
    const n = sayiOku(toplu.deger);
    setDuz(d => hedef.reduce((y, k) => kisiDuzelt(y, k, (kd, set) => {
      const simdi = (alan) => sayiOku(kd[alan] ?? orj(k, alan)) || 0;
      switch (toplu.islem) {
        case 'zam': set('brut_ucret', String(yuvarla(simdi('brut_ucret') * (1 + n / 100)))); break;
        case 'yan_zam': YAN.forEach(a => set(a, String(yuvarla(simdi(a) * (1 + n / 100))))); break;
        case 'izin_ekle': set('kullanilmamis_izin_gun', String(Math.max(0, yuvarla(simdi('kullanilmamis_izin_gun') + n)))); break;
        case 'izin_ayarla': set('kullanilmamis_izin_gun', String(Math.max(0, n))); break;
        case 'fm_ayarla': set('aylik_fazla_mesai_saat', String(Math.max(0, n))); break;
        case 'cikis': set('cikis', toplu.deger); break;
        case 'cikis_sil': set('cikis', ''); break;
        case 'geri_al': Object.keys(kd).forEach(a => delete kd[a]); break;
        default:
      }
    }), d));
  };

  /* Özet: kapsamdaki kişilerin aylık brüt toplamı, kaynak ve rapordaki */
  const dahil = satirlar.filter(k => !cikar.includes(k.anahtar));
  const brutKaynak = satirlar.reduce((a, k) => a + Number(k.brut_ucret || 0), 0);
  const brutRapor = dahil.reduce((a, k) => a + (sayiOku(deger(k, 'brut_ucret')) || 0), 0)
    + planli.reduce((a, p) => a + (sayiOku(p.kisi_sayisi) || 0) * (sayiOku(p.brut_ucret) || 0), 0);
  const duzeltmeSayisi = Object.entries(duz).filter(([a]) => !cikar.includes(a)).reduce((t, [, kd]) => t + Object.keys(kd).length, 0);
  const planKisi = planli.reduce((t, p) => t + (sayiOku(p.kisi_sayisi) || 0), 0);

  const eksikler = [];
  if (!bilgi.sirket.trim()) eksikler.push('şirket adı');
  if (!bilgi.hesap_tarihi) eksikler.push('değerleme tarihi');
  if (kaynak === 'dosya' && !satirlar.length) eksikler.push('geçerli satırı olan İK dosyası');
  planli.forEach((p, i) => {
    if (!p.departman.trim() || !(sayiOku(p.brut_ucret) > 0) || !p.ise_giris || !(Number.isInteger(sayiOku(p.kisi_sayisi)) && sayiOku(p.kisi_sayisi) >= 1)) {
      eksikler.push(`planlı işe alım ${i + 1} (departman, kişi sayısı, brüt ücret ve işe giriş zorunlu)`);
    }
  });
  if (dahil.length + planKisi === 0) eksikler.push('raporda en az bir kişi');

  const olustur = () => rapor.mutate({
    istek: {
      kaynak, ...bilgi, duzenlemeler: duz, cikarilanlar: cikar,
      planli: planli.map(p => ({ ...p, kisi_sayisi: sayiOku(p.kisi_sayisi) })),
    },
    dosya: kaynak === 'dosya' ? dosya : null,
  });
  const setB = (a) => (e) => setBilgi({ ...bilgi, [a]: e.target.value });
  const setP = (i, a) => (e) => setPlanli(planli.map((p, j) => (j === i ? { ...p, [a]: e.target.value } : p)));
  const o = onizle.data;

  return (
    <div className="pm-degerleme">
      <p className="muh-not" style={{ marginTop: 0 }}>
        Şirket değerlemesi için personel maliyeti ve çalışanlara ilişkin yükümlülükler raporu: önde uzun yazılı rapor (Word), ekinde formüllü Excel tabloları.
        Formda yaptığınız değişiklikler <strong>yalnızca rapora uygulanır</strong>; personel kartları ve İK dosyası değişmez, raporda kaynak ve düzeltilmiş değerler denetim izi olarak listelenir.
      </p>

      {/* 1. Kaynak */}
      <div className="muh-kart"><div className="muh-kart-ic pm-form">
        <h2>1. Veri kaynağı</h2>
        <div className="muh-lejant" role="group" aria-label="Veri kaynağı">
          <button aria-pressed={kaynak === 'kayitli'} onClick={() => kaynakDegis('kayitli')}>Kayıtlı personel kartları ({kayitlar.length})</button>
          <button aria-pressed={kaynak === 'dosya'} onClick={() => kaynakDegis('dosya')}>İK programı dosyası (Excel / CSV)</button>
        </div>
        {kaynak === 'dosya' && <>
          <div className="muh-arac" style={{ marginTop: '.75rem' }}>
            <Alan etiket="İK / bordro dosyası (.xlsx, .xls, .csv)">
              <input type="file" accept=".xlsx,.xls,.csv" onChange={e => dosyaSec(e.target.files[0] || null)} />
            </Alan>
            <span className="bosluk" />
            <button className="muh-btn" onClick={() => sablon.mutate()} disabled={sablon.isPending}>Boş şablonu indir</button>
          </div>
          <p className="muh-not">Personel listesi, bordro tutarları (brüt ücret, ikramiye, yan haklar, fazla mesai) ve izin bakiyeleri dosyadan okunur. Yaygın sütun adları (ör. "Brüt Maaş", "Bölüm", "Kalan İzin") tanınır; zorunlu sütunlar: sicil no, ad soyad, işe giriş tarihi, brüt ücret.</p>
          {onizle.isPending && <p className="muh-not">Dosya okunuyor…</p>}
          {(onizle.error || sablon.error) && <div className="muh-uyari" role="alert">{hataMesaji(onizle.error || sablon.error)}</div>}
          {o && <>
            <p style={{ margin: 0, fontSize: 13 }}><strong>{o.gecerli.length}</strong> satır okundu
              {o.hatali.length > 0 && <>, <strong className="eksi">{o.hatali.length}</strong> satır hatalı — rapora alınmayacak, raporda listelenecek</>}
              {o.atlanan?.length > 0 && <>, {o.atlanan.length} toplam/ortalama satırı atlandı</>}.</p>
            {o.taninmayan_sutunlar.length > 0 && <p className="muh-not" style={{ margin: 0 }}>Kullanılmayan sütunlar: {o.taninmayan_sutunlar.join(', ')}</p>}
            {o.hatali.length > 0 && (
              <details><summary className="muh-not">Hatalı satırları göster</summary>
                <div className="muh-tablo-kap"><table>
                  <thead><tr><th>Satır</th><th>Sicil</th><th>Ad Soyad</th><th>Sorun</th></tr></thead>
                  <tbody>{o.hatali.map(h => <tr key={h.satir}><td>{h.satir}</td><td>{h.sicil_no || '—'}</td><td>{h.ad_soyad || '—'}</td><td>{h.hatalar.join(' · ')}</td></tr>)}</tbody>
                </table></div>
              </details>
            )}
          </>}
        </>}
      </div></div>

      {/* 2. Rapor bilgileri */}
      <div className="muh-kart" style={{ marginTop: '1rem' }}><div className="muh-kart-ic pm-form">
        <h2>2. Rapor bilgileri ve varsayımlar</h2>
        <div className="pm-uc">
          <Alan etiket="Şirket adı *"><input value={bilgi.sirket} onChange={setB('sirket')} /></Alan>
          <Alan etiket="Hazırlayan"><input value={bilgi.hazirlayan} onChange={setB('hazirlayan')} /></Alan>
          <Alan etiket="Değerleme tarihi *"><input type="date" value={bilgi.hesap_tarihi} onChange={setB('hesap_tarihi')} /></Alan>
          <Alan etiket="Yıllık ücret artışı (%)"><input type="number" step="0.1" value={bilgi.ucret_artis_yuzde} onChange={setB('ucret_artis_yuzde')} placeholder="0" /></Alan>
          <Alan etiket="Yıllık tavan artışı (%)"><input type="number" step="0.1" value={bilgi.tavan_artis_yuzde} onChange={setB('tavan_artis_yuzde')} placeholder="0" /></Alan>
        </div>
        <p className="muh-not">Bütün dönemler (günlük – 25 yıl) değerleme tarihinden başlar. Ücret artışı sonraki her takvim yılı başında uygulanır; tavan artışı, değeri henüz belli olmayan asgari ücret, SGK tavanı ve kıdem tavanını tahmin etmek için kullanılır.</p>
      </div></div>

      {/* 3. Personel verisi */}
      <div className="muh-kart" style={{ marginTop: '1rem' }}><div className="muh-kart-ic pm-form">
        <h2>3. Personel ve bordro verisi</h2>
        {!satirlar.length ? (
          <Bos>{kaynak === 'dosya' ? 'İK dosyasını seçtiğinizde personel listesi burada düzenlenebilir olarak açılır.' : 'Henüz personel kartı yok. "Personel kartları" sekmesinden ekleyin ya da İK dosyası kaynağını seçin.'}</Bos>
        ) : <>
          <div className="muh-arac">
            <Alan etiket="Ara"><input type="search" value={ara} onChange={e => setAra(e.target.value)} placeholder="Ad, sicil" style={{ width: 200 }} /></Alan>
            <Alan etiket="Departman">
              <select value={dep} onChange={e => setDep(e.target.value)}><option value="">Tümü</option>{departmanlar.map(d => <option key={d} value={d}>{d}</option>)}</select>
            </Alan>
            <span className="bosluk" />
            <span className="muh-not" style={{ margin: 0 }}>{gorunen.length} kişi görünüyor · <strong>{secili.length}</strong> seçili
              {secili.length > 0 && <> · <button className="pm-bag" onClick={() => setSecili([])}>seçimi temizle</button></>}</span>
          </div>
          <div className="muh-arac pm-toplu">
            <Alan etiket="Seçililere toplu işlem">
              <select value={toplu.islem} onChange={e => setToplu({ islem: e.target.value, deger: '' })}>
                {ISLEMLER.map(([d, ad]) => <option key={d} value={d}>{ad}</option>)}
              </select>
            </Alan>
            {islem[2] && (
              <Alan etiket={islem[2] === 'yuzde' ? 'Oran (%) — eksi: azalış' : islem[2] === 'tarih' ? 'Çıkış tarihi' : 'Gün / saat'}>
                <input type={islem[2] === 'tarih' ? 'date' : 'number'} step="0.01" value={toplu.deger}
                  onChange={e => setToplu({ ...toplu, deger: e.target.value })} style={{ width: 150 }} />
              </Alan>
            )}
            <button className="muh-btn" onClick={topluUygula} disabled={!topluGecerli}>
              {secili.length ? `${secili.length} kişiye uygula` : 'Önce kişi seçin'}
            </button>
          </div>

          <div className="muh-tablo-kap yuksek pm-duz">
            <table>
              <thead><tr>
                <th><input type="checkbox" checked={hepsiSecili} onChange={gorunenSec} aria-label="Görünen kişilerin hepsini seç" /></th>
                <th>Kişi</th>
                {ALANLAR.map(([a, ad]) => <th key={a} className="sayi">{ad}</th>)}
                <th>Çıkış tarihi</th><th />
              </tr></thead>
              <tbody>
                {gorunen.slice(0, GORUNUR_SINIR).map(k => {
                  const disarida = cikar.includes(k.anahtar);
                  const kd = duz[k.anahtar];
                  return (
                    <tr key={k.anahtar} className={disarida ? 'pm-disarida' : undefined}>
                      <td><input type="checkbox" checked={secili.includes(k.anahtar)} aria-label={`${k.ad_soyad} seç`}
                        onChange={e => setSecili(e.target.checked ? [...secili, k.anahtar] : secili.filter(a => a !== k.anahtar))} /></td>
                      <td className="pm-kisi"><strong>{k.ad_soyad}</strong>
                        <div className="soluk">{k.sicil_no || '—'} · {k.departman || '—'} · {k.kademe ? kademeler[k.kademe] || k.kademe : '—'}</div></td>
                      {ALANLAR.map(([a, ad]) => {
                        const degisti = kd && a in kd;
                        return (
                          <td key={a} className={degisti ? 'pm-degisti' : undefined} title={degisti ? `Kaynak: ${['aylik_fazla_mesai_saat', 'kullanilmamis_izin_gun'].includes(a) ? sayi(orj(k, a)) : tl(orj(k, a))}` : undefined}>
                            <input type="number" min="0" step="0.01" value={deger(k, a)} disabled={disarida}
                              onChange={e => degistir(k, a, e.target.value)} aria-label={`${k.ad_soyad} — ${ad}`} />
                          </td>
                        );
                      })}
                      <td className={kd && 'cikis' in kd ? 'pm-degisti' : undefined}>
                        <input type="date" value={deger(k, 'cikis')} disabled={disarida} onChange={e => degistir(k, 'cikis', e.target.value)} aria-label={`${k.ad_soyad} — çıkış tarihi`} />
                      </td>
                      <td className="kisa">
                        {disarida
                          ? <button className="muh-btn kucuk" onClick={() => setCikar(cikar.filter(a => a !== k.anahtar))}>Kapsama al</button>
                          : <button className="muh-btn kucuk" onClick={() => setCikar([...cikar, k.anahtar])} title="Rapor kapsamından çıkar">Çıkar</button>}
                        {kd && !disarida && <button className="muh-btn kucuk" onClick={() => setDuz(d => { const y = { ...d }; delete y[k.anahtar]; return y; })} title="Bu kişinin düzeltmelerini geri al">Geri al</button>}
                      </td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>
          {gorunen.length > GORUNUR_SINIR && <p className="muh-not">İlk {GORUNUR_SINIR} kişi gösteriliyor; diğerleri için arama ya da departman süzgecini kullanın. Toplu işlem bütün seçili kişilere uygulanır.</p>}
          <p className="muh-not">Tutarlar aylıktır, ikramiye yıllık toplamdır. Değiştirilen hücreler sarı görünür; üzerine gelince kaynak değer çıkar. Çıkış tarihi verilen kişinin maliyeti o tarihte biter ve raporda çıkışta ödenecek kıdem, ihbar ve izin ücreti ayrıca gösterilir.</p>
        </>}
      </div></div>

      {/* 4. Planlı işe alımlar */}
      <div className="muh-kart" style={{ marginTop: '1rem' }}><div className="muh-kart-ic pm-form">
        <h2>4. Planlı işe alımlar (kadro varsayımı)</h2>
        {planli.length === 0 && <p className="muh-not" style={{ marginTop: 0 }}>Değerleme döneminde planlanan işe alımları departman bazında ekleyin. Raporda gerçek çalışanlardan ayrı, "varsayım" olarak gösterilir.</p>}
        {planli.map((p, i) => (
          <div className="pm-plan" key={i}>
            <Alan etiket="Departman *"><input list="pm-dg-departman" value={p.departman} onChange={setP(i, 'departman')} /></Alan>
            <Alan etiket="Yaka"><select value={p.yaka} onChange={setP(i, 'yaka')}><option value="">—</option>{Object.entries(yakalar).map(([d, a]) => <option key={d} value={d}>{a}</option>)}</select></Alan>
            <Alan etiket="Kademe"><input list="pm-dg-kademe" value={p.kademe} onChange={setP(i, 'kademe')} /></Alan>
            <Alan etiket="Kişi *"><input type="number" min="1" step="1" value={p.kisi_sayisi} onChange={setP(i, 'kisi_sayisi')} /></Alan>
            <Alan etiket="Aylık brüt (TL) *"><input type="number" min="0" step="0.01" value={p.brut_ucret} onChange={setP(i, 'brut_ucret')} /></Alan>
            <Alan etiket="Yıllık ikramiye"><input type="number" min="0" step="0.01" value={p.yillik_ikramiye} onChange={setP(i, 'yillik_ikramiye')} /></Alan>
            <Alan etiket="Aylık yan hak"><input type="number" min="0" step="0.01" value={p.aylik_yan_hak} onChange={setP(i, 'aylik_yan_hak')} /></Alan>
            <Alan etiket="İşe giriş *"><input type="date" value={p.ise_giris} onChange={setP(i, 'ise_giris')} /></Alan>
            <button className="muh-btn kucuk tehlike" onClick={() => setPlanli(planli.filter((_, j) => j !== i))} aria-label={`Planlı işe alım ${i + 1} satırını kaldır`}>✕</button>
          </div>
        ))}
        <datalist id="pm-dg-departman">{departmanlar.map(d => <option key={d} value={d} />)}</datalist>
        <datalist id="pm-dg-kademe">{kademeSecenek.map(d => <option key={d} value={d} />)}</datalist>
        <button className="muh-btn kucuk" onClick={() => setPlanli([...planli, bosPlan()])}>İşe alım satırı ekle</button>
      </div></div>

      {/* Özet ve rapor */}
      <div className="muh-kart" style={{ marginTop: '1rem' }}><div className="muh-kart-ic">
        <div className="muh-kpi" style={{ marginBottom: '.75rem' }}>
          <div><div className="etiket">Raporda</div><div className="deger">{dahil.length + planKisi} kişi</div>
            <div className="alt">{dahil.length} çalışan kaydı{planKisi ? ` + ${planKisi} planlı` : ''}{cikar.length ? ` · ${cikar.length} kapsam dışı` : ''}</div></div>
          <div><div className="etiket">Düzeltme</div><div className="deger">{duzeltmeSayisi} alan</div>
            <div className="alt">{Object.keys(duz).filter(a => !cikar.includes(a)).length} kişide</div></div>
          <div><div className="etiket">Aylık brüt ücret toplamı</div><div className="deger">{tl(brutRapor)}</div>
            <div className="alt">Kaynak {tl(brutKaynak)} · fark {tl(brutRapor - brutKaynak)}</div></div>
        </div>
        <div className="muh-arac">
          <span className="muh-not" style={{ margin: 0 }}>{eksikler.length ? `Eksik: ${eksikler.join(', ')}` : 'Rapor; yönetici özeti, kapsam, veri kalitesi, yöntem ve yasal dayanak, denetim izi, bulgular, uyarılar, sınırlamalar ve sonuç bölümlerini içerir.'}</span>
          <span className="bosluk" />
          <button className="muh-btn birincil" onClick={olustur} disabled={rapor.isPending || eksikler.length > 0}>
            {rapor.isPending ? 'Rapor hazırlanıyor…' : 'Raporu oluştur (Word + Excel)'}
          </button>
        </div>
        {rapor.error && <div className="muh-uyari" role="alert" style={{ marginTop: '.75rem' }}>Rapor hazırlanamadı: {hataMesaji(rapor.error)}</div>}
        {rapor.isSuccess && <div className="pm-basari" role="status" style={{ marginTop: '.75rem' }}>Rapor indirildi: Word raporu ve Excel eki tek .zip dosyasında.</div>}
      </div></div>
    </div>
  );
}
