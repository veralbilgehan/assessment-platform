import { useState, useEffect } from 'react';
import { getMevzuat, tetikleMevzuat, sendMevzuatWhatsapp } from '../api/index.js';

const KURUMLAR = [
  { id: 'Resmi Gazete',    simge: '📜', renk: '#ec4899', aciklama: 'Kanun, Yönetmelik, CB Kararı, Tebliğ, Tüzük' },
  { id: 'KVKK',            simge: '🛡️', renk: '#3b82f6', aciklama: 'Kişisel Verileri Koruma Kurulu Karar & Duyuruları' },
  { id: 'BTK',             simge: '📡', renk: '#10b981', aciklama: 'Bilgi Teknolojileri ve İletişim Kurulu Kararları' },
  { id: 'EPDK',            simge: '⚡', renk: '#f59e0b', aciklama: 'Enerji Piyasası Düzenleme Kurumu Kararları' },
  { id: 'Rekabet Kurumu',  simge: '🤝', renk: '#8b5cf6', aciklama: 'Rekabet Kurulu Kararları ve Soruşturma İlanları' },
  { id: 'BDDK',            simge: '🏦', renk: '#06b6d4', aciklama: 'Bankacılık Düzenleme ve Denetleme Kurulu Duyuruları' },
  { id: 'Yargıtay',        simge: '⚖️', renk: '#f43f5e', aciklama: 'Yargıtay İçtihatları ve Emsal Karar Özetleri' }
];

export default function MevzuatTakip({ initialQuery, onClearQuery }) {
  // Today's date string in YYYY-MM-DD local format
  const getTodayStr = () => {
    const d = new Date();
    const tzOffset = d.getTimezoneOffset() * 60000;
    return new Date(d.getTime() - tzOffset).toISOString().split('T')[0];
  };

  const [date, setDate] = useState(getTodayStr());
  const [selectedSource, setSelectedSource] = useState('Hepsi');
  const [query, setQuery] = useState(initialQuery || '');
  const [items, setItems] = useState([]);
  const [loading, setLoading] = useState(false);
  const [triggering, setTriggering] = useState(false);
  
  // WhatsApp State
  const [phone, setPhone] = useState('');
  const [sendingWa, setSendingWa] = useState(false);
  const [waLog, setWaLog] = useState(null);
  
  // UI Expand state for cards
  const [expandedCard, setExpandedCard] = useState(null);

  // Sync initial query from top search bar
  useEffect(() => {
    if (initialQuery !== undefined) {
      setQuery(initialQuery);
    }
  }, [initialQuery]);

  // Fetch data
  const fetchData = async () => {
    setLoading(true);
    try {
      const params = {};
      if (query) {
        params.q = query;
      } else {
        params.tarih = date;
      }

      if (selectedSource && selectedSource !== 'Hepsi') {
        params.kaynak = selectedSource;
      }

      const res = await getMevzuat(params);
      setItems(res);
    } catch (err) {
      console.error('Mevzuat getirme hatası:', err);
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    fetchData();
  }, [date, selectedSource, query]);

  // Handle manual date trigger
  const handleTrigger = async () => {
    setTriggering(true);
    try {
      await tetikleMevzuat(date);
      await fetchData();
    } catch (err) {
      alert('Tarih tetikleme hatası: ' + err.message);
    } finally {
      setTriggering(false);
    }
  };

  // WhatsApp manual share URL
  const getWhatsAppShareUrl = () => {
    if (items.length === 0) return '#';
    
    // Group and format text
    let text = `📜 *MEVZUAT TAKİP BÜLTENİ - ${date.split('-').reverse().join('.')}*\n\n`;
    
    const grouped = {};
    items.forEach(item => {
      if (!grouped[item.kaynak]) grouped[item.kaynak] = [];
      grouped[item.kaynak].push(item);
    });

    Object.entries(grouped).forEach(([source, records]) => {
      text += `🏢 *${source.toUpperCase()}*\n`;
      records.forEach(rec => {
        text += `• *[${rec.kategori}]* ${rec.baslik}\n`;
        text += `  _Özet:_ ${rec.ozet}\n`;
        if (rec.detay_url) text += `  🔗 _Detay:_ ${rec.detay_url}\n`;
        text += `\n`;
      });
      text += `─────────────────────\n`;
    });
    
    text += `\n_Değerlendirme Sistemi tarafından hazırlanmıştır._`;
    return `https://api.whatsapp.com/send?text=${encodeURIComponent(text)}`;
  };

  // Trigger Simulated WhatsApp Send
  const handleWhatsAppSend = async () => {
    setSendingWa(true);
    setWaLog(null);
    try {
      const res = await sendMevzuatWhatsapp(date, phone);
      setWaLog({
        status: 'Sent (Simulated)',
        time: new Date().toLocaleTimeString(),
        payload: res.mesaj_metni,
        phone: res.telefon
      });
    } catch (err) {
      alert('WhatsApp gönderim simülasyonu hatası: ' + err.message);
    } finally {
      setSendingWa(false);
    }
  };

  return (
    <div style={{
      color: '#e2e8f0',
      fontFamily: 'system-ui, sans-serif',
      maxWidth: 1180,
      margin: '0 auto',
      animation: 'fadeIn 0.4s ease-out',
    }}>
      {/* ─── Premium Glassmorphic Header ────────────────── */}
      <div style={{
        background: 'linear-gradient(135deg, rgba(30, 41, 59, 0.75) 0%, rgba(15, 23, 42, 0.9) 100%)',
        backdropFilter: 'blur(16px)',
        border: '1px solid rgba(255, 255, 255, 0.08)',
        borderRadius: 16,
        padding: '2rem',
        marginBottom: '1.5rem',
        boxShadow: '0 8px 32px rgba(0, 0, 0, 0.37), inset 0 1px 1px rgba(255, 255, 255, 0.05)',
        position: 'relative',
        overflow: 'hidden',
      }}>
        {/* Glow Effects */}
        <div style={{
          position: 'absolute', top: -40, right: 100, width: 220, height: 220,
          background: 'radial-gradient(circle, rgba(99, 102, 241, 0.15) 0%, rgba(0,0,0,0) 70%)',
          pointerEvents: 'none'
        }} />
        <div style={{
          position: 'absolute', bottom: -50, left: 50, width: 250, height: 250,
          background: 'radial-gradient(circle, rgba(236, 72, 153, 0.08) 0%, rgba(0,0,0,0) 75%)',
          pointerEvents: 'none'
        }} />

        <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', flexWrap: 'wrap', gap: 20 }}>
          <div>
            <span style={{
              background: 'linear-gradient(90deg, #ec4899, #8b5cf6)',
              WebkitBackgroundClip: 'text',
              WebkitTextFillColor: 'transparent',
              fontSize: 12, fontWeight: 700, textTransform: 'uppercase', letterSpacing: '0.1em'
            }}>MEVZUAT & DÜZENLEYİCİ KURUM TAKİBİ</span>
            <h1 style={{ fontSize: '1.8rem', fontWeight: 800, color: '#f8fafc', margin: '4px 0 8px', textShadow: '0 2px 4px rgba(0,0,0,0.5)' }}>
              Mevzuat Takip Merkezi
            </h1>
            <p style={{ color: '#94a3b8', fontSize: 13.5, margin: 0, maxWidth: 650 }}>
              Resmi Gazete, KVKK, BTK, EPDK, Rekabet Kurumu, BDDK ve Yargıtay emsal kararlarını günlük olarak takip edin. Sabah 08:00'de otomatik özetlenir.
            </p>
          </div>

          {/* Manual Date Controller */}
          <div style={{
            background: 'rgba(255, 255, 255, 0.03)',
            border: '1px solid rgba(255, 255, 255, 0.06)',
            padding: '1rem',
            borderRadius: 12,
            display: 'flex',
            alignItems: 'center',
            gap: 12,
          }}>
            <div>
              <label style={{ fontSize: 11, color: '#94a3b8', display: 'block', marginBottom: 4, fontWeight: 600 }}>Tarih Seçin</label>
              <input
                type="date"
                value={date}
                onChange={(e) => {
                  setDate(e.target.value);
                  if (query) {
                    setQuery('');
                    if (onClearQuery) onClearQuery();
                  }
                }}
                style={{
                  background: 'rgba(15, 23, 42, 0.6)',
                  border: '1px solid rgba(255, 255, 255, 0.1)',
                  color: '#fff',
                  padding: '6px 10px',
                  borderRadius: 6,
                  fontSize: 13,
                  outline: 'none',
                }}
              />
            </div>
            <button
              onClick={handleTrigger}
              disabled={triggering}
              style={{
                marginTop: 18,
                padding: '8px 14px',
                background: triggering ? 'rgba(99, 102, 241, 0.4)' : 'linear-gradient(90deg, #6366f1, #4f46e5)',
                color: '#fff',
                fontWeight: 600,
                fontSize: 12.5,
                borderRadius: 8,
                border: 'none',
                cursor: triggering ? 'not-allowed' : 'pointer',
                display: 'flex',
                alignItems: 'center',
                gap: 6,
                boxShadow: '0 4px 12px rgba(99, 102, 241, 0.25)',
                transition: 'all 0.2s',
              }}
            >
              {triggering ? 'Toplanıyor...' : '🔄 Güncelle / Tetikle'}
            </button>
          </div>
        </div>
      </div>

      {/* ─── Search Alert / Filter Info ──────────────────── */}
      {query && (
        <div style={{
          background: 'rgba(99, 102, 241, 0.12)',
          border: '1px solid rgba(99, 102, 241, 0.2)',
          padding: '0.85rem 1.25rem',
          borderRadius: 10,
          marginBottom: '1.25rem',
          display: 'flex',
          justifyContent: 'space-between',
          alignItems: 'center',
          animation: 'slideUp 0.2s ease-out',
        }}>
          <div style={{ fontSize: 13 }}>
            🔍 <strong>"{query}"</strong> anahtar kelimesi ile yapılan global arama sonuçları gösteriliyor.
          </div>
          <button
            onClick={() => {
              setQuery('');
              if (onClearQuery) onClearQuery();
            }}
            style={{
              background: 'rgba(255, 255, 255, 0.08)',
              color: '#fff',
              border: 'none',
              padding: '4px 10px',
              borderRadius: 6,
              fontSize: 11.5,
              fontWeight: 600,
              cursor: 'pointer',
              transition: 'background 0.1s',
            }}
          >
            Temizle (Tarihe Dön)
          </button>
        </div>
      )}

      {/* ─── Quick Source Filters ────────────────────────── */}
      <div style={{
        display: 'flex',
        gap: 8,
        overflowX: 'auto',
        paddingBottom: 10,
        marginBottom: '1.25rem',
        scrollbarWidth: 'none',
      }}>
        <button
          onClick={() => setSelectedSource('Hepsi')}
          style={{
            padding: '6px 14px',
            background: selectedSource === 'Hepsi' ? '#6366f1' : 'rgba(255, 255, 255, 0.04)',
            border: `1px solid ${selectedSource === 'Hepsi' ? '#6366f1' : 'rgba(255, 255, 255, 0.08)'}`,
            color: '#fff',
            borderRadius: 20,
            fontSize: 12.5,
            fontWeight: 600,
            whiteSpace: 'nowrap',
            cursor: 'pointer',
            transition: 'all 0.15s',
          }}
        >
          🌐 Tümü ({items.length})
        </button>

        {KURUMLAR.map(kurum => {
          const count = items.filter(i => i.kaynak === kurum.id).length;
          const isSelected = selectedSource === kurum.id;
          return (
            <button
              key={kurum.id}
              onClick={() => setSelectedSource(kurum.id)}
              style={{
                padding: '6px 14px',
                background: isSelected ? kurum.renk : 'rgba(255, 255, 255, 0.04)',
                border: `1px solid ${isSelected ? kurum.renk : 'rgba(255, 255, 255, 0.08)'}`,
                color: '#fff',
                borderRadius: 20,
                fontSize: 12.5,
                fontWeight: 600,
                whiteSpace: 'nowrap',
                cursor: 'pointer',
                display: 'flex',
                alignItems: 'center',
                gap: 6,
                transition: 'all 0.15s',
              }}
            >
              <span>{kurum.simge}</span>
              <span>{kurum.id}</span>
              <span style={{
                background: 'rgba(0,0,0,0.2)',
                padding: '1px 5px',
                borderRadius: 10,
                fontSize: 10
              }}>{count}</span>
            </button>
          );
        })}
      </div>

      {/* ─── Grid: Records & WhatsApp ─────────────────────── */}
      <div style={{ display: 'grid', gridTemplateColumns: '1fr 320px', gap: 20, alignItems: 'start' }}>
        
        {/* Left Side: Summary Cards */}
        <div>
          {loading ? (
            <div style={{
              background: 'rgba(30, 41, 59, 0.4)',
              border: '1px solid rgba(255, 255, 255, 0.05)',
              borderRadius: 12,
              padding: '4rem 2rem',
              textAlign: 'center',
            }}>
              <div style={{
                width: 32, height: 32, border: '3px solid rgba(255, 255, 255, 0.1)',
                borderTopColor: '#6366f1', borderRadius: '50%',
                animation: 'spin 1s linear infinite', margin: '0 auto 1rem'
              }} />
              <div style={{ fontSize: 14, color: '#94a3b8' }}>Mevzuat verileri yükleniyor...</div>
            </div>
          ) : items.length === 0 ? (
            <div style={{
              background: 'rgba(30, 41, 59, 0.4)',
              border: '1px solid rgba(255, 255, 255, 0.05)',
              borderRadius: 12,
              padding: '4rem 2rem',
              textAlign: 'center',
            }}>
              <div style={{ fontSize: 36, marginBottom: '0.5rem' }}>📭</div>
              <h3 style={{ fontSize: 15, fontWeight: 700, margin: '0 0 4px', color: '#f8fafc' }}>
                Kayıt Bulunamadı
              </h3>
              <p style={{ fontSize: 13, color: '#94a3b8', margin: '0 0 1.25rem' }}>
                Seçilen filtrelerde veya belirtilen tarihte ({date.split('-').reverse().join('.')}) sistemde kayıtlı mevzuat bulunmuyor.
              </p>
              <button
                onClick={handleTrigger}
                style={{
                  padding: '8px 16px',
                  background: 'rgba(99, 102, 241, 0.15)',
                  border: '1px solid rgba(99, 102, 241, 0.3)',
                  color: '#818cf8',
                  fontSize: 12.5,
                  fontWeight: 600,
                  borderRadius: 8,
                  cursor: 'pointer',
                  transition: 'all 0.15s',
                }}
                onMouseEnter={e => { e.currentTarget.style.background = 'rgba(99, 102, 241, 0.25)' }}
                onMouseLeave={e => { e.currentTarget.style.background = 'rgba(99, 102, 241, 0.15)' }}
              >
                Yapay Zeka ile Verileri Simüle Et / Topla
              </button>
            </div>
          ) : (
            <div style={{ display: 'flex', flexDirection: 'column', gap: 12 }}>
              {items.map(item => {
                const kurumInfo = KURUMLAR.find(k => k.id === item.kaynak) || { simge: '📌', renk: '#94a3b8' };
                const isExpanded = expandedCard === item.id;
                return (
                  <div
                    key={item.id}
                    style={{
                      background: 'rgba(30, 41, 59, 0.55)',
                      border: `1px solid ${isExpanded ? kurumInfo.renk + '44' : 'rgba(255, 255, 255, 0.05)'}`,
                      borderRadius: 12,
                      padding: '1.25rem',
                      boxShadow: isExpanded ? `0 4px 20px ${kurumInfo.renk}11` : 'none',
                      transition: 'all 0.2s ease-in-out',
                      cursor: 'pointer',
                    }}
                    onClick={() => setExpandedCard(isExpanded ? null : item.id)}
                  >
                    {/* Header info */}
                    <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'flex-start', gap: 10 }}>
                      <div style={{ display: 'flex', gap: 10, alignItems: 'center' }}>
                        <span style={{ fontSize: 20 }}>{kurumInfo.simge}</span>
                        <div>
                          <div style={{ display: 'flex', alignItems: 'center', gap: 8 }}>
                            <span style={{ fontSize: 13, fontWeight: 700, color: '#f8fafc' }}>{item.kaynak}</span>
                            <span style={{
                              fontSize: 10,
                              fontWeight: 700,
                              background: kurumInfo.renk + '1b',
                              color: kurumInfo.renk,
                              padding: '2px 6px',
                              borderRadius: 4,
                              border: `1px solid ${kurumInfo.renk}33`
                            }}>{item.kategori}</span>
                          </div>
                          {item.tarih && (
                            <span style={{ fontSize: 10.5, color: '#64748b' }}>
                              Yayın: {item.tarih.split('-').reverse().join('.')}
                            </span>
                          )}
                        </div>
                      </div>
                      
                      <span style={{ fontSize: 12, color: '#64748b', transform: isExpanded ? 'rotate(90deg)' : 'none', transition: 'transform 0.15s' }}>▶</span>
                    </div>

                    <h3 style={{
                      fontSize: 14.5,
                      fontWeight: 700,
                      color: isExpanded ? '#fff' : '#e2e8f0',
                      margin: '10px 0 6px',
                      lineHeight: 1.4,
                    }}>
                      {item.baslik}
                    </h3>

                    {/* Summary (collapsible) */}
                    <div style={{
                      maxHeight: isExpanded ? '400px' : '36px',
                      overflow: 'hidden',
                      transition: 'max-height 0.3s cubic-bezier(0, 1, 0, 1)',
                    }}>
                      <p style={{
                        fontSize: 12.5,
                        color: isExpanded ? '#cbd5e1' : '#94a3b8',
                        margin: '6px 0 0',
                        lineHeight: 1.6,
                      }}>
                        {item.ozet}
                      </p>
                    </div>

                    {isExpanded && item.detay_url && (
                      <div style={{ marginTop: 14, paddingTop: 10, borderTop: '1px solid rgba(255, 255, 255, 0.05)', display: 'flex', justifyContent: 'flex-end' }}>
                        <a
                          href={item.detay_url}
                          target="_blank"
                          rel="noopener noreferrer"
                          onClick={(e) => e.stopPropagation()} // prevent collapsing card
                          style={{
                            fontSize: 11.5,
                            fontWeight: 600,
                            color: kurumInfo.renk,
                            textDecoration: 'none',
                            display: 'flex',
                            alignItems: 'center',
                            gap: 4,
                          }}
                        >
                          Kurum Sayfasında İncele ↗
                        </a>
                      </div>
                    )}
                  </div>
                );
              })}
            </div>
          )}
        </div>

        {/* Right Side: WhatsApp & Calendar Control Room */}
        <div style={{ display: 'flex', flexDirection: 'column', gap: 20 }}>
          
          {/* WhatsApp Control Panel */}
          <div style={{
            background: 'linear-gradient(135deg, rgba(30, 41, 59, 0.8) 0%, rgba(15, 23, 42, 0.95) 100%)',
            border: '1px solid rgba(255, 255, 255, 0.06)',
            borderRadius: 14,
            padding: '1.25rem',
            boxShadow: '0 4px 20px rgba(0,0,0,0.2)'
          }}>
            <h3 style={{ fontSize: 14, fontWeight: 700, margin: '0 0 10px', color: '#f8fafc', display: 'flex', alignItems: 'center', gap: 6 }}>
              🟢 WhatsApp Paylaşım Merkezi
            </h3>
            <p style={{ fontSize: 11.5, color: '#94a3b8', margin: '0 0 12px', lineHeight: 1.5 }}>
              Günlük mevzuat özetlerini WhatsApp Web üzerinden hızlıca paylaşabilir veya telefon numaranıza bülten tetikleyebilirsiniz.
            </p>

            {/* Free Web Link Button */}
            <a
              href={getWhatsAppShareUrl()}
              target="_blank"
              rel="noopener noreferrer"
              disabled={items.length === 0}
              style={{
                width: '100%',
                boxSizing: 'border-box',
                padding: '10px',
                background: items.length === 0 ? 'rgba(255,255,255,0.05)' : '#25d366',
                color: items.length === 0 ? '#64748b' : '#fff',
                textDecoration: 'none',
                textAlign: 'center',
                fontWeight: 700,
                fontSize: 13,
                borderRadius: 8,
                cursor: items.length === 0 ? 'not-allowed' : 'pointer',
                display: 'block',
                boxShadow: items.length === 0 ? 'none' : '0 4px 14px rgba(37, 211, 102, 0.25)',
                transition: 'all 0.15s',
                marginBottom: 16,
              }}
            >
              💬 WhatsApp Web ile Paylaş
            </a>

            <div style={{ borderTop: '1px solid rgba(255,255,255,0.06)', paddingTop: 14 }}>
              <label style={{ fontSize: 11, color: '#94a3b8', fontWeight: 600, display: 'block', marginBottom: 4 }}>
                Telefon Numarası
              </label>
              <div style={{ display: 'flex', gap: 6, marginBottom: 8 }}>
                <input
                  type="text"
                  value={phone}
                  onChange={e => setPhone(e.target.value)}
                  placeholder="+90555..."
                  style={{
                    flex: 1,
                    background: 'rgba(15, 23, 42, 0.6)',
                    border: '1px solid rgba(255, 255, 255, 0.1)',
                    color: '#fff',
                    padding: '6px 8px',
                    borderRadius: 6,
                    fontSize: 12.5,
                    outline: 'none',
                  }}
                />
                <button
                  onClick={handleWhatsAppSend}
                  disabled={sendingWa || items.length === 0}
                  style={{
                    padding: '6px 12px',
                    background: sendingWa || items.length === 0 ? 'rgba(99,102,241,0.2)' : '#6366f1',
                    color: '#fff',
                    border: 'none',
                    borderRadius: 6,
                    fontSize: 12,
                    fontWeight: 600,
                    cursor: sendingWa || items.length === 0 ? 'not-allowed' : 'pointer',
                    transition: 'all 0.15s',
                  }}
                >
                  {sendingWa ? 'Gönderiliyor...' : 'Tetikle'}
                </button>
              </div>
              <span style={{ fontSize: 10, color: '#64748b' }}>Örnek format: +905051234567</span>
            </div>
          </div>

          {/* Simulated WhatsApp Phone Frame */}
          {waLog && (
            <div style={{
              background: '#0b141a', // WhatsApp dark background
              border: '4px solid #334155',
              borderRadius: 24,
              padding: '12px 10px',
              boxShadow: '0 10px 25px rgba(0,0,0,0.5)',
              position: 'relative',
              animation: 'fadeIn 0.3s ease-out',
            }}>
              {/* Speaker / Camera mock */}
              <div style={{
                position: 'absolute', top: 4, left: '50%', transform: 'translateX(-50%)',
                width: 50, height: 6, background: '#334155', borderRadius: 3
              }} />

              {/* Phone Header */}
              <div style={{
                display: 'flex', alignItems: 'center', gap: 6,
                padding: '6px 4px 10px', borderBottom: '1px solid #222d32',
                marginTop: 4,
              }}>
                <div style={{ width: 8, height: 8, borderRadius: '50%', background: '#25d366' }} />
                <span style={{ fontSize: 11, fontWeight: 700, color: '#f8fafc' }}>
                  Değerlendirme Asistanı
                </span>
                <span style={{ fontSize: 9, color: '#8696a0', marginLeft: 'auto' }}>
                  {waLog.time}
                </span>
              </div>

              {/* Message Area */}
              <div style={{
                maxHeight: 250, overflowY: 'auto',
                padding: '10px 4px',
                backgroundImage: 'radial-gradient(#1c262b 1px, transparent 0)',
                backgroundSize: '12px 12px',
                minHeight: 120,
              }}>
                {/* Chat Bubble */}
                <div style={{
                  background: '#005c4b', // WhatsApp green bubble
                  color: '#e9edef',
                  padding: '8px 10px',
                  borderRadius: '8px 8px 0px 8px',
                  fontSize: 11,
                  lineHeight: 1.5,
                  maxWidth: '90%',
                  marginLeft: 'auto',
                  wordBreak: 'break-word',
                  boxShadow: '0 1px 1px rgba(0,0,0,0.2)',
                }}>
                  {/* Convert markdown star/bold to html tags for preview */}
                  <div style={{ whiteSpace: 'pre-wrap' }}>
                    {waLog.payload
                      .replace(/\*(.*?)\*/g, '<strong>$1</strong>')
                      .replace(/_(.*?)_/g, '<em>$1</em>')}
                  </div>
                  <div style={{ display: 'flex', justifyContent: 'flex-end', fontSize: 9, color: '#a6d9cc', marginTop: 4 }}>
                    ✔✔ {waLog.time}
                  </div>
                </div>
              </div>

              <div style={{
                fontSize: 10, color: '#8696a0', textAlign: 'center',
                padding: '8px 4px 0', borderTop: '1px solid #222d32',
              }}>
                Simülasyon Aktif: Alıcı {waLog.phone}
              </div>
            </div>
          )}
        </div>
      </div>
    </div>
  );
}
