import { useEffect, useRef } from 'react';

import { tl } from './bicim.js';

export function Tutar({ n, renkli = false }) {
  const v = Number(n) || 0;
  return <span className={renkli && v < 0 ? 'eksi' : undefined}>{tl(v)}</span>;
}

export function Rozet({ tur }) {
  return <span className={`muh-rozet ${tur}`}>{tur}</span>;
}

export function Bos({ children }) {
  return <div className="muh-bos">{children}</div>;
}

export function Yukleniyor() {
  return <div className="muh-bos">Yükleniyor…</div>;
}

export function HataKutusu({ hata }) {
  if (!hata) return null;
  const m = hata?.response?.data?.hata || hata?.message || String(hata);
  return <div className="muh-uyari" role="alert">{m}</div>;
}

/** Sağdan açılan panel — Esc ile kapanır, odağı içinde tutar, kapanınca odağı geri verir */
export function Panel({ baslik, onKapat, children, altBilgi, genis = false }) {
  const ref = useRef(null);
  useEffect(() => {
    const onceki = document.activeElement;
    const ilk = ref.current?.querySelector('input, select, textarea, button');
    ilk?.focus();
    const tus = (e) => {
      if (e.key === 'Escape') onKapat();
      if (e.key === 'Tab' && ref.current) {
        const odak = [...ref.current.querySelectorAll('input, select, textarea, button, a[href]')].filter(x => !x.disabled);
        if (!odak.length) return;
        const [bas, son] = [odak[0], odak[odak.length - 1]];
        if (e.shiftKey && document.activeElement === bas) { e.preventDefault(); son.focus(); }
        else if (!e.shiftKey && document.activeElement === son) { e.preventDefault(); bas.focus(); }
      }
    };
    document.addEventListener('keydown', tus);
    return () => { document.removeEventListener('keydown', tus); onceki?.focus?.(); };
  }, [onKapat]);

  return (
    <div className="muh-perde muh" onMouseDown={(e) => { if (e.target === e.currentTarget) onKapat(); }}>
      <div className={`muh-panel${genis ? ' genis' : ''}`} role="dialog" aria-modal="true" aria-label={baslik} ref={ref}>
        <header>
          <h2>{baslik}</h2>
          <button className="muh-btn kucuk" onClick={onKapat} aria-label="Kapat">✕</button>
        </header>
        <div className="govde">{children}</div>
        {altBilgi && <footer>{altBilgi}</footer>}
      </div>
    </div>
  );
}

export function Alan({ etiket, children }) {
  return <label className="alan">{etiket}{children}</label>;
}

/** Cari adı önerileri için datalist */
export function CariListesi({ id, cariler }) {
  return (
    <datalist id={id}>
      {(cariler || []).map(c => <option key={c.ad} value={c.ad} />)}
    </datalist>
  );
}

/** Basit aylık çubuk grafik: gelir (tahsilat) ve gider (ödeme) */
export function AylikGrafik({ aylik }) {
  const enBuyuk = Math.max(1, ...aylik.flatMap(a => [Math.abs(a.tahsilat), Math.abs(a.odeme)]));
  return (
    <div>
      <div className="muh-grafik" role="img" aria-label="Aylık tahsilat ve ödeme grafiği">
        {aylik.map(a => (
          <div className="ay" key={a.ay} title={`${a.donem}\nTahsilat: ${tl(a.tahsilat)}\nÖdeme: ${tl(a.odeme)}`}>
            <div className="cubuklar">
              <div className="cubuk" style={{ height: `${(Math.max(0, a.tahsilat) / enBuyuk) * 100}%`, background: 'var(--alacak)' }} />
              <div className="cubuk" style={{ height: `${(Math.max(0, a.odeme) / enBuyuk) * 100}%`, background: 'var(--borc)' }} />
            </div>
            <span className="ad">{a.donem.slice(0, 3)}</span>
          </div>
        ))}
      </div>
      <div className="muh-lejant" style={{ marginTop: 8 }}>
        <span><i style={{ background: 'var(--alacak)' }} />Tahsilat (gelir)</span>
        <span><i style={{ background: 'var(--borc)' }} />Ödeme (gider)</span>
      </div>
    </div>
  );
}

/** Ekstre!K:P — aylık gelir & gider dağılımı tablosu */
export function AylikTablo({ aylik }) {
  const t = aylik.reduce((a, r) => ({
    fatura: a.fatura + r.fatura, tahsilat: a.tahsilat + r.tahsilat,
    gelen_fatura: a.gelen_fatura + r.gelen_fatura, odeme: a.odeme + r.odeme, net: a.net + r.net,
  }), { fatura: 0, tahsilat: 0, gelen_fatura: 0, odeme: 0, net: 0 });
  return (
    <div className="muh-tablo-kap">
      <table>
        <thead>
          <tr>
            <th>Dönem</th><th className="sayi">Fatura (Alacak)</th><th className="sayi">Tahsilat (Gelir)</th>
            <th className="sayi">Gelen Ft. (Borç)</th><th className="sayi">Ödeme (Gider)</th><th className="sayi">Aylık Net Fark</th>
          </tr>
        </thead>
        <tbody>
          {aylik.map(a => (
            <tr key={a.ay}>
              <td>{a.donem}</td>
              <td className="sayi">{tl(a.fatura)}</td><td className="sayi">{tl(a.tahsilat)}</td>
              <td className="sayi">{tl(a.gelen_fatura)}</td><td className="sayi">{tl(a.odeme)}</td>
              <td className="sayi"><Tutar n={a.net} renkli /></td>
            </tr>
          ))}
        </tbody>
        <tfoot>
          <tr>
            <td>TOPLAM</td>
            <td className="sayi">{tl(t.fatura)}</td><td className="sayi">{tl(t.tahsilat)}</td>
            <td className="sayi">{tl(t.gelen_fatura)}</td><td className="sayi">{tl(t.odeme)}</td>
            <td className="sayi"><Tutar n={t.net} renkli /></td>
          </tr>
        </tfoot>
      </table>
    </div>
  );
}
