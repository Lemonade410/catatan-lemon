/* Catatan Lemon: materi edukasi dibaca langsung dari Google Doc "Edukasi Pasien dan Keluarga".
   Doc harus bisa dibaca siapa pun yang punya link. Isi Doc diubah ke bentuk materi lama
   (frontmatter + markdown) supaya menu Edukasi dan halaman pasien tetap memakai pembaca yang sama.
   Salinan terakhir disimpan di perangkat, dipakai kalau Doc sedang tidak terbaca. */
(function () {
  'use strict';
  const DOC_ID = '1AyET84U41gIyqgeETsk2LInUGrrTgZJ8WKjZtTAw0Po';
  const URL_DOC = 'https://docs.google.com/document/d/' + DOC_ID + '/export?format=md';
  const KUNCI = 'edukasi.doc.v1';
  const BATAS_MS = 15000;
  const LABEL = { 'status kurasi': 'status', 'kode topik': 'kode', 'untuk': 'untuk', 'ringkasan': 'ringkas', 'kata kunci': 'kata' };

  // Rapikan markdown hasil ekspor Google Docs: tanda tebal di judul, garis miring pelindung, daftar dalam kutipan
  function rapikan(md) {
    return String(md || '').replace(/^\uFEFF/, '').replace(/\r\n?/g, '\n').split('\n').map(l => {
      l = l.replace(/\s+$/, '');
      l = l.replace(/^(>\s?)+(?=\s*(?:[*-]|\d+\\?\.)\s)/, '');          // "> * isi" jadi "* isi"
      const h = l.match(/^(#{1,6})\s+(.*)$/);
      if (h) l = h[1] + ' ' + h[2].replace(/^\*\*(.*)\*\*$/, '$1').trim();
      return l.replace(/\\([\\`*_{}\[\]()#+\-.!>|~])/g, '$1');
    }).join('\n');
  }
  const bersihMeta = v => v.replace(/\*\*/g, '').trim();

  // Ubah satu bagian Judul 1 menjadi materi { path, md } atau null kalau bukan topik
  function keMateri(judulH1, baris) {
    const m = judulH1.match(/^([^:]+):\s*(.+)$/);
    if (!m) return null;
    const kat = m[1].trim().toLowerCase(), judul = m[2].trim();
    const meta = {};
    let i = 0;
    for (; i < baris.length; i++) {
      const l = baris[i].trim();
      if (!l) continue;
      const k = l.replace(/\*\*/g, '').match(/^([A-Za-z ]+):\s*(.*)$/);
      const nama = k && LABEL[k[1].trim().toLowerCase()];
      if (!nama) break;
      meta[nama] = bersihMeta(k[2]);
    }
    const kode = ((meta.kode || '').match(/^[a-z0-9-]+/) || [''])[0];
    if (!kode) return null;
    const isi = [];
    for (const l of baris.slice(i)) {
      const h = l.match(/^(#{2,6})\s+(.*)$/);
      if (h) { isi.push('', (h[1].length <= 3 ? '##' : '###') + ' ' + h[2], ''); continue; }
      isi.push(l);
      // satu baris Doc = satu paragraf; baris daftar tetap rapat
      if (l.trim() && !/^\s*(?:[*-]|\d+\.)\s/.test(l)) isi.push('');
    }
    const satuBaris = v => String(v || '').replace(/[\r\n]+/g, ' ');
    const status = /^sudah/i.test(meta.status || '') ? 'kurasi' : 'draf';
    const md = '---\nid: ' + kode + '\njudul: ' + satuBaris(judul) + '\nkategori: ' + satuBaris(kat) +
      '\nuntuk: ' + satuBaris(meta.untuk) + '\nringkas: ' + satuBaris(meta.ringkas) + '\nkata: ' + satuBaris(meta.kata) +
      '\nstatus: ' + status + '\n---\n\n# ' + judul + '\n\n' + isi.join('\n').replace(/\n{3,}/g, '\n\n').trim() + '\n';
    return { path: kat + '/' + kode + '.md', md: md };
  }

  // Ekspor markdown Doc -> daftar materi
  function ubah(mdDoc) {
    const baris = rapikan(mdDoc).split('\n');
    const out = [], ada = {};
    let judul = null, buf = [];
    const tutup = () => {
      if (judul === null) return;
      const t = keMateri(judul, buf);
      if (t) { const id = t.path.split('/')[1].replace(/\.md$/, ''); if (!ada[id]) { ada[id] = 1; out.push(t); } }
    };
    for (const l of baris) {
      const h = l.match(/^#\s+(.*)$/);
      if (h) { tutup(); judul = h[1].trim(); buf = []; continue; }
      if (judul !== null) buf.push(l);
    }
    tutup();
    return out;
  }

  function simpanan() {
    try { const v = JSON.parse(localStorage.getItem(KUNCI) || 'null'); return v && typeof v.md === 'string' ? v : null; } catch (e) { return null; }
  }

  let janji = null;
  // muat() -> Promise<{ materi, dari: 'doc' | 'simpanan', waktu }>, gagal kalau Doc tak terbaca dan belum ada salinan
  function muat(paksa) {
    if (janji && !paksa) return janji;
    janji = (async () => {
      let alasan = '';
      try {
        const ctl = typeof AbortController === 'function' ? new AbortController() : null;
        const tm = setTimeout(() => ctl && ctl.abort(), BATAS_MS);
        let res;
        try { res = await fetch(URL_DOC, { cache: 'no-store', credentials: 'omit', redirect: 'follow', signal: ctl ? ctl.signal : undefined }); }
        finally { clearTimeout(tm); }
        if (!res.ok) throw new Error('HTTP ' + res.status);
        const md = await res.text();
        if (/^\s*</.test(md)) throw new Error('Doc belum dibuka untuk siapa pun yang punya link');
        const materi = ubah(md);
        if (!materi.length) throw new Error('Tidak ada topik yang terbaca dari Doc');
        const waktu = Date.now();
        try { localStorage.setItem(KUNCI, JSON.stringify({ t: waktu, md: md })); } catch (e) { /* penyimpanan penuh: abaikan */ }
        return { materi, dari: 'doc', waktu };
      } catch (err) {
        alasan = err && err.name === 'AbortError' ? 'Doc terlalu lama menjawab' : String((err && err.message) || err);
      }
      const lama = simpanan();
      if (lama) { const materi = ubah(lama.md); if (materi.length) return { materi, dari: 'simpanan', waktu: lama.t, alasan }; }
      janji = null;
      const e = new Error(alasan || 'Doc tidak terbaca'); e.alasan = alasan; throw e;
    })();
    return janji;
  }

  window.EduSumber = { DOC_ID: DOC_ID, URL_DOC: URL_DOC, muat: muat, ubah: ubah };
})();
