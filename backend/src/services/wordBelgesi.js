/**
 * Word (.docx) belge yazıcı — dış bağımlılık olmadan WordprocessingML üretir.
 * Başlıklar Word'ün yerleşik "Heading 1–3" stillerini kullanır (gezinti bölmesinde görünür).
 *
 *   const b = new WordBelgesi({ baslik, ustBilgi, altBilgi });
 *   b.baslik('1. Özet'); b.paragraf('Metin'); b.paragraf([{ metin: 'kalın', kalin: true }, ' düz']);
 *   b.madde('…'); b.tablo({ basliklar, satirlar, genislikler, hizalar, toplamSatiri }); b.sayfaSonu();
 *   const buf = b.buffer();
 */
const { zipYaz } = require('./zip');

const SAYFA_GENISLIK = 9638;   // A4 (11906) − 2 × 2 cm kenar boşluğu, twip
const LACIVERT = '1F3864';
const GRI = '595959';

const kacis = (s) => String(s ?? '')
  .replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;')
  // XML 1.0'da geçersiz denetim karakterleri
  // eslint-disable-next-line no-control-regex
  .replace(/[\u0000-\u0008\u000B\u000C\u000E-\u001F]/g, '');

/** Metin parçası → <w:r>. parca: string | { metin, kalin, italik, renk, boyut (pt) } */
function run(parca, varsayilan = {}) {
  const p = typeof parca === 'string' ? { metin: parca } : parca;
  const o = { ...varsayilan, ...p };
  const rPr = [
    o.kalin ? '<w:b/><w:bCs/>' : '',
    o.italik ? '<w:i/><w:iCs/>' : '',
    o.renk ? `<w:color w:val="${o.renk}"/>` : '',
    o.boyut ? `<w:sz w:val="${Math.round(o.boyut * 2)}"/><w:szCs w:val="${Math.round(o.boyut * 2)}"/>` : '',
  ].join('');
  const satirlar = String(o.metin ?? '').split('\n');
  return satirlar.map((s, i) =>
    `<w:r>${rPr ? `<w:rPr>${rPr}</w:rPr>` : ''}${i ? '<w:br/>' : ''}<w:t xml:space="preserve">${kacis(s)}</w:t></w:r>`).join('');
}
const runlar = (parcalar, varsayilan) => (Array.isArray(parcalar) ? parcalar : [parcalar]).map(p => run(p, varsayilan)).join('');

function pPr({ stil, hizala, oncesi, sonrasi, sol, asili, birlikte, sayfaOncesi } = {}) {
  const ic = [
    stil ? `<w:pStyle w:val="${stil}"/>` : '',
    birlikte ? '<w:keepNext/>' : '',
    sayfaOncesi ? '<w:pageBreakBefore/>' : '',
    oncesi !== undefined || sonrasi !== undefined
      ? `<w:spacing${oncesi !== undefined ? ` w:before="${oncesi}"` : ''}${sonrasi !== undefined ? ` w:after="${sonrasi}"` : ''}/>` : '',
    sol !== undefined ? `<w:ind w:left="${sol}"${asili ? ` w:hanging="${asili}"` : ''}/>` : '',
    hizala ? `<w:jc w:val="${{ sol: 'left', sag: 'right', orta: 'center', iki: 'both' }[hizala] || hizala}"/>` : '',
  ].join('');
  return ic ? `<w:pPr>${ic}</w:pPr>` : '';
}

class WordBelgesi {
  /** @param o { baslik, ustBilgi, altBilgi } — üst/alt bilgi kapaktan sonraki sayfalarda görünür */
  constructor(o = {}) {
    this.o = o;
    this.govde = [];
  }

  ham(xml) { this.govde.push(xml); return this; }

  baslik(metin, seviye = 1, o = {}) {
    return this.ham(`<w:p>${pPr({ stil: `Heading${seviye}`, sayfaOncesi: o.yeniSayfa })}${run(metin)}</w:p>`);
  }

  paragraf(parcalar, o = {}) {
    return this.ham(`<w:p>${pPr({ hizala: o.hizala ?? 'iki', stil: o.stil, oncesi: o.oncesi, sonrasi: o.sonrasi, birlikte: o.birlikte })}${runlar(parcalar, o.yazi)}</w:p>`);
  }

  not(parcalar) { return this.paragraf(parcalar, { stil: 'Not', hizala: 'sol' }); }

  madde(parcalar, seviye = 0) {
    const sol = 360 + seviye * 360;
    return this.ham(`<w:p>${pPr({ stil: 'Madde', sol, asili: 240, hizala: 'iki' })}${run('• ')}${runlar(parcalar)}</w:p>`);
  }

  bosluk(twip = 120) { return this.ham(`<w:p>${pPr({ oncesi: 0, sonrasi: twip })}</w:p>`); }

  sayfaSonu() { return this.ham('<w:p><w:r><w:br w:type="page"/></w:r></w:p>'); }

  /** Açık zeminli tek hücreli vurgu kutusu */
  vurgu(paragraflar, o = {}) {
    const zemin = o.zemin || 'EEF2F9', kenar = o.kenar || LACIVERT;
    const ic = (Array.isArray(paragraflar) ? paragraflar : [paragraflar])
      .map(p => `<w:p>${pPr({ hizala: 'sol', oncesi: 40, sonrasi: 40 })}${runlar(p)}</w:p>`).join('');
    return this.ham(`<w:tbl><w:tblPr><w:tblW w:w="5000" w:type="pct"/>
      <w:tblBorders><w:left w:val="single" w:sz="24" w:space="0" w:color="${kenar}"/></w:tblBorders>
      <w:tblLayout w:type="fixed"/><w:tblCellMar><w:top w:w="100" w:type="dxa"/><w:left w:w="180" w:type="dxa"/><w:bottom w:w="100" w:type="dxa"/><w:right w:w="180" w:type="dxa"/></w:tblCellMar></w:tblPr>
      <w:tblGrid><w:gridCol w:w="${SAYFA_GENISLIK}"/></w:tblGrid>
      <w:tr><w:trPr><w:cantSplit/></w:trPr><w:tc><w:tcPr><w:tcW w:w="${SAYFA_GENISLIK}" w:type="dxa"/><w:shd w:val="clear" w:color="auto" w:fill="${zemin}"/></w:tcPr>${ic}</w:tc></w:tr></w:tbl>`)
      .bosluk(60);
  }

  /**
   * @param t.basliklar   ['Ad', 'Tutar']
   * @param t.satirlar    [[hücre, …]] — hücre: string | number | { metin, kalin }
   * @param t.genislikler göreli ağırlıklar (ör. [3, 1])
   * @param t.hizalar     ['sol', 'sag', …] (varsayılan: sayı → sağ)
   * @param t.toplamSatiri son satır kalın ve gri zeminli
   * @param t.baslikYazi  tablo başlığı (tablonun üstünde, kalın)
   */
  tablo(t) {
    const n = t.basliklar.length;
    const agirlik = t.genislikler || Array(n).fill(1);
    const top = agirlik.reduce((a, b) => a + b, 0);
    const gen = agirlik.map(a => Math.floor(SAYFA_GENISLIK * a / top));
    const hiza = (i, v) => t.hizalar?.[i] || (typeof v === 'number' ? 'sag' : 'sol');
    const hucre = (v, i, { baslikMi, toplamMi }) => {
      const p = v !== null && typeof v === 'object' && !Array.isArray(v) ? v : { metin: v };
      const metin = p.metin === null || p.metin === undefined ? '' : String(p.metin);
      const zemin = baslikMi ? LACIVERT : toplamMi ? 'E7E6E6' : p.zemin || null;
      return `<w:tc><w:tcPr><w:tcW w:w="${gen[i]}" w:type="dxa"/>${zemin ? `<w:shd w:val="clear" w:color="auto" w:fill="${zemin}"/>` : ''}<w:vAlign w:val="center"/></w:tcPr>`
        + `<w:p>${pPr({ stil: 'TabloMetni', hizala: baslikMi ? (t.hizalar?.[i] || 'sol') : hiza(i, p.metin) })}`
        + run({ metin, kalin: baslikMi || toplamMi || p.kalin, renk: baslikMi ? 'FFFFFF' : p.renk })
        + '</w:p></w:tc>';
    };
    if (t.baslikYazi) this.paragraf([{ metin: t.baslikYazi, kalin: true }], { hizala: 'sol', birlikte: true, oncesi: 120, sonrasi: 60 });
    const satirlar = [
      `<w:tr><w:trPr><w:cantSplit/><w:tblHeader/></w:trPr>${t.basliklar.map((b, i) => hucre(b, i, { baslikMi: true })).join('')}</w:tr>`,
      ...t.satirlar.map((s, ri) => {
        const toplamMi = t.toplamSatiri && ri === t.satirlar.length - 1;
        return `<w:tr><w:trPr><w:cantSplit/></w:trPr>${s.map((v, i) => hucre(v, i, { toplamMi })).join('')}</w:tr>`;
      }),
    ];
    const kenar = (ad) => `<w:${ad} w:val="single" w:sz="4" w:space="0" w:color="BFBFBF"/>`;
    this.ham(`<w:tbl><w:tblPr><w:tblW w:w="5000" w:type="pct"/>
      <w:tblBorders>${['top', 'left', 'bottom', 'right', 'insideH', 'insideV'].map(kenar).join('')}</w:tblBorders>
      <w:tblLayout w:type="fixed"/><w:tblCellMar><w:top w:w="30" w:type="dxa"/><w:left w:w="70" w:type="dxa"/><w:bottom w:w="30" w:type="dxa"/><w:right w:w="70" w:type="dxa"/></w:tblCellMar></w:tblPr>
      <w:tblGrid>${gen.map(g => `<w:gridCol w:w="${g}"/>`).join('')}</w:tblGrid>${satirlar.join('')}</w:tbl>`);
    if (t.dipnot) this.not(t.dipnot);
    else this.bosluk(80);
    return this;
  }

  buffer() {
    const W = 'xmlns:w="http://schemas.openxmlformats.org/wordprocessingml/2006/main" xmlns:r="http://schemas.openxmlformats.org/officeDocument/2006/relationships"';
    const bas = '<?xml version="1.0" encoding="UTF-8" standalone="yes"?>\n';
    const alanRun = (kod) => `<w:fldSimple w:instr=" ${kod} "><w:r><w:t>1</w:t></w:r></w:fldSimple>`;

    const belge = `${bas}<w:document ${W}><w:body>${this.govde.join('')}
      <w:sectPr><w:headerReference w:type="default" r:id="rIdUst"/><w:footerReference w:type="default" r:id="rIdAlt"/>
      <w:pgSz w:w="11906" w:h="16838"/><w:pgMar w:top="1134" w:right="1134" w:bottom="1134" w:left="1134" w:header="567" w:footer="567" w:gutter="0"/>
      <w:titlePg/></w:sectPr></w:body></w:document>`;

    const ust = `${bas}<w:hdr ${W}><w:p>${pPr({ stil: 'UstBilgi', hizala: 'sag' })}${run({ metin: this.o.ustBilgi || '', renk: GRI })}</w:p></w:hdr>`;
    const alt = `${bas}<w:ftr ${W}><w:p>${pPr({ stil: 'UstBilgi', hizala: 'orta' })}${run({ metin: `${this.o.altBilgi ? this.o.altBilgi + ' · ' : ''}Sayfa `, renk: GRI })}${alanRun('PAGE')}${run({ metin: ' / ', renk: GRI })}${alanRun('NUMPAGES')}</w:p></w:ftr>`;

    const stil = (id, ad, ozellik, temel = 'Normal', ek = '') =>
      `<w:style w:type="paragraph" w:styleId="${id}"><w:name w:val="${ad}"/><w:basedOn w:val="${temel}"/><w:next w:val="Normal"/>${ek}<w:qFormat/>${ozellik}</w:style>`;
    const stiller = `${bas}<w:styles ${W}>
      <w:docDefaults><w:rPrDefault><w:rPr><w:rFonts w:ascii="Calibri" w:hAnsi="Calibri" w:eastAsia="Calibri" w:cs="Calibri"/>
        <w:sz w:val="21"/><w:szCs w:val="21"/><w:lang w:val="tr-TR" w:eastAsia="tr-TR" w:bidi="ar-SA"/></w:rPr></w:rPrDefault>
        <w:pPrDefault><w:pPr><w:spacing w:after="120" w:line="276" w:lineRule="auto"/></w:pPr></w:pPrDefault></w:docDefaults>
      <w:style w:type="paragraph" w:default="1" w:styleId="Normal"><w:name w:val="Normal"/><w:qFormat/></w:style>
      ${stil('Title', 'Title', `<w:pPr><w:spacing w:before="0" w:after="200"/></w:pPr><w:rPr><w:b/><w:color w:val="${LACIVERT}"/><w:sz w:val="52"/><w:szCs w:val="52"/></w:rPr>`)}
      ${stil('Subtitle', 'Subtitle', `<w:pPr><w:spacing w:after="120"/></w:pPr><w:rPr><w:color w:val="${GRI}"/><w:sz w:val="28"/><w:szCs w:val="28"/></w:rPr>`)}
      ${stil('Heading1', 'heading 1', `<w:pPr><w:keepNext/><w:keepLines/><w:pBdr><w:bottom w:val="single" w:sz="6" w:space="2" w:color="${LACIVERT}"/></w:pBdr><w:spacing w:before="360" w:after="160"/><w:outlineLvl w:val="0"/></w:pPr><w:rPr><w:b/><w:bCs/><w:color w:val="${LACIVERT}"/><w:sz w:val="32"/><w:szCs w:val="32"/></w:rPr>`)}
      ${stil('Heading2', 'heading 2', `<w:pPr><w:keepNext/><w:keepLines/><w:spacing w:before="240" w:after="100"/><w:outlineLvl w:val="1"/></w:pPr><w:rPr><w:b/><w:bCs/><w:color w:val="${LACIVERT}"/><w:sz w:val="26"/><w:szCs w:val="26"/></w:rPr>`)}
      ${stil('Heading3', 'heading 3', '<w:pPr><w:keepNext/><w:keepLines/><w:spacing w:before="180" w:after="80"/><w:outlineLvl w:val="2"/></w:pPr><w:rPr><w:b/><w:bCs/><w:sz w:val="22"/><w:szCs w:val="22"/></w:rPr>')}
      ${stil('Madde', 'Madde', '<w:pPr><w:spacing w:after="60"/></w:pPr>')}
      ${stil('Not', 'Not', `<w:pPr><w:spacing w:before="40" w:after="160"/></w:pPr><w:rPr><w:i/><w:color w:val="${GRI}"/><w:sz w:val="17"/><w:szCs w:val="17"/></w:rPr>`)}
      ${stil('TabloMetni', 'Tablo Metni', '<w:pPr><w:spacing w:before="0" w:after="0" w:line="240" w:lineRule="auto"/></w:pPr><w:rPr><w:sz w:val="17"/><w:szCs w:val="17"/></w:rPr>')}
      ${stil('UstBilgi', 'Üst Bilgi', '<w:pPr><w:spacing w:after="0"/></w:pPr><w:rPr><w:sz w:val="16"/><w:szCs w:val="16"/></w:rPr>')}
      </w:styles>`;

    const ayarlar = `${bas}<w:settings ${W}><w:defaultTabStop w:val="708"/><w:characterSpacingControl w:val="doNotCompress"/>
      <w:compat><w:compatSetting w:name="compatibilityMode" w:uri="http://schemas.microsoft.com/office/word" w:val="15"/></w:compat></w:settings>`;

    const simdi = new Date().toISOString().replace(/\.\d+Z$/, 'Z');
    const cekirdek = `${bas}<cp:coreProperties xmlns:cp="http://schemas.openxmlformats.org/package/2006/metadata/core-properties" xmlns:dc="http://purl.org/dc/elements/1.1/" xmlns:dcterms="http://purl.org/dc/terms/" xmlns:xsi="http://www.w3.org/2001/XMLSchema-instance">
      <dc:title>${kacis(this.o.baslik || '')}</dc:title><dc:language>tr-TR</dc:language>
      <dcterms:created xsi:type="dcterms:W3CDTF">${simdi}</dcterms:created><dcterms:modified xsi:type="dcterms:W3CDTF">${simdi}</dcterms:modified></cp:coreProperties>`;

    const R = 'http://schemas.openxmlformats.org/officeDocument/2006/relationships';
    return zipYaz([
      { ad: '[Content_Types].xml', veri: `${bas}<Types xmlns="http://schemas.openxmlformats.org/package/2006/content-types">
        <Default Extension="rels" ContentType="application/vnd.openxmlformats-package.relationships+xml"/>
        <Default Extension="xml" ContentType="application/xml"/>
        <Override PartName="/word/document.xml" ContentType="application/vnd.openxmlformats-officedocument.wordprocessingml.document.main+xml"/>
        <Override PartName="/word/styles.xml" ContentType="application/vnd.openxmlformats-officedocument.wordprocessingml.styles+xml"/>
        <Override PartName="/word/settings.xml" ContentType="application/vnd.openxmlformats-officedocument.wordprocessingml.settings+xml"/>
        <Override PartName="/word/header1.xml" ContentType="application/vnd.openxmlformats-officedocument.wordprocessingml.header+xml"/>
        <Override PartName="/word/footer1.xml" ContentType="application/vnd.openxmlformats-officedocument.wordprocessingml.footer+xml"/>
        <Override PartName="/docProps/core.xml" ContentType="application/vnd.openxmlformats-package.core-properties+xml"/></Types>` },
      { ad: '_rels/.rels', veri: `${bas}<Relationships xmlns="http://schemas.openxmlformats.org/package/2006/relationships">
        <Relationship Id="rId1" Type="${R}/officeDocument" Target="word/document.xml"/>
        <Relationship Id="rId2" Type="http://schemas.openxmlformats.org/package/2006/relationships/metadata/core-properties" Target="docProps/core.xml"/></Relationships>` },
      { ad: 'word/_rels/document.xml.rels', veri: `${bas}<Relationships xmlns="http://schemas.openxmlformats.org/package/2006/relationships">
        <Relationship Id="rIdStil" Type="${R}/styles" Target="styles.xml"/>
        <Relationship Id="rIdAyar" Type="${R}/settings" Target="settings.xml"/>
        <Relationship Id="rIdUst" Type="${R}/header" Target="header1.xml"/>
        <Relationship Id="rIdAlt" Type="${R}/footer" Target="footer1.xml"/></Relationships>` },
      { ad: 'word/document.xml', veri: belge },
      { ad: 'word/styles.xml', veri: stiller },
      { ad: 'word/settings.xml', veri: ayarlar },
      { ad: 'word/header1.xml', veri: ust },
      { ad: 'word/footer1.xml', veri: alt },
      { ad: 'docProps/core.xml', veri: cekirdek },
    ]);
  }
}

module.exports = { WordBelgesi };
