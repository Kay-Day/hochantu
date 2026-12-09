# hochantu

Web flashcard học Hán tự (HTML tĩnh, Bootstrap 5 + PapaParse).

- Thư mục cha chứa nhiều bài (tạo / đổi tên / xóa), tải CSV vào thư mục đang mở, sửa tên hoặc chuyển bài bằng nút bút chì.
- Chế độ **Học**: lật thẻ, bấm tới / lui.
- Chế độ **Ôn / Dò**: thứ tự hoặc ngẫu nhiên, chấm Nhớ / Chưa nhớ.

Định dạng CSV 3 cột: `han_tu,am_han,nghia`. Mẫu: `data/chu-co-ban.csv`.

## Chạy trên Vercel (lưu dữ liệu bằng Vercel Blob)

1. Import repo vào Vercel (Framework: Other).
2. Project → **Storage** → **Create** → **Blob** → kết nối với project (tự thêm `BLOB_READ_WRITE_TOKEN`).
3. Project → **Settings → Environment Variables** → thêm `ADMIN_KEY` = mật khẩu admin.
4. **Redeploy**.
5. Mở web → bấm biểu tượng 🔒 → nhập mật khẩu admin → hiện nút Tải CSV / sửa / xóa.
   Người không có mật khẩu chỉ xem và học.

Mở `index.html` trực tiếp trên máy (không qua Vercel) thì dữ liệu chỉ lưu trong trình duyệt.
