# YouTube Mama

Ứng dụng web cài được lên màn hình chính (PWA) để ông bà và trẻ nhỏ xem YouTube an toàn hơn. Nhiều gia đình dùng chung, mỗi gia đình có người quản lý riêng:

- Trang chủ chỉ có video mới từ những kênh **con đã duyệt**.
- Khi tìm kiếm, mỗi video được chấm điểm rủi ro: kênh con đã duyệt có **dấu tích xanh** cạnh tên kênh, video đáng ngờ có nhãn **⚠ Cẩn thận**, hoặc bị **ẩn hẳn** nếu có nhiều dấu hiệu lừa đảo hay làm bằng AI.
- Mỗi lời cảnh báo đều có nút **“Nghe”** để máy đọc to cho mẹ.
- Một kênh có thể thuộc **nhiều chủ đề** (ví dụ vừa Nấu ăn vừa Sức khỏe).
- **Nhiều người xem, có cả trẻ nhỏ**: mỗi máy đã nối là một người xem, chế độ *Người lớn tuổi* hoặc *Trẻ em*. Máy của bé chỉ thấy kênh có chủ đề **Thiếu nhi**, không có ô tìm kiếm, không mở được video ngoài danh sách (máy chủ kiểm tra), và có giới hạn phút xem mỗi ngày.
- Mẹ bấm **“Hỏi con video này”** thì máy của con nhận thông báo. Con trả lời là “An toàn”, “Đừng tin” hoặc “Đừng tin + chặn kênh”.

Bản dùng thử bằng dữ liệu mẫu (GitHub Pages): xem đường link ở mục *About* của repo.

---

## Kiến trúc

| Phần | Công nghệ | Ghi chú |
|---|---|---|
| Giao diện | Preact + Vite + TypeScript | Khoảng 20 KB gzip, chưa tính Firebase SDK. Service worker tự viết (`public/sw.js`). |
| Đăng nhập | Firebase Auth | Con: Google. Mẹ: ẩn danh + mã 6 số / QR do con tạo. |
| Máy chủ | Cloud Functions 2nd gen, `asia-southeast1` | Một hàm callable `api`. Mọi lệnh gọi YouTube và Gemini đều chạy ở đây. |
| Bí mật | Secret Manager | `YOUTUBE_API_KEY`, `GEMINI_API_KEY`. Không bao giờ gửi xuống trình duyệt. |
| Dữ liệu | Firestore | Rules chỉ cho người trong gia đình đọc dữ liệu của gia đình mình. |
| AI | Gemini 2.5 Flash (REST) | Gom tối đa 25 video vào một lần gọi, kết quả đệm 30 ngày. |
| Thông báo | Firebase Cloud Messaging (Web Push) | iPhone cần iOS 16.4 trở lên và phải mở app từ màn hình chính. |

Trên Firebase Hosting, app tự đọc cấu hình ở `/__/firebase/init.json`, nên **không có file cấu hình nào phải sửa**. Ở nơi khác, app tự chạy bằng dữ liệu mẫu. Thêm `?demo` vào địa chỉ để ép chạy dữ liệu mẫu.

### Tiết kiệm quota YouTube (10.000 đơn vị/ngày)
- Thông tin kênh được đệm **24 giờ**, video mới của kênh **3 giờ**, kết quả tìm kiếm **6 giờ**, chi tiết video **6 giờ**. Bộ đệm nằm trong collection `cache` (có TTL) và trong RAM.
- Mỗi lần tìm kiếm tốn 100 đơn vị, nên mỗi gia đình giới hạn **60 lượt tìm/ngày**.
- Chỉ những video chưa bị quy tắc ẩn và không thuộc kênh tin cậy mới được gửi cho Gemini.

### Chấm điểm rủi ro (`shared/risk.ts`)
- Kênh con đã chặn, hoặc bị **≥3 gia đình** báo xấu → **ẩn**. Kênh tin cậy → **✓**.
- Còn lại thì cộng điểm:
  - Kênh lập dưới 180 ngày: +2
  - Đăng hơn 3 video/ngày: +2
  - Mỗi cụm từ đáng ngờ: +1 (tối đa 3)
  - Có số điện thoại, Zalo hoặc “đặt hàng”: +1
  - Tiêu đề viết hoa trên 60%: +1
  - Gemini: mỗi dấu hiệu +2 (tối đa +4)
  - Nhãn “nội dung tổng hợp” của YouTube: +1
- Tổng ≥5 → **ẩn**, 2–4 → **⚠ Cẩn thận**, dưới 2 → không có nhãn. Lý do luôn viết là “có dấu hiệu”, không khẳng định chắc chắn.

### Dữ liệu Firestore
```
members/{uid}                      { familyId, role: 'child' | 'mom' }
families/{childUid}                { childName, categories[], keywords[], settings{notifyOnWarn, notifyOnAsk} }
  trusted/{channelId}              { title, handle, thumb, category }
  blocked/{channelId}              { title, handle, blockedAt }
  questions/{id}                   { videoId, video, status: pending|safe|unsafe, momUnseen, createdAt, answeredAt }
  history/{id}                     { videoId, video (kèm risk), watchedAt, deviceId }
  devices/{momUid}                 { name, profile{mode: senior|kid, minutesPerDay}, linkedAt, lastSeenAt }
  tokens/{fcmToken}                { token, createdAt }
channelReports/{channelId}         { families[] }   ← danh sách báo xấu chung
cache/{ns_hash}                    { json, expireAt }  ← TTL
linkCodes/{code}                   { familyId, profile, expireAt }  (10 phút, dùng một lần)
```

---

## Triển khai

App mở tại: <https://ng-start-638a8.firebaseapp.com>

Việc build và deploy do **GitHub Actions** làm (`.github/workflows/deploy.yml`), không cần cài gì trên máy. Mỗi lần đẩy code lên nhánh `main`, workflow sẽ build web, build Cloud Functions rồi deploy lên Firebase.

Để tự dựng một bản riêng, cần:

1. Một project Firebase dùng **gói Blaze** (Cloud Functions và Secret Manager không chạy trên gói Spark), có bật **đăng nhập Google**.
2. Một **YouTube Data API v3 key** và một **Gemini API key**.
3. Chạy `scripts/setup-gcp.sh` một lần trong Cloud Shell với `PROJECT=<your-project-id>` và `REPO=<owner>/<repo>`. Script lưu hai key vào Secret Manager (không hiện ra màn hình), tạo quyền cho GitHub Actions deploy, rồi in ra `PROJECT_NUMBER`.
4. Đặt biến Actions `GCP_PROJECT_NUMBER` bằng số đó, và sửa project id trong `.firebaserc` và `deploy.yml` cho khớp.

Muốn đổi key: thêm *New version* cho secret trong Secret Manager rồi chạy lại workflow. Nếu đặt `YOUTUBE_API_KEY = demo`, máy chủ dùng dữ liệu mẫu để thử luồng thật mà không tốn quota.

## Cài lên iPhone của mẹ
1. Mở <https://ng-start-638a8.firebaseapp.com> bằng **Safari**, bấm Chia sẻ ⬆︎ → **Thêm vào MH chính**.
2. Mở app **YouTube Mẹ** từ màn hình chính → **Mẹ: nhập mã của con**.
3. Trên máy của con: **Cài đặt → Tạo mã cho máy của mẹ**. Mẹ nhập 6 số hoặc quét mã QR.

> Lưu ý: trên iPhone, app ở màn hình chính có bộ nhớ riêng, tách khỏi Safari. Vì vậy cần thêm ra màn hình chính **trước**, rồi mới nối máy.

## Bảo mật và chống lạm dụng

| Mối nguy | Cách chặn |
|---|---|
| Gửi dồn dập / nhiều yêu cầu cùng lúc | Mỗi tài khoản tối đa 4 yêu cầu chạy cùng lúc và 20 yêu cầu / 10 giây; mỗi IP 60 yêu cầu / 10 giây (`functions/src/guard.ts`) |
| Bấm 2 lần, mạng gửi lại | Yêu cầu giống hệt nhau đang chạy được gộp làm một (trang chủ, tìm, mở video, hỏi con, bộ đệm YouTube) |
| Tốn quota YouTube | Tìm: 10 lần / phút / máy và 60 lần / ngày / gia đình; tối đa 60 kênh tin cậy; xem trước kênh 20 lần / 10 phút |
| Hoá đơn Gemini | Tối đa 1.000 lần gọi / ngày cho cả hệ thống (đổi bằng biến `MAX_GEMINI_CALLS_PER_DAY`); hết thì chỉ chấm theo quy tắc |
| Dò mã nối máy 6 số | Mỗi gia đình chỉ 1 mã còn hạn (10 phút), tạo tối đa 10 mã / giờ; mỗi máy sai tối đa 10 lần / giờ, mỗi IP thử 20 lần / giờ, cả hệ thống sai quá 100 lần / giờ thì tạm khoá nối máy |
| Hỏi con liên tục | 20 câu / giờ, tối đa 30 câu chưa trả lời |
| Hoá đơn Cloud Functions | Tối đa 10 instance x 40 yêu cầu cùng lúc |
| Dữ liệu bậy | Kiểm tra mã kênh/video/câu hỏi, cắt độ dài chuỗi; Firestore rules giới hạn kích thước |

Các bộ đếm nằm ở collection `rateLimits` và tự xoá nhờ TTL policy trên trường `expireAt`.

## Giới hạn đã biết
- Trình phát YouTube nhúng vẫn có thể hiện video gợi ý **cùng kênh** khi video kết thúc. YouTube không cho tắt hẳn và app không được phép che lên trình phát.
- Gemini chỉ đọc tiêu đề và mô tả. API chính thức không cho tải phụ đề video của người khác.
- Nhãn “nội dung tổng hợp” lấy từ `status.containsSyntheticMedia`, và chỉ có khi YouTube trả về trường này.
- Thông báo đẩy trên iPhone cần iOS 16.4 trở lên và app phải được mở từ màn hình chính.

## Phát triển (khi có mạng ổn định)
```bash
npm install && npm install --prefix functions
npm run dev          # chạy bằng dữ liệu mẫu ở http://localhost:5173
npm test             # kiểm tra logic chấm điểm
npm run build && npm run build --prefix functions
```
