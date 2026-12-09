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
// File lưu dạng { cards, folders }. Bản cũ chỉ là mảng cards -> vẫn đọc được.
async function readData(fresh) {
  const get = url => fetch(fresh ? `${url}?v=${Date.now()}` : url, { cache: 'no-store' });
  let url = blobUrl || guessUrl();
  let r = url ? await get(url) : null;
  if (!r || !r.ok) {
    // dự phòng: chỉ tìm bằng list() khi đoán sai URL (thường chỉ 1 lần mỗi lần server khởi động)
    const { blobs } = await list({ prefix: FILE, limit: 1 });
    if (!blobs.length) return { cards: [], folders: [] };
    url = blobs[0].url;
    r = await get(url);
    if (!r.ok) return { cards: [], folders: [] };
  }
  blobUrl = url;
  const data = await r.json();
  return Array.isArray(data) ? { cards: data, folders: [] } : { cards: data.cards || [], folders: data.folders || [] };
}

function isAdmin(req) {
  const key = process.env.ADMIN_KEY || '';
  const got = String(req.headers['x-admin-key'] || '');
  if (!key || got.length !== key.length) return false;
  return timingSafeEqual(Buffer.from(got), Buffer.from(key));
}

const str = (v, max = 200) => String(v ?? '').trim().slice(0, max);
function clean(cards) {
  if (!Array.isArray(cards)) return null;
  return cards
    .map(c => ({ folder: str(c.folder, 80), lesson: str(c.lesson), kanji: str(c.kanji), hanviet: str(c.hanviet), meaning: str(c.meaning) }))
    .filter(c => c.lesson && c.kanji)
    .slice(0, 20000);
}
// thư mục cha: lưu riêng để thư mục rỗng (chưa có bài) vẫn còn
function cleanFolders(folders) {
  return [...new Set((Array.isArray(folders) ? folders : []).map(f => str(f, 80)).filter(Boolean))].slice(0, 500);
}

export default async function handler(req, res) {
  res.setHeader('Cache-Control', 'no-store');
  try {
    if (req.method === 'GET') {
      if (req.query.verify) return res.status(isAdmin(req) ? 200 : 401).json({ ok: isAdmin(req) });
      const fresh = !!req.query.fresh; // admin đọc bản mới nhất, bỏ qua cache
      const { cards, folders } = await readData(fresh);
      // người học: CDN của Vercel giữ kết quả 60 giây -> ít lần gọi function và Blob
      if (!fresh) res.setHeader('Cache-Control', 'public, s-maxage=60, stale-while-revalidate=600');
      return res.status(200).json({ cards, folders });
    }

    if (req.method === 'PUT') {
      if (!isAdmin(req)) return res.status(401).json({ error: 'Sai khóa admin' });
      const body = typeof req.body === 'string' ? JSON.parse(req.body) : req.body;
      const cards = clean(body?.cards);
      if (!cards) return res.status(400).json({ error: 'Dữ liệu không hợp lệ' });
      const folders = cleanFolders(body?.folders);
      const result = await put(FILE, JSON.stringify({ cards, folders }), {
        access: 'public',
        addRandomSuffix: false,
        allowOverwrite: true,
        contentType: 'application/json',
        cacheControlMaxAge: 60,
      });
      blobUrl = result.url;
      return res.status(200).json({ ok: true, count: cards.length, folders: folders.length });
    }

    res.setHeader('Allow', 'GET, PUT');
    return res.status(405).json({ error: 'Method not allowed' });
  } catch (e) {
    console.error(e);
    return res.status(500).json({ error: e.message });
  }
}
