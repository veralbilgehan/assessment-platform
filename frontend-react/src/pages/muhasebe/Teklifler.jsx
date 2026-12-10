import { useState } from 'react';
import { useQuery, useMutation, useQueryClient } from '@tanstack/react-query';
import { muh, hataMesaji } from '../../api/muhasebe.js';
import { tl, sayi, tarihTR, bugun, gunEkle } from './bicim.js';
import { Yukleniyor, HataKutusu, Bos, Panel, Alan } from './ortak.jsx';

const DURUMLAR = ['Onay Bekliyor', 'Onaylandı', 'Reddedildi', 'İptal'];

export default function Teklifler() {
  const q = useQuery({ queryKey: ['muh', 'teklifler'], queryFn: muh.teklifler });
  const [duzenle, setDuzenle] = useState(null);   // null | 'yeni' | id
  const [goster, setGoster] = useState(null);     // id

  if (goster) {
    return (
      <TeklifMektubu id={goster} onGeri={() => setGoster(null)} onDuzenle={() => setDuzenle(goster)}
                     panel={duzenle && <TeklifPaneli id={goster} onKapat={() => setDuzenle(null)} onKaydedildi={() => setDuzenle(null)} />} />
    );
  }

  return (
    <>
      <div className="muh-arac">
        <span className="bosluk" />
        <button className="muh-btn birincil" onClick={() => setDuzenle('yeni')}>Yeni teklif hazırla</button>
      </div>
      <HataKutusu hata={q.error} />
      {q.isLoading ? <Yukleniyor /> : q.data.length === 0 ? (
        <Bos>Henüz teklif yok.<div style={{ marginTop: 8 }}><button className="muh-btn birincil" onClick={() => setDuzenle('yeni')}>İlk teklifi hazırla</button></div></Bos>
      ) : (
        <div className="muh-tablo-kap">
          <table>
            <thead>
              <tr><th>Teklif No</th><th>Düzenleme</th><th>Geçerlilik</th><th>Müşteri</th><th>Durum</th>
                  <th className="sayi">Ara Toplam</th><th className="sayi">Genel Toplam (KDV dâhil)</th><th /></tr>
            </thead>
            <tbody>
              {q.data.map(t => (
                <tr key={t.id}>
                  <td className="kisa"><strong>{t.teklif_no}</strong></td>
                  <td className="kisa">{tarihTR(t.duzenleme_tarihi)}</td>
                  <td className="kisa">{tarihTR(t.gecerlilik_tarihi)}</td>
                  <td>{t.musteri_unvan || <span className="soluk">—</span>}</td>
                  <td className="kisa">{t.durum}</td>
                  <td className="sayi">{tl(t.ara_toplam)}</td>
                  <td className="sayi"><strong>{tl(t.genel_toplam)}</strong></td>
                  <td className="kisa">
                    <button className="muh-btn kucuk" onClick={() => setGoster(t.id)}>Mektubu aç</button>{' '}
                    <button className="muh-btn kucuk" onClick={() => setDuzenle(t.id)}>Düzenle</button>
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      )}
      {duzenle && <TeklifPaneli id={duzenle === 'yeni' ? null : duzenle} onKapat={() => setDuzenle(null)}
                                onKaydedildi={(id) => { setDuzenle(null); setGoster(id); }} />}
    </>
  );
}

/* ── Teklif düzenleyici ── */
function TeklifPaneli({ id, onKapat, onKaydedildi }) {
  const qc = useQueryClient();
  const mevcut = useQuery({ queryKey: ['muh', 'teklif', id], queryFn: () => muh.teklif(id), enabled: !!id });
  const yeniNo = useQuery({ queryKey: ['muh', 'teklif-yeni-no'], queryFn: muh.teklifYeniNo, enabled: !id });
  const musteriler = useQuery({ queryKey: ['muh', 'musteriler'], queryFn: muh.musteriler });
  const katalog = useQuery({ queryKey: ['muh', 'katalog'], queryFn: muh.katalog });
  const sablon = useQuery({ queryKey: ['muh', 'teklifler'], queryFn: muh.teklifler, enabled: !id });

  const hazir = id ? mevcut.data : (yeniNo.data && katalog.data && sablon.data);
  if (!hazir) {
    return <Panel baslik={id ? 'Teklifi düzenle' : 'Yeni teklif'} onKapat={onKapat} genis>
      <HataKutusu hata={mevcut.error || yeniNo.error || katalog.error} />
      <Yukleniyor />
    </Panel>;
  }
  // Yeni teklifte ödeme/geçerlilik metinleri en son teklifinkinden gelir (e-tablodaki şablon metinler)
  const son = !id && sablon.data[0];
  const baslangic = id ? mevcut.data : {
    teklif_no: yeniNo.data.teklif_no, duzenleme_tarihi: bugun(), gecerlilik_tarihi: gunEkle(bugun(), 30), durum: 'Onay Bekliyor',
    musteri_id: null, iskonto_orani: son ? son.iskonto_orani : 0, kdv_orani: son ? son.kdv_orani : 0.20,
    para_birimi: son?.para_birimi || '', odeme_sekli: son?.odeme_sekli || '', gecerlilik_notu: son?.gecerlilik_notu || '', not_metni: son?.not_metni || '',
    kalemler: katalog.data.filter(k => k.secili).map(k => ({ aciklama: k.ad, periyot: k.periyot, miktar: 1, birim_fiyat: k.fiyat ?? 0 })),
  };
  return <TeklifFormu key={id || 'yeni'} id={id} baslangic={baslangic} musteriler={musteriler.data || []} katalog={katalog.data || []}
                      onKapat={onKapat} onKaydedildi={(yeniId) => { qc.invalidateQueries({ queryKey: ['muh'] }); onKaydedildi(yeniId); }} />;
}

function TeklifFormu({ id, baslangic, musteriler, katalog, onKapat, onKaydedildi }) {
  const qc = useQueryClient();
  const [f, setF] = useState(() => ({
    ...baslangic,
    musteri_id: baslangic.musteri_id ?? '',
    iskonto_yuzde: +(baslangic.iskonto_orani * 100).toFixed(2),
    kdv_yuzde: +(baslangic.kdv_orani * 100).toFixed(2),
    kalemler: (baslangic.kalemler || []).map(k => ({ aciklama: k.aciklama, periyot: k.periyot || '', miktar: k.miktar, birim_fiyat: k.birim_fiyat })),
  }));
  const [katalogSec, setKatalogSec] = useState('');
  const [silOnay, setSilOnay] = useState(false);
  const set = (k) => (e) => setF({ ...f, [k]: e.target.value });
  const kalemSet = (i, k) => (e) => setF({ ...f, kalemler: f.kalemler.map((x, j) => (j === i ? { ...x, [k]: e.target.value } : x)) });
  const kalemSil = (i) => setF({ ...f, kalemler: f.kalemler.filter((_, j) => j !== i) });

  const ara = f.kalemler.reduce((a, k) => a + (Number(k.miktar) || 0) * (Number(k.birim_fiyat) || 0), 0);
  const isk = ara * (Number(f.iskonto_yuzde) || 0) / 100;
  const kdv = (ara - isk) * (Number(f.kdv_yuzde) || 0) / 100;

  const govde = () => ({
    ...f, musteri_id: f.musteri_id || null,
    iskonto_orani: (Number(f.iskonto_yuzde) || 0) / 100, kdv_orani: (Number(f.kdv_yuzde) || 0) / 100,
  });
  const kaydet = useMutation({
    mutationFn: () => (id ? muh.teklifKaydet(id, govde()) : muh.teklifEkle(govde())),
    onSuccess: (r) => onKaydedildi(r.id),
  });
  const sil = useMutation({ mutationFn: () => muh.teklifSil(id), onSuccess: () => { qc.invalidateQueries({ queryKey: ['muh'] }); onKapat(); } });

  const katalogEkle = (kid) => {
    const k = katalog.find(x => String(x.id) === kid);
    if (k) setF({ ...f, kalemler: [...f.kalemler, { aciklama: k.ad, periyot: k.periyot || '', miktar: 1, birim_fiyat: k.fiyat ?? 0 }] });
    setKatalogSec('');
  };

  return (
    <Panel genis baslik={id ? `Teklifi düzenle — ${baslangic.teklif_no}` : 'Yeni teklif'} onKapat={onKapat} altBilgi={<>
      {id && (silOnay
        ? <button className="muh-btn tehlike" onClick={() => sil.mutate()} disabled={sil.isPending}>{baslangic.teklif_no} teklifini sil</button>
        : <button className="muh-btn tehlike" onClick={() => setSilOnay(true)}>Sil…</button>)}
      <span style={{ flex: 1 }} />
      <button className="muh-btn" onClick={onKapat}>Vazgeç</button>
      <button className="muh-btn birincil" onClick={() => kaydet.mutate()} disabled={kaydet.isPending}>{kaydet.isPending ? 'Kaydediliyor…' : 'Teklifi kaydet'}</button>
    </>}>
      {(kaydet.error || sil.error) && <div className="muh-uyari" role="alert">{hataMesaji(kaydet.error || sil.error)}</div>}
      <div className="iki-sutun">
        <Alan etiket="Teklif no"><input value={f.teklif_no} onChange={set('teklif_no')} /></Alan>
        <Alan etiket="Durum"><select value={f.durum} onChange={set('durum')}>{DURUMLAR.map(d => <option key={d}>{d}</option>)}</select></Alan>
        <Alan etiket="Düzenleme tarihi"><input type="date" value={f.duzenleme_tarihi} onChange={set('duzenleme_tarihi')} /></Alan>
        <Alan etiket="Geçerlilik tarihi"><input type="date" value={f.gecerlilik_tarihi || ''} onChange={set('gecerlilik_tarihi')} /></Alan>
      </div>
      <Alan etiket="Teklif alan (müşteri)">
        <select value={f.musteri_id} onChange={set('musteri_id')}>
          <option value="">— Müşteri seçin —</option>
          {musteriler.map(m => <option key={m.id} value={m.id}>{m.unvan}</option>)}
        </select>
      </Alan>

      <div>
        <div className="muh-arac" style={{ justifyContent: 'space-between', marginBottom: '.4rem' }}>
          <strong style={{ fontSize: 13 }}>Hizmet / ürün kalemleri</strong>
          <div style={{ display: 'flex', gap: '.4rem' }}>
            <select aria-label="Fiyat listesinden kalem ekle" value={katalogSec} onChange={e => katalogEkle(e.target.value)}>
              <option value="">Fiyat listesinden ekle…</option>
              {katalog.filter(k => k.secilebilir).map(k => <option key={k.id} value={k.id}>{k.ad}{k.fiyat !== null ? ` — ${tl(k.fiyat)}` : ''}</option>)}
            </select>
            <button className="muh-btn" onClick={() => setF({ ...f, kalemler: [...f.kalemler, { aciklama: '', periyot: '', miktar: 1, birim_fiyat: 0 }] })}>Boş kalem ekle</button>
          </div>
        </div>
        {f.kalemler.length === 0 ? <Bos>Kalem yok. Fiyat listesinden ekleyin ya da boş kalem ekleyin.</Bos> : (
          <div className="muh-tablo-kap">
            <table>
              <thead><tr><th>#</th><th>Açıklama</th><th>Periyot</th><th className="sayi">Miktar</th><th className="sayi">Birim Fiyat</th><th className="sayi">KDV Hariç Tutar</th><th /></tr></thead>
              <tbody>
                {f.kalemler.map((k, i) => (
                  <tr key={i}>
                    <td>{i + 1}</td>
                    <td><input aria-label={`${i + 1}. kalem açıklaması`} value={k.aciklama} onChange={kalemSet(i, 'aciklama')} style={{ width: '100%' }} /></td>
                    <td><input aria-label={`${i + 1}. kalem periyodu`} value={k.periyot} onChange={kalemSet(i, 'periyot')} style={{ width: 80 }} /></td>
                    <td className="sayi"><input aria-label={`${i + 1}. kalem miktarı`} type="number" value={k.miktar} onChange={kalemSet(i, 'miktar')} style={{ width: 70, textAlign: 'right' }} /></td>
                    <td className="sayi"><input aria-label={`${i + 1}. kalem birim fiyatı`} type="number" step="0.01" value={k.birim_fiyat} onChange={kalemSet(i, 'birim_fiyat')} style={{ width: 110, textAlign: 'right' }} /></td>
                    <td className="sayi">{tl((Number(k.miktar) || 0) * (Number(k.birim_fiyat) || 0))}</td>
                    <td><button className="muh-btn kucuk tehlike" onClick={() => kalemSil(i)} aria-label={`${i + 1}. kalemi kaldır`}>Kaldır</button></td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
      </div>

      <div className="iki-sutun">
        <div style={{ display: 'grid', gap: '.8rem' }}>
          <Alan etiket="Para birimi"><input value={f.para_birimi || ''} onChange={set('para_birimi')} /></Alan>
          <Alan etiket="Fatura / ödeme şekli"><input value={f.odeme_sekli || ''} onChange={set('odeme_sekli')} /></Alan>
          <Alan etiket="Fiyat geçerlilik notu"><input value={f.gecerlilik_notu || ''} onChange={set('gecerlilik_notu')} /></Alan>
          <Alan etiket="Not"><input value={f.not_metni || ''} onChange={set('not_metni')} /></Alan>
        </div>
        <div className="muh-kart muh-kart-ic" style={{ alignSelf: 'start' }}>
          <table>
            <tbody>
              <tr><td>Ara toplam (KDV hariç)</td><td className="sayi">{tl(ara)}</td></tr>
              <tr><td>İskonto % <input aria-label="İskonto yüzdesi" type="number" step="0.5" value={f.iskonto_yuzde} onChange={set('iskonto_yuzde')} style={{ width: 64 }} /></td><td className="sayi">−{tl(isk)}</td></tr>
              <tr><td>KDV matrahı</td><td className="sayi">{tl(ara - isk)}</td></tr>
              <tr><td>KDV % <input aria-label="KDV yüzdesi" type="number" step="1" value={f.kdv_yuzde} onChange={set('kdv_yuzde')} style={{ width: 64 }} /></td><td className="sayi">{tl(kdv)}</td></tr>
              <tr className="baslik-satir"><td>GENEL TOPLAM (KDV dâhil)</td><td className="sayi">{tl(ara - isk + kdv)}</td></tr>
            </tbody>
          </table>
        </div>
      </div>
    </Panel>
  );
}

/* ── Yazdırılabilir teklif mektubu (Teklif Mektubu sayfası düzeni) ── */
function TeklifMektubu({ id, onGeri, onDuzenle, panel }) {
  const q = useQuery({ queryKey: ['muh', 'teklif', id], queryFn: () => muh.teklif(id) });
  if (q.isLoading) return <Yukleniyor />;
  if (q.error) return <HataKutusu hata={q.error} />;
  const t = q.data;
  const fb = Object.fromEntries(t.firma.map(f => [f.anahtar, f.deger]));
  const m = t.musteri || {};
  const satir = (etiket, deger) => <tr><th style={{ width: '38%' }}>{etiket}</th><td>{deger || ''}</td></tr>;

  return (
    <>
      <div className="muh-arac">
        <button className="muh-btn" onClick={onGeri}>← Tekliflere dön</button>
        <span className="bosluk" />
        <button className="muh-btn" onClick={onDuzenle}>Düzenle</button>
        <button className="muh-btn birincil" onClick={() => window.print()}>Yazdır / PDF kaydet</button>
      </div>
      <article className="teklif-kagit">
        <div className="ust">
          <table>
            <tbody>
              {satir('Teklif No:', t.teklif_no)}
              {satir('Düzenleme Tarihi:', tarihTR(t.duzenleme_tarihi))}
              {satir('Geçerlilik Tarihi:', tarihTR(t.gecerlilik_tarihi))}
              {satir('Teklif Durumu:', t.durum)}
            </tbody>
          </table>
        </div>
        <h1>FİYAT TEKLİFİ VE HİZMET SÖZLEŞMESİ</h1>
        <div className="taraflar">
          <table>
            <tbody>
              <tr><td colSpan={2} className="bolum">TEKLİF VEREN (SATICI BİLGİLERİ)</td></tr>
              {satir('Firma Ünvanı:', fb.unvan)}
              {satir('Vergi Dairesi / No:', fb.vergi)}
              {satir('Adres:', fb.adres)}
              {satir('Yetkili Kişi:', fb.yetkili)}
              {satir('Telefon / E-posta:', fb.iletisim)}
              {satir('Banka / IBAN:', fb.iban)}
            </tbody>
          </table>
          <table>
            <tbody>
              <tr><td colSpan={2} className="bolum">TEKLİF ALAN (MÜŞTERİ BİLGİLERİ)</td></tr>
              {satir('Firma / Ünvan:', m.unvan)}
              {satir('Vergi Dairesi / No:', m.vergi_no)}
              {satir('Adres:', m.adres)}
              {satir('İlgili Kişi:', m.ilgili_kisi)}
              {satir('Telefon / E-posta:', m.iletisim)}
              {satir('Proje / Referans:', m.proje_referans)}
            </tbody>
          </table>
        </div>

        <table>
          <thead>
            <tr><th>No</th><th>Hizmet / Ürün Açıklaması</th><th style={{ textAlign: 'right' }}>Miktar</th>
                <th style={{ textAlign: 'right' }}>Birim Fiyat (TL)</th><th style={{ textAlign: 'right' }}>KDV (%)</th><th style={{ textAlign: 'right' }}>KDV Hariç Tutar (TL)</th></tr>
          </thead>
          <tbody>
            {t.kalemler.length === 0 && <tr><td colSpan={6} style={{ textAlign: 'center', color: '#6b7280' }}>Bu teklifte kalem yok</td></tr>}
            {t.kalemler.map((k, i) => (
              <tr key={k.id}>
                <td>{i + 1}</td>
                <td>{k.aciklama}{k.periyot ? ` (${k.periyot})` : ''}</td>
                <td style={{ textAlign: 'right' }}>{sayi(k.miktar)}</td>
                <td style={{ textAlign: 'right' }}>{tl(k.birim_fiyat)}</td>
                <td style={{ textAlign: 'right' }}>%{sayi(t.kdv_orani * 100)}</td>
                <td style={{ textAlign: 'right' }}>{tl(k.miktar * k.birim_fiyat)}</td>
              </tr>
            ))}
          </tbody>
        </table>

        <div className="taraflar" style={{ marginTop: 12 }}>
          <table>
            <tbody>
              {satir('Yazı ile Genel Toplam:', yaziIle(t.genel_toplam))}
              {satir('Para Birimi:', t.para_birimi)}
              {satir('Fatura / Ödeme Şekli:', t.odeme_sekli)}
              {satir('Fiyat Geçerlilik Notu:', t.gecerlilik_notu)}
              {satir('Not:', t.not_metni)}
            </tbody>
          </table>
          <table>
            <tbody>
              <tr><th>Ara Toplam (KDV Hariç)</th><td style={{ textAlign: 'right' }}>{tl(t.ara_toplam)}</td></tr>
              <tr><th>İskonto İndirimi (%{sayi(t.iskonto_orani * 100)})</th><td style={{ textAlign: 'right' }}>{tl(t.iskonto)}</td></tr>
              <tr><th>KDV Matrahı (Net Tutar)</th><td style={{ textAlign: 'right' }}>{tl(t.matrah)}</td></tr>
              <tr><th>Hesaplanan KDV (%{sayi(t.kdv_orani * 100)})</th><td style={{ textAlign: 'right' }}>{tl(t.kdv)}</td></tr>
              <tr><th>GENEL TOPLAM (KDV DÂHİL)</th><td style={{ textAlign: 'right' }}><strong>{tl(t.genel_toplam)}</strong></td></tr>
            </tbody>
          </table>
        </div>

        {t.sartlar.length > 0 && (
          <table style={{ marginTop: 14 }}>
            <tbody>
              <tr><td colSpan={2} className="bolum">TİCARİ KOŞULLAR VE HUKUKİ SÖZLEŞME HÜKÜMLERİ</td></tr>
              {t.sartlar.map(s => <tr key={s.sira}><th style={{ width: '26%' }}>{s.sira}. {s.baslik}:</th><td>{s.metin}</td></tr>)}
            </tbody>
          </table>
        )}

        <div className="imza">
          <div>
            <strong>TEKLİF EDEN / SATICI ONAYI</strong>
            <p>{fb.unvan}<br />{fb.yetkili}<br />Tarih: {tarihTR(t.duzenleme_tarihi)}</p>
            <p>Yetkili Kaşe ve İmza:</p>
          </div>
          <div>
            <strong>TEKLİF ALAN / MÜŞTERİ KABUL VE TAAHHÜT BEYANI</strong>
            <p>Yetkili Adı Soyadı / Unvanı:</p>
            <p>Onay Tarihi: ...... / ...... / ........</p>
            <p>Müşteri Yetkili Kaşe ve İmza:</p>
          </div>
        </div>
      </article>
      {panel}
    </>
  );
}

/* Tutarı Türkçe yazıya çevirir: 292125 → "İki Yüz Doksan İki Bin Yüz Yirmi Beş Türk Lirası" */
const BIR = ['', 'Bir', 'İki', 'Üç', 'Dört', 'Beş', 'Altı', 'Yedi', 'Sekiz', 'Dokuz'];
const ON = ['', 'On', 'Yirmi', 'Otuz', 'Kırk', 'Elli', 'Altmış', 'Yetmiş', 'Seksen', 'Doksan'];
const BASAMAK = ['', 'Bin', 'Milyon', 'Milyar', 'Trilyon'];
function ucHane(n) {
  const y = Math.floor(n / 100), o = Math.floor((n % 100) / 10), b = n % 10;
  return [y ? (y === 1 ? 'Yüz' : `${BIR[y]} Yüz`) : '', ON[o], BIR[b]].filter(Boolean).join(' ');
}
function tamSayiYazi(n) {
  if (n === 0) return 'Sıfır';
  const parcalar = [];
  for (let i = 0; n > 0; i++, n = Math.floor(n / 1000)) {
    const h = n % 1000;
    if (!h) continue;
    parcalar.unshift(i === 1 && h === 1 ? 'Bin' : [ucHane(h), BASAMAK[i]].filter(Boolean).join(' '));
  }
  return parcalar.join(' ');
}
function yaziIle(tutar) {
  const kurus = Math.round(Math.abs(tutar) * 100);
  const lira = Math.floor(kurus / 100), k = kurus % 100;
  return `${tutar < 0 ? 'Eksi ' : ''}${tamSayiYazi(lira)} Türk Lirası${k ? ` ${tamSayiYazi(k)} Kuruş` : ''}`;
}
