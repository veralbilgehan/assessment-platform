import { useState, useMemo } from 'react';
import { useQuery } from '@tanstack/react-query';
import client, { BASE } from '../api/client.js';

/* Beceri & Yetkinlik Ölçüm Testi — Excel matrisinden (bym_* tabloları) seçim tablosu + test üretimi */

const authH = () => { const t = localStorage.getItem('token'); return t ? { Authorization: `Bearer ${t}` } : {}; };

function Kart({ baslik, children }) {
  return (
    <section style={{ background:'var(--surface)', border:'1px solid var(--border)', borderRadius:'var(--radius)', padding:'1.25rem', marginBottom:'1rem' }}>
      {baslik && <h3 style={{ margin:'0 0 0.75rem', fontSize:15 }}>{baslik}</h3>}
      {children}
    </section>
  );
}
function Satir({ etiket, children }) {
  return (
    <div style={{ display:'flex', flexWrap:'wrap', gap:'0.5rem 0.75rem', padding:'0.6rem 0', borderTop:'1px solid var(--border)' }}>
      <div style={{ flex:'0 0 180px', fontSize:13, fontWeight:600, color:'var(--muted)', paddingTop:4 }}>{etiket}</div>
      <div style={{ flex:'1 1 280px', minWidth:0, display:'flex', flexWrap:'wrap', gap:'0.4rem', alignItems:'center' }}>{children}</div>
    </div>
  );
}
function Kutu({ label, checked, onChange, title }) {
  return (
    <label title={title} style={{
      display:'inline-flex', alignItems:'center', gap:6, padding:'0.3rem 0.7rem', borderRadius:16, fontSize:12.5, cursor:'pointer',
      border:`1px solid ${checked ? 'var(--accent)' : 'var(--border)'}`, background: checked ? 'var(--accent-dim)' : 'transparent',
      color: checked ? 'var(--accent)' : 'var(--text)', fontWeight: checked ? 600 : 400,
    }}>
      <input type="checkbox" checked={checked} onChange={onChange} style={{ accentColor:'var(--accent)', margin:0 }} />
      {label}
    </label>
  );
}
const girdi = { padding:'0.45rem 0.6rem', border:'1px solid var(--border)', borderRadius:8, fontSize:13, background:'var(--surface)', color:'var(--text)', flex:'1 1 200px', minWidth:0, maxWidth:'100%', boxSizing:'border-box' };

const FORMAT_KISA = { cok_secmeli: 'Senaryo ÇS', sjt: 'SJT', vaka: 'Vaka', mulakat: 'Mülakat' };

function otomatikAd(k) {
  const tum = Object.values(k.yetkinlikler).flat();
  if (k.mesleki) tum.push('Mesleki Beceriler');
  if (k.operasyonel) tum.push('Operasyonel Beceriler');
  const olcum = tum.length <= 3 ? tum.join(', ') : `${tum.slice(0, 3).join(', ')} +${tum.length - 3}`;
  const alan = [k.sektor, k.fonksiyon || k.alt_sektor].filter(Boolean).join(' · ');
  return `${olcum || 'Yetkinlik'} Ölçümü — ${alan || '…'} — Seviye ${k.hedef_seviye || '…'} — ${k.soru_sayisi} ${k.formatlar.map(f => FORMAT_KISA[f]).join('/')} Soru`;
}

function indir(ad, metin) {
  const url = URL.createObjectURL(new Blob([metin], { type: 'text/markdown;charset=utf-8' }));
  const a = Object.assign(document.createElement('a'), { href: url, download: `${ad.replace(/[\\/:*?"<>|]+/g, '_').slice(0, 120)}.md` });
  a.click(); URL.revokeObjectURL(url);
}

export default function YetkinlikTesti() {
  const { data, isLoading, error } = useQuery({
    queryKey: ['bym-secenekler'],
    queryFn: () => client.get('/api/yetkinlik-test/secenekler').then(r => r.data),
  });

  const [sektor, setSektor]         = useState('');
  const [altSektor, setAltSektor]   = useState('');
  const [fonksiyon, setFonksiyon]   = useState('');
  const [hedef, setHedef]           = useState('');
  const [formatlar, setFormatlar]   = useState([]);
  const [soruSayisi, setSoruSayisi] = useState(20);
  const [secili, setSecili]         = useState({});      // { kategori: [yetkinlik] }
  const [mesleki, setMesleki]       = useState(false);
  const [operasyonel, setOperasyonel] = useState(false);
  const [ozel, setOzel]             = useState('');
  const [ad, setAd]                 = useState('');

  const [durum, setDurum]   = useState(null);   // { calisiyor, mesajlar[], hata }
  const [sonuc, setSonuc]   = useState(null);
  const [sekme, setSekme]   = useState('kitapcik');

  const sektorObj = data?.sektorler.find(s => s.ad === sektor);
  const eslesmeler = useMemo(() => {
    if (!sektorObj) return [];
    const list = [...sektorObj.profiller, ...sektorObj.matris];
    const gor = new Set();
    return list.filter(x => { const k = `${x.alt_sektor}||${x.fonksiyon}`; if (gor.has(k)) return false; gor.add(k); return true; });
  }, [sektorObj]);
  const seciliEslesme = eslesmeler.find(e => e.alt_sektor === altSektor && e.fonksiyon === fonksiyon);

  const konfig = { sektor, alt_sektor: altSektor.trim(), fonksiyon: fonksiyon.trim(), hedef_seviye: hedef, formatlar,
    soru_sayisi: soruSayisi, yetkinlikler: secili, mesleki, operasyonel, ozel_beceri: ozel };
  const toplamYet = Object.values(secili).flat().length;
  const eksikler = [
    !sektor && 'ana sektör', !hedef && 'hedef seviye', !formatlar.length && 'soru formatı',
    !(toplamYet || mesleki || operasyonel || ozel.trim()) && 'en az bir yetkinlik/beceri',
  ].filter(Boolean);

  const toggleYet = (kat, y) => setSecili(s => {
    const l = s[kat] || [];
    return { ...s, [kat]: l.includes(y) ? l.filter(x => x !== y) : [...l, y] };
  });
  const toggleKat = (kat, hepsi) => setSecili(s => ({ ...s, [kat]: (s[kat] || []).length === hepsi.length ? [] : hepsi }));
  const toggleFormat = (f) => setFormatlar(l => l.includes(f) ? l.filter(x => x !== f) : [...l, f]);

  async function uret() {
    setSonuc(null);
    setDurum({ calisiyor: true, mesajlar: [], hata: null });
    const ekle = (m) => setDurum(d => ({ ...d, mesajlar: [...d.mesajlar, m] }));
    try {
      const res = await fetch(`${BASE}/api/yetkinlik-test/uret`, {
        method: 'POST', headers: { 'Content-Type': 'application/json', ...authH() },
        body: JSON.stringify({ ...konfig, ad: ad.trim() || undefined }),
      });
      if (!res.ok || !res.body) {
        const j = await res.json().catch(() => ({}));
        throw new Error(j.hata || `Sunucu yanıtı: ${res.status}`);
      }
      const reader = res.body.getReader(); const dec = new TextDecoder();
      let tampon = '', karakter = 0;
      for (;;) {
        const { value, done } = await reader.read();
        if (done) break;
        tampon += dec.decode(value, { stream: true });
        const parcalar = tampon.split('\n\n'); tampon = parcalar.pop();
        for (const p of parcalar) {
          const satir = p.split('\n').find(l => l.startsWith('data: '));
          if (!satir || satir === 'data: [DONE]') continue;
          const ev = JSON.parse(satir.slice(6));
          if (ev.tip === 'durum' || ev.tip === 'uyari') ekle((ev.tip === 'uyari' ? '⚠ ' : '') + ev.mesaj);
          if (ev.tip === 'ilerleme') { karakter = ev.karakter; setDurum(d => ({ ...d, karakter })); }
          if (ev.tip === 'hata') throw new Error(ev.mesaj);
          if (ev.tip === 'bitti') setSonuc(ev);
        }
      }
      setDurum(d => ({ ...d, calisiyor: false }));
    } catch (e) {
      setDurum(d => ({ ...d, calisiyor: false, hata: e.message }));
    }
  }

  if (isLoading) return <p style={{ color:'var(--muted)' }}>Matris yükleniyor…</p>;
  if (error) return (
    <Kart baslik="Matris verisi alınamadı">
      <p style={{ color:'var(--red)', margin:0 }}>{error.response?.data?.hata || error.message}</p>
      <p style={{ color:'var(--muted)', fontSize:13 }}>Excel aktarımı yapılmamış olabilir: <code>node src/db/migrate9.js &lt;xlsx-yolu&gt;</code></p>
    </Kart>
  );

  return (
    <div style={{ maxWidth:1100 }}>
      <h2 style={{ margin:'0 0 0.25rem' }}>Beceri & Yetkinlik Ölçüm Testi</h2>
      <p style={{ margin:'0 0 1rem', color:'var(--muted)', fontSize:13 }}>
        Kapsamı işaretleyin; sorular Excel matrisindeki A–E davranış göstergelerine dayanarak üretilir.
      </p>

      <Kart baslik="A. Aday / Çalışan ve Sınav Profili">
        <Satir etiket="Ana Sektör">
          {data.sektorler.map(s => (
            <Kutu key={s.ad} label={s.ad} checked={sektor === s.ad}
              onChange={() => { setSektor(sektor === s.ad ? '' : s.ad); setAltSektor(''); setFonksiyon(''); }} />
          ))}
        </Satir>
        <Satir etiket="Alt Sektör & Fonksiyon">
          <select style={{ ...girdi, flex:'1 1 100%' }} disabled={!sektor}
            value={seciliEslesme ? `${seciliEslesme.alt_sektor}||${seciliEslesme.fonksiyon}` : ''}
            onChange={e => { const [a, f] = e.target.value.split('||'); setAltSektor(a || ''); setFonksiyon(f || ''); }}>
            <option value="">{sektor ? `Matristen seçin (${eslesmeler.length})` : 'Önce ana sektör seçin'}</option>
            {eslesmeler.map(e => (
              <option key={`${e.alt_sektor}||${e.fonksiyon}`} value={`${e.alt_sektor}||${e.fonksiyon}`}>
                {e.alt_sektor} — {e.fonksiyon}{e.kaynak === 'beceri_matrisi' ? ` (${e.sektor})` : ''}
              </option>
            ))}
          </select>
          <input style={girdi} placeholder="Alt sektör (yazabilirsiniz)" value={altSektor} onChange={e => setAltSektor(e.target.value)} />
          <input style={girdi} placeholder="Fonksiyon / pozisyon" value={fonksiyon} onChange={e => setFonksiyon(e.target.value)} />
        </Satir>
        <Satir etiket="Hedef Seviye (A–E)">
          {Object.entries(data.hedef_seviyeler).map(([k, v]) => (
            <Kutu key={k} label={v} checked={hedef === k} onChange={() => setHedef(hedef === k ? '' : k)} />
          ))}
        </Satir>
        <Satir etiket="Soru Formatı">
          {Object.entries(data.formatlar).map(([k, v]) => (
            <Kutu key={k} label={v.ad} checked={formatlar.includes(k)} onChange={() => toggleFormat(k)} />
          ))}
        </Satir>
        <Satir etiket="Toplam Soru Sayısı">
          <Kutu label="10 Soru (Hızlı Tarama)" checked={soruSayisi === 10} onChange={() => setSoruSayisi(10)} />
          <Kutu label="20 Soru (Standart)" checked={soruSayisi === 20} onChange={() => setSoruSayisi(20)} />
          <Kutu label="30+ Soru (Kapsamlı)" checked={soruSayisi >= 30} onChange={() => setSoruSayisi(30)} />
          {soruSayisi >= 30 && (
            <input type="number" min={30} max={60} value={soruSayisi} style={{ ...girdi, flex:'0 0 80px' }}
              onChange={e => setSoruSayisi(Math.min(60, Math.max(30, +e.target.value || 30)))} aria-label="Soru sayısı" />
          )}
        </Satir>
      </Kart>

      <Kart baslik="B. Ölçülecek Yetkinlik ve Beceri Kategorileri">
        {data.kategoriler.map((k, i) => {
          const hepsi = k.yetkinlikler.map(y => y.ad);
          const n = (secili[k.kategori] || []).length;
          return (
            <Satir key={k.kategori} etiket={
              <span>{i + 1}. {k.kategori}<br />
                <button type="button" onClick={() => toggleKat(k.kategori, hepsi)}
                  style={{ marginTop:4, fontSize:11, background:'none', border:'none', color:'var(--accent)', cursor:'pointer', padding:0 }}>
                  {n === hepsi.length ? 'Seçimi temizle' : 'Tümünü seç'}
                </button>
              </span>}>
              {k.yetkinlikler.map(y => (
                <Kutu key={y.ad} label={y.ad} title={y.tanim} checked={(secili[k.kategori] || []).includes(y.ad)}
                  onChange={() => toggleYet(k.kategori, y.ad)} />
              ))}
            </Satir>
          );
        })}
        <Satir etiket="5. Mesleki & Operasyonel Beceriler">
          <Kutu label={`Sektöre özel Mesleki Yetkinlikler${seciliEslesme?.mesleki ? ` (${seciliEslesme.mesleki})` : ''}`}
            checked={mesleki} onChange={() => setMesleki(!mesleki)} />
          <Kutu label={`Sektöre özel Operasyonel Yetkinlikler${seciliEslesme?.operasyonel ? ` (${seciliEslesme.operasyonel})` : ''}`}
            checked={operasyonel} onChange={() => setOperasyonel(!operasyonel)} />
          <input style={{ ...girdi, flex:1 }} placeholder="Özel olarak eklemek istediğiniz teknik beceri (isteğe bağlı)"
            value={ozel} onChange={e => setOzel(e.target.value)} />
        </Satir>
      </Kart>

      <Kart>
        <label style={{ display:'block', fontSize:13, fontWeight:600, color:'var(--muted)', marginBottom:6 }} htmlFor="bym-ad">Test adı</label>
        <input id="bym-ad" style={{ ...girdi, width:'100%', boxSizing:'border-box' }} value={ad}
          placeholder={otomatikAd(konfig)} onChange={e => setAd(e.target.value)} />
        <p style={{ fontSize:12, color:'var(--muted)', margin:'6px 0 12px' }}>Boş bırakırsanız ad, testin neyi ölçtüğünden otomatik oluşur.</p>
        <button type="button" onClick={uret} disabled={!!eksikler.length || durum?.calisiyor}
          style={{ padding:'0.6rem 1.2rem', borderRadius:8, border:'none', fontWeight:600, fontSize:14,
            background: eksikler.length || durum?.calisiyor ? 'var(--surface2)' : 'var(--accent)',
            color: eksikler.length || durum?.calisiyor ? 'var(--muted)' : '#fff', cursor: eksikler.length ? 'not-allowed' : 'pointer' }}>
          {durum?.calisiyor ? 'Test üretiliyor…' : 'Testi üret'}
        </button>
        {!!eksikler.length && <span style={{ marginLeft:12, fontSize:12.5, color:'var(--muted)' }}>Seçilmesi gereken: {eksikler.join(', ')}</span>}

        {durum && (
          <div style={{ marginTop:12, fontSize:13 }}>
            {durum.mesajlar.map((m, i) => <div key={i} style={{ color: m.startsWith('⚠') ? 'var(--yellow)' : 'var(--muted)' }}>{m}</div>)}
            {durum.calisiyor && durum.karakter > 0 && <div style={{ color:'var(--muted)' }}>Yanıt alınıyor… {durum.karakter.toLocaleString('tr-TR')} karakter</div>}
            {durum.hata && <div style={{ color:'var(--red)' }}>Test üretilemedi: {durum.hata}. Seçimleri değiştirip yeniden deneyin.</div>}
          </div>
        )}
      </Kart>

      {sonuc && (
        <Kart baslik={sonuc.ad}>
          <p style={{ fontSize:13, color:'var(--muted)', marginTop:0 }}>
            {sonuc.soru_sayisi} soru kaydedildi (proje #{sonuc.projeId}). Aday oturumu <b>Test Modülü</b> listesinden başlatılabilir.
          </p>
          <div style={{ display:'flex', gap:8, marginBottom:10, flexWrap:'wrap' }}>
            {[['kitapcik', 'Sınav Kitapçığı'], ['rubrik', 'Cevap Anahtarı & Rubrik']].map(([k, l]) => (
              <button key={k} type="button" onClick={() => setSekme(k)} style={{
                padding:'0.4rem 0.9rem', borderRadius:8, fontSize:13, cursor:'pointer', fontWeight:600,
                border:`1px solid ${sekme === k ? 'var(--accent)' : 'var(--border)'}`,
                background: sekme === k ? 'var(--accent-dim)' : 'transparent', color: sekme === k ? 'var(--accent)' : 'var(--text)' }}>{l}</button>
            ))}
            <button type="button" onClick={() => indir(`${sonuc.ad} - ${sekme === 'kitapcik' ? 'Kitapçık' : 'Cevap Anahtarı'}`, sonuc[sekme])}
              style={{ marginLeft:'auto', padding:'0.4rem 0.9rem', borderRadius:8, fontSize:13, cursor:'pointer', border:'1px solid var(--border)', background:'transparent', color:'var(--text)' }}>
              İndir (.md)
            </button>
          </div>
          <pre style={{ whiteSpace:'pre-wrap', fontFamily:'inherit', fontSize:13.5, lineHeight:1.55, background:'var(--surface2)',
            padding:'1rem', borderRadius:8, maxHeight:640, overflowY:'auto', margin:0 }}>{sonuc[sekme]}</pre>
        </Kart>
      )}
    </div>
  );
}
