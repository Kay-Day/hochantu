// API lưu danh sách chữ vào Vercel Blob (file lessons.json)
//   GET  /api/lessons            -> ai cũng đọc được
//   GET  /api/lessons?verify=1   -> kiểm tra khóa admin (header x-admin-key)
//   PUT  /api/lessons            -> ghi đè toàn bộ dữ liệu (cần khóa admin)
// Biến môi trường trên Vercel: BLOB_READ_WRITE_TOKEN (tự có khi tạo Blob store), ADMIN_KEY (tự đặt)
import { put, list } from '@vercel/blob';
import { timingSafeEqual } from 'node:crypto';

const FILE = 'lessons.json';

function isAdmin(req) {
  const key = process.env.ADMIN_KEY || '';
  const got = String(req.headers['x-admin-key'] || '');
  if (!key || got.length !== key.length) return false;
  return timingSafeEqual(Buffer.from(got), Buffer.from(key));
}

function clean(cards) {
  if (!Array.isArray(cards)) return null;
  const s = v => String(v ?? '').trim().slice(0, 200);
  return cards
    .map(c => ({ lesson: s(c.lesson), kanji: s(c.kanji), hanviet: s(c.hanviet), meaning: s(c.meaning) }))
    .filter(c => c.lesson && c.kanji)
    .slice(0, 20000);
}

export default async function handler(req, res) {
  res.setHeader('Cache-Control', 'no-store');
  try {
    if (req.method === 'GET') {
      if (req.query.verify) return res.status(isAdmin(req) ? 200 : 401).json({ ok: isAdmin(req) });
      const { blobs } = await list({ prefix: FILE, limit: 1 });
      if (!blobs.length) return res.status(200).json({ cards: [] });
      // thêm tham số để không bị cache CDN trả bản cũ
      const r = await fetch(`${blobs[0].url}?v=${Date.now()}`, { cache: 'no-store' });
      return res.status(200).json({ cards: r.ok ? await r.json() : [] });
    }

    if (req.method === 'PUT') {
      if (!isAdmin(req)) return res.status(401).json({ error: 'Sai khóa admin' });
      const body = typeof req.body === 'string' ? JSON.parse(req.body) : req.body;
      const cards = clean(body?.cards);
      if (!cards) return res.status(400).json({ error: 'Dữ liệu không hợp lệ' });
      await put(FILE, JSON.stringify(cards), {
        access: 'public',
        addRandomSuffix: false,
        allowOverwrite: true,
        contentType: 'application/json',
        cacheControlMaxAge: 60,
      });
      return res.status(200).json({ ok: true, count: cards.length });
    }

    res.setHeader('Allow', 'GET, PUT');
    return res.status(405).json({ error: 'Method not allowed' });
  } catch (e) {
    console.error(e);
    return res.status(500).json({ error: e.message });
  }
}
