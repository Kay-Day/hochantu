// API lưu danh sách chữ vào Vercel Blob (file lessons.json)
//   GET  /api/lessons            -> ai cũng đọc được
//   GET  /api/lessons?verify=1   -> kiểm tra khóa admin (header x-admin-key)
//   PUT  /api/lessons            -> ghi đè toàn bộ dữ liệu (cần khóa admin)
// Biến môi trường trên Vercel: BLOB_READ_WRITE_TOKEN (tự có khi tạo Blob store), ADMIN_KEY (tự đặt)
import { put, list } from '@vercel/blob';
import { timingSafeEqual } from 'node:crypto';

const FILE = 'lessons.json';

// Không gọi list() mỗi lần đọc (list = "advanced operation", gói Hobby chỉ có 2.000 lượt/tháng).
// URL file cố định: https://<store-id>.public.blob.vercel-storage.com/lessons.json
let blobUrl = null;
function guessUrl() {
  let id = (process.env.BLOB_STORE_ID || '').replace(/^store_/i, '');
  if (!id) id = (process.env.BLOB_READ_WRITE_TOKEN || '').split('_')[3] || ''; // vercel_blob_rw_<id>_<secret>
  return id ? `https://${id.toLowerCase()}.public.blob.vercel-storage.com/${FILE}` : null;
}
async function readCards(fresh) {
  const get = url => fetch(fresh ? `${url}?v=${Date.now()}` : url, { cache: 'no-store' });
  let url = blobUrl || guessUrl();
  let r = url ? await get(url) : null;
  if (!r || !r.ok) {
    // dự phòng: chỉ tìm bằng list() khi đoán sai URL (thường chỉ 1 lần mỗi lần server khởi động)
    const { blobs } = await list({ prefix: FILE, limit: 1 });
    if (!blobs.length) return [];
    url = blobs[0].url;
    r = await get(url);
    if (!r.ok) return [];
  }
  blobUrl = url;
  return r.json();
}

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
      const fresh = !!req.query.fresh; // admin đọc bản mới nhất, bỏ qua cache
      const cards = await readCards(fresh);
      // người học: CDN của Vercel giữ kết quả 60 giây -> ít lần gọi function và Blob
      if (!fresh) res.setHeader('Cache-Control', 'public, s-maxage=60, stale-while-revalidate=600');
      return res.status(200).json({ cards });
    }

    if (req.method === 'PUT') {
      if (!isAdmin(req)) return res.status(401).json({ error: 'Sai khóa admin' });
      const body = typeof req.body === 'string' ? JSON.parse(req.body) : req.body;
      const cards = clean(body?.cards);
      if (!cards) return res.status(400).json({ error: 'Dữ liệu không hợp lệ' });
      const result = await put(FILE, JSON.stringify(cards), {
        access: 'public',
        addRandomSuffix: false,
        allowOverwrite: true,
        contentType: 'application/json',
        cacheControlMaxAge: 60,
      });
      blobUrl = result.url;
      return res.status(200).json({ ok: true, count: cards.length });
    }

    res.setHeader('Allow', 'GET, PUT');
    return res.status(405).json({ error: 'Method not allowed' });
  } catch (e) {
    console.error(e);
    return res.status(500).json({ error: e.message });
  }
}
