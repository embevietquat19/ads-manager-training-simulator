# Changelog — Ads Manager Training Simulator (website có đăng nhập)

> Bản này (v2.0.0) là **website thật có đăng nhập** chạy trên Hostinger tại
> https://fbads.digimar.site — thay cho bản tĩnh 1 file HTML trước đây.
> Mở trang là màn hình đăng nhập; giáo viên cấp tài khoản từng học viên;
> bài làm lưu riêng theo tài khoản trên máy chủ, đổi máy vẫn còn.
> Toàn bộ nội dung học tập của bản tĩnh v1.2.0 được giữ nguyên (xem mục v1.2.0
> và v1.1.0 bên dưới). Bản mô phỏng không kết nối Meta, không chạy quảng cáo
> thật (banner TEST ENVIRONMENT).

---

## v2.0.8 — chưa deploy (tích hợp License Hub — client FBADS)

- **Phạm vi:** chỉ thêm kiểm tra quyền (entitlement) với License Hub vào luồng
  đăng nhập/phiên hiện có; không đổi cách đăng nhập bằng username, không đổi
  mật khẩu/bài làm/dữ liệu học tập, không sửa DMOS/appos.
- **Mới — `website-login/src/license.js`:** verify server-to-server
  `POST {LICENSE_HUB_URL}/api/entitlements/verify` với product `fbads`,
  `Authorization: Bearer <LICENSE_CLIENT_SECRET>`, timeout 3 giây, retry tối
  đa 1 lần khi lỗi mạng/timeout/5xx. `verifyEntitlementByEmail(email,
  deviceId?)` và `verifyEntitlementByUsername(username)` (tra map
  username → email trong DB local trước). Không gọi hub từ browser, không
  log secret hay email đầy đủ.
- **Mới — cột cộng thêm ở bảng `users` (`src/db.js`, migration additive):**
  `email`, `license_checked_at`, `license_expires_at`, `license_status` +
  unique index `idx_users_email` trên email khác rỗng (1 email chỉ map 1
  tài khoản). Tài khoản cũ chưa có email vẫn chạy như trước.
- **Đăng nhập (`POST /api/auth/login`):** sau khi mật khẩu bcrypt đúng, nếu
  `LICENSE_ENFORCE=true` thì verify hub theo email đã map. Hết hạn/bị khóa/
  không có quyền → chặn 403 (`license_expired` / `license_revoked` /
  `license_no_entitlement` / `license_device_limit`); hub không reachable ở
  login mới → fail-closed 503 `license_unavailable`; chưa map email → ghi
  log `license_unmapped`, vẫn cho đăng nhập trong migration
  (`LICENSE_REQUIRE_EMAIL=false`) kèm `licenseWarning: 'license_unmapped'`
  (bật `LICENSE_REQUIRE_EMAIL=true` thì chặn 403 `license_unmapped`).
  Khi `LICENSE_ENFORCE=false` (mặc định): không gọi hub, chạy như cũ.
  Lần check hợp lệ còn trong chu kỳ recheck (24h) được dùng lại, không gọi
  hub mỗi lần đăng nhập.
- **Recheck phiên (`userFromRequestAsync`, dùng trong `requireAuth` /
  `requireTeacher`):** quá `LICENSE_RECHECK_HOURS` (mặc định 24h) thì
  recheck ngầm; hết hạn/bị khóa → hủy session, trả 401 `license_expired`;
  hub lỗi mạng nhưng còn trong grace 72h kể từ lần check thành công cuối →
  cho tiếp tục, ghi log; quá grace → 401 `license_unavailable`. Trang HTML
  tĩnh (`/login`, `/app`, `/admin`) vẫn dùng check đồng bộ cũ (không recheck).
- **Tạo học viên (`POST /api/admin/students`):** nhận thêm `email` tùy chọn
  (chuẩn hoá lowercase, kiểm tra định dạng, 1 email chỉ gắn 1 tài khoản —
  trùng thì 400 `email_taken`, sai định dạng thì 400 `bad_email`); không có
  email → tạo như cũ kèm `licenseWarning: 'email_missing'`. Form tạo học
  viên trong `admin.html` có thêm ô email tùy chọn + cảnh báo khi thiếu.
  Danh sách học viên (`GET /api/admin/students`) trả thêm `email`,
  `licenseStatus`, `licenseExpiresAt`, `licenseCheckedAt`.
- **Cấu hình mới (xem `.env.example`):** `LICENSE_HUB_URL`,
  `LICENSE_PRODUCT=fbads`, `LICENSE_CLIENT_ID`, `LICENSE_CLIENT_SECRET`,
  `LICENSE_VERIFY_TIMEOUT_MS=3000`, `LICENSE_RECHECK_HOURS=24`,
  `LICENSE_GRACE_HOURS=72`, `LICENSE_ENFORCE` (mặc định false),
  `LICENSE_REQUIRE_EMAIL` (mặc định false trong migration).
- **Kiểm thử:** `website-login/test/license.test.js` (`npm test`, Node
  `--test`): unit cho `license.js` với mock hub + integration với server
  thật (hub mock): login hợp lệ, chưa map email, hết hạn/bị khóa, hub sập
  (fail-closed login mới), recheck hết hạn → 401, grace khi hub sập, tạo
  học viên có/không có email, `LICENSE_ENFORCE=false` chạy như cũ.
  Chưa kiểm chứng với hub thật (endpoint `/api/entitlements/verify` thuộc
  giai đoạn Hub, chưa triển khai xong) — cần kiểm thử staging với hub thật
  trước khi bật `LICENSE_ENFORCE=true` trên production.
- **Rollback:** đặt `LICENSE_ENFORCE=false` (hoặc gỡ các biến LICENSE_*) là
  chạy lại như cũ; DB mới vẫn tương thích code cũ (chỉ thêm cột/index).

---

## v2.0.7 — 19/11/2026 (đã deploy 22:12)

- **Bản sửa bổ sung (chưa deploy — gộp vào v2.0.7):** topbar gọn lại (logo “Ads Manager” không cắt, hint Opportunity score chỉ còn trong tooltip, nút Discard Drafts / Review and publish 1 dòng, hint thành tooltip, tooltip không đè nút khác; nút Columns hết wrap “Columns: / Performance”); panel thông báo/changelog hẹp còn 360px, mặc định đóng (chỉ mở khi bấm chuông), tự đóng khi mở modal/chuyển trang/bấm ra ngoài, modal luôn nằm trên panel (backdrop z-index 200); sửa lỗi modal Audiences (nguyên nhân: backdrop z-index 90 thấp hơn trang Audiences z-index 105 nên hộp thoại bị trang che — chỉ hiện khi quay về Campaigns); Audiences sát bản gốc hơn (đủ nguồn Customer list, Website, App activity, Video, Lead form, Instagram, Facebook Page; các bước chọn nguồn → tải file/map cột → đặt tên; Lookalike chọn nguồn → vị trí → kéo 1–10%); bước Ad set thêm “Xem trước theo vị trí” (bấm Xem ở từng placement hoặc chọn trong dropdown, preview đúng định dạng Feed/Stories-Reels 9:16/Marketplace/cột phải…, lấy nội dung từ nháp bước Ad); rút ngắn toàn bộ thông báo/changelog còn 1–2 dòng mỗi mục, placeholder tạo thông báo mới mặc định ngắn (giới hạn 500 ký tự).
- **Phạm vi:** chỉ sửa giao diện (CSS + 1 giá trị màu trong style inline của dòng cảnh báo Leads, không đổi chức năng, class/id hay JS). Không áp dụng 15 nguyên tắc đã cố tình bỏ ở v2.0.6 để giữ vẻ Meta Ads Manager (base font 16px toàn trang, dark mode, touch target 44pt, bo tròn lớn, animation, thay emoji bằng SVG…). Banner TEST ENVIRONMENT và các thành quả v2.0.5/v2.0.6 giữ nguyên.
- **Tương phản (P01–P02, Hallmark Floor 40):** màu nâu cam `#B06000` trên nền vàng nhạt `#FEF6E0`/`#FEF7E0` chỉ đạt 4,31–4,34:1 (< 4,5:1) nên tối hơn thành `#8A4A00` (6,36:1 trên nền vàng, 6,86:1 trên nền trắng) — áp cho `.draft-state`, tag Leads của brief (`.brief .tag.leads`), tag của case (`.case-card .tag`) và dòng cảnh báo Leads trong JS (dòng `var warn`). Hint tiếng Việt trong nút Create xanh lá: chữ trắng mờ 75% trên `#00A400` chỉ ≈ 2,5:1 (kể cả trắng 100% cũng chỉ 3,33:1) nên cho hint nền mờ tối `rgba(0,0,0,.25)` bo 4px, chữ trắng opacity 1 — đạt 5,48:1; áp chung cho `.btn-create .vi-hint` và `.btn-publish-go .vi-hint` (cùng xanh `#00A400`). Các cặp màu còn lại đã kiểm tra bằng tính toán từ mã hex và đều ≥ 4,5:1 nên giữ nguyên (`.vi-hint` 5,67:1, `--text3` 5,05:1, `--text2` trên `#F5F6F7` 5,29:1, `.sel-chip` 5,24:1, `.verdict-fix` 6,88:1, `.illus-box` 8,70:1, xanh `#0064E0` trên trắng 5,39:1, trắng trên `#E41E3F` 4,61:1, `.tbtn.primary .vi-hint` 4,69:1 như v2.0.6).
- **Motion & tràn ngang (Hallmark Floor 10a, 34):** `.toast` dùng `transition:.25s` (tức `transition: all`) → `transition:transform .25s`; thêm `overflow-x:clip` cho `html,body`; `.side-panel` bỏ `100vw` → `width:min(480px,100%)`; `vh` → `dvh` ở 4 chỗ (`.rail` 100vh, `.menu`/`.ann-panel` max-height 70vh, `.dialog` max-height `calc(100vh - 32px)`).
- **Nhịp 4/8pt — lượt spacing (unslop #1):** quét toàn bộ CSS, còn sót ~70 giá trị lẻ (5/7/9/11/13/14/18/22/26px) chưa chuẩn hoá ở v2.0.6, nay về thang 4/8pt: padding nút `.btn` 7px 13px → 8px 12px, `.tbtn` 7px 12px → 8px 12px, `.select-like` 7px 11px → 8px 12px, input `.field` 9px 11px → 8px 12px, `.mtab` 9px 16px → 8px 16px, `.ctab` 11px 14px → 12px 16px, `.obj-row` 11px 12px → 12px, `.radio-line` 10px → 12px, header bảng `thead th` 7px 10px → 8px 10px, `.table-foot` 10px 14px → 12px 16px, `.topbar` 6px 12px 8px → 8px 12px, `.test-banner` 10px 16px → 12px 16px, các card `.calc-out`/`.answer-box`/`.sub-result` 14px → 16px, gap `.editor-layout`/`.two-col`/`.score-flex`/`.pv-actions` 14px → 16px, `.create-grid` 22px → 24px, `.illus` 22px → 24px, `.story-frame` 26px 12px → 24px 12px, `.toast` bottom 22px → 24px. Giữ nguyên 2 giá trị có lý do: `padding-left:18px` (thụt đầu dòng của danh sách, 4 chỗ) và `padding:11px 12px` của input trên mobile (v2.0.6 cố tình giữ để chống iOS auto-zoom).
- **Trạng thái nút (unslop #7, Hallmark 26b):** thêm các hover/disabled còn thiếu — `.tbtn:disabled` (opacity .45, cursor not-allowed như `.btn:disabled`); hover cho `.side-nav button`, `.ctab`, `.etabs button`, `.seg button`, `.pv-tabs button`, `.day-chks label`, `.link-btn`/`.see-more`, `.tree .collapse`, `.colpick-row .mv` (+ viền `.colpick-row:hover`); nút × của `.chip`/`.filter-chip`/`.sel-chip` hover chuyển đỏ.
- **Số liệu (unslop #5):** thêm `font-variant-numeric:tabular-nums` cho `.kv b`, `.est-size b` và `.slider-row label output` (bảng chính đã có từ v2.0.6).
- **Đã kiểm tra mà không đổi:** emoji làm icon còn nhiều (thuộc 15 nguyên tắc v2.0.6 cố tình bỏ — không thay bằng SVG); nhãn uppercase có tracking (`.menu .mh`, `thead th`, `.tools-group h4`, `.tree .thead-row b`, `.test-banner .pill`) giữ nguyên theo vẻ Meta; 3 gradient đã giữ ở v2.0.6 (`.illus`, `.ad-preview-frame .pm`, Meta AI) giữ nguyên, `.map-ph` cũng giữ (placeholder minh hoạ cùng họ); mọi dialog đã có max-width; mọi nút chỉ-icon đã có `aria-label`/`title`; `:focus-visible` toàn cục và media query `prefers-reduced-motion` đã có; không có animation nào trong file.
- **Kiểm thử:** `node --check` các khối `<script>` của file tĩnh + file app đã patch đạt (4/4); `scripts/apply_frontend_patch.py` pass toàn bộ 37 patch và tái sinh `public/app/index.html` (0 chuỗi `localStorage`); `scripts/test_api.py` trên server local tạm pass toàn bộ 109/109; probe jsdom smoke test (cài jsdom tạm trong /tmp, không chạm repo): file tĩnh + file app đều 19/19 (21 campaign, 15 case, nút Nộp bài, Custom Audience, Customise columns, changelog, bảng KPI, editor 3 bước mở/đi hết bước Publish, không lỗi JS; kiểm tra thêm computed style: padding `.btn` 8px 12px, màu tag case `rgb(138, 74, 0)`, transition toast chỉ `transform`). **Đã deploy lên fbads.digimar.site lúc 22:12 ngày 19/11/2026. Chưa kiểm chứng bằng mắt — cần xem trên Chrome của user sau deploy, theo checklist mục D trong kế hoạch.**

---

## v2.0.6 — 16/11/2026 (đã deploy 11:27)

- **Phạm vi:** chỉ sửa giao diện (CSS + gắn `for`/`id` cho label của field trong editor, không đổi chức năng, class/id hay JS ngoài việc thêm `id`/`for`/`aria-label` cho field). Không áp dụng 15 nguyên tắc của skill đã cố tình bỏ để giữ vẻ Meta Ads Manager (base font 16px toàn trang, dark mode, touch target 44pt, bo tròn lớn, animation, thay emoji bằng SVG…). Banner TEST ENVIRONMENT và các thành quả v2.0.5 (xanh `#0064E0`, Create `#00A400`, header bảng 1 dòng nền `#EDEFF2`, topbar/nút 42–44px) giữ nguyên.
- **Tương phản & focus (P01–P06):** chữ phụ `--text3` tối hơn `#8A8D91` → `#6B6F76` (≈ 5,05:1 trên nền trắng, tự tính từ mã hex); hint tiếng Việt trên nút xanh chính opacity 1 màu `#E7F0FE` (≈ 4,69:1 trên `#0064E0`, tự tính); toggle có vòng focus `:focus-visible` và núm trượt bằng `transform` thay `left`; thêm media query `prefers-reduced-motion: reduce`; toast có `role="status"` + `aria-live="polite"`.
- **Bỏ gradient lệch chuẩn (P08–P09):** nền editor 3 bước từ gradient pastel hồng/xanh về xám phẳng `#F0F2F5`, topbar/foot editor nền trắng `#fff`; avatar topbar từ gradient tím về xanh đặc `#0064E0`. Giữ 3 gradient có lý do riêng: khung minh hoạ `.illus`, ảnh placeholder quảng cáo mẫu (`.ad-preview-frame .pm`), gradient thương hiệu Meta AI.
- **Nhịp 8pt, bo góc, cỡ chữ (P10–P15):** bo góc dialog/ecard/pcard/tree/setup-opt/illus/ann-panel về 8px; padding/gap lẻ về thang 4/8pt (section 32px, dialog-head/body 16px, field 16px, gap 8px…); tiêu đề 17→18px, 19→20px, h1 mobile 23→24px; vùng đọc dài line-height 1.55, độ dài dòng tối đa 640px (banner 960px, footer 720px); input mobile 16px/padding 11px 12px chống iOS auto-zoom.
- **Bảng & nút nhỏ (P07, P16–P19, P25):** số liệu bảng `font-variant-numeric: tabular-nums`; header bảng KPI và bảng tra nhanh đồng bộ nền `#EDEFF2`; nút đóng banner 30→36px; dialog mobile `100dvh`; xoá CSS chết `th .vi-hint`; lưới brief/case thêm bước trung gian 2 cột ở ≤1280px.
- **Kiểm chứng trước khi sửa (P23–P24):** `.btn-publish-go` **đang dùng thật** (nút Publish ở bước 3 của editor) nên đổi sang xanh lá `#00A400`, hover `#008C00` thay vì xoá. `.err-text` `#E41E3F` tự tính tương phản **4,61:1** trên nền trắng (≥ 4,5:1) nên **giữ nguyên, không đổi**.
- **Quản trị & Đăng nhập (P20–P22):** admin — nút/input bo 6px, card/section bo 8px, section padding 16px, ô bảng 8px; label form gắn `for` (tạo học viên, thông báo, đổi mật khẩu quản trị). Login — card bo 8px/padding 24px, nút disabled thêm `opacity:.6`, input mobile 16px. Không thêm nút hiện/ẩn mật khẩu (cần thêm JS, để đợt sau theo quyết định của user).
- **Editor — gắn label (P26):** thêm `for`/`id` cho các field chính ở cả 3 bước (tên campaign/ad set/ad, Buying type, Category, bid strategy + 3 ô giá thầu, Budget type/Amount, Start/End date/time, khung giờ chạy, Saved audience, Locations đã có `aria-label`, Minimum age, Languages, Exclude/Include custom audiences, Age from/to, Gender là nhóm seg nên giữ nguyên, Detailed targeting đã có `aria-label` ở ô tìm kiếm, Optimisation event, Dataset/Pixel, Cost controls, Attribution setting/model, Device type, Operating systems, Welcome message, Performance goal/Conversion location/App name theo từng mục tiêu, Primary text/Headline/Description, CTA cả 3 dạng Single/Carousel/Existing post, Website URL, Deferred deep link, Custom store listing, form tạo Custom Audience, hộp thoại xuất Word/tìm kiếm/so sánh). Ô tên campaign/ad set/ad dùng tiêu đề `<h4>` thay `<label>` nên dùng `aria-label` (không có hàm `renderCamp` riêng trong file — bước Campaign nằm trong `renderEditor`). Label nhóm (radio/checkbox bọc sẵn input, nhóm nhiều ô như Locations/Detailed targeting/Suggested questions, nhãn hiển thị thuần như "Campaign objective"/"Facebook Page") giữ nguyên.
- **Kiểm thử:** `node --check` các khối `<script>` của file tĩnh + `admin.html` + `login.html` đạt; `scripts/apply_frontend_patch.py` pass và tái sinh `public/app/index.html` (0 chuỗi `localStorage`); `scripts/test_api.py` trên server local tạm pass toàn bộ 109/109; probe jsdom smoke test: 21 campaign, 15 case, nút Nộp bài, Custom Audience, Customise columns, changelog, bảng KPI, editor 3 bước render bình thường, không lỗi JS. **Đã deploy lên fbads.digimar.site lúc 11:27. Chưa kiểm chứng bằng mắt (Chromium headless bị chặn bởi policy) — cần xem trên Chrome của user sau deploy, theo checklist mục D trong kế hoạch.**

---

## v2.0.5 — 16/11/2026 (làm đẹp giao diện — đã deploy 10:53)

- **Phạm vi:** chỉ sửa giao diện (CSS + rút ngắn 1 dòng hint + bỏ dòng
  hint hiển thị dưới tên cột bảng). Không đổi chức năng, class/id hay JS
  (trừ 1 dòng render header bảng: bỏ `<span class="vi-hint">`, giữ
  `title` tooltip). Banner TEST ENVIRONMENT và thông tin liên hệ giáo
  viên giữ nguyên.
- **Màu sắc (bám sát Ads Manager thật):** `--blue` và `--blue-btn` đổi
  từ `#0866FF`/`#1877F2` sang xanh Meta `#0064E0` (áp cho link, nút
  chính, tab đang chọn, toggle); `--blue-dark` `#0757D6` → `#0053B3`
  (màu hover), `--blue-pale` `#EBF3FF` → `#EAF2FE`; nền `#F0F2F5`,
  chữ chính `#1C1E21`, chữ phụ `#606770` giữ nguyên. Nút Create kiểm tra
  thấy đang dùng `--green` (`#00793A`) — đã sửa sang `--green-bright`
  `#00A400`, hover `#008C00`. Trạng thái đã đúng chuẩn và giữ nguyên:
  chấm xanh lá `#00A400` cho Active, xám cho nháp/In draft; vòng
  Opportunity score xanh lá không đổi. Tiêu đề file Word xuất ra đổi
  theo xanh mới (`#0064E0`).
- **Topbar:** hint Opportunity score rút ngắn từ “Điểm gợi ý tối ưu của
  Meta — càng cao setup càng chuẩn, nên tham khảo chứ không bắt buộc làm
  theo hết.” còn “Điểm càng cao, setup càng chuẩn — chỉ gợi ý, không bắt
  buộc.” (tối đa 2 dòng; ý gốc đầy đủ giữ trong thuộc tính `title` khi
  rê chuột). Logo, ô tài khoản, khối Opportunity score và cụm nút phải
  căn giữa theo chiều dọc (`align-items:center`); các nút topbar cao đều
  42px (nút `•••` 42×42, avatar 42×42); topbar không wrap ở màn hình
  rộng (`flex-wrap:nowrap`, chỉ wrap lại khi ≤ 1240px) nên cụm nút phải
  (Review and publish, `•••`, avatar + tên, Quản trị lớp học, Đăng xuất)
  không còn chen nhau.
- **Hàng tiêu đề bảng:** bỏ dòng hint tiếng Việt hiển thị dưới tên cột
  (các hint dài không rút gọn được mà vẫn đủ ý; toàn bộ nội dung hint
  giữ nguyên trong `title` tooltip của từng cột và trong hộp thoại
  Customise columns); padding hàng tiêu đề giảm 9px → 7px; nền header
  bảng đậm hơn (`#EDEFF2` thay `#F5F6F7`) để tách khỏi nền trắng của
  bảng. Hàng tiêu đề nay chỉ còn 1 dòng như bản thật.
- **Hàng nút hành động:** 2 hàng nút Create/Publish/Duplicate/Edit/
  Delete/More + Columns/Breakdown/Reports/Export/Compare thống nhất cao
  44px, `align-items:stretch`; hàng View charts/Edit/See history thống
  nhất cao 42px, padding và khoảng cách đều.
- **Các trang khác (cùng file tĩnh, hưởng CSS chung):** editor 3 bước,
  trang chi tiết case, trang Tối ưu & Đề xuất, trang Audiences, các hộp
  thoại — không phát hiện thêm lỗi căn chỉnh cùng loại (nút 1 dòng đã
  căn giữa; dialog-foot/page-view-head dùng chung `.btn`); chỉ đổi màu
  theo bảng màu mới. Trang Quản trị (`admin.html`): xanh chính
  `#0064E0`, header bảng có nền `#EDEFF2`, thêm mục v2.0.5 vào nhật ký
  cập nhật. Trang Đăng nhập (`login.html`): xanh chính `#0064E0`
  (logo, nút, focus, link).
- **Kiểm thử:** `node --check` các khối `<script>` của file tĩnh đạt;
  `scripts/apply_frontend_patch.py` pass và tái sinh
  `public/app/index.html` (ghi rõ byte/dòng ở báo cáo bàn giao);
  `scripts/test_api.py` trên server local tạm pass toàn bộ 109/109;
  0 chuỗi `localStorage` trong `public/app/index.html`; probe jsdom
  smoke test: 21 campaign, 15 case, nút Nộp bài, Custom Audience,
  Customise columns, changelog, bảng KPI render bình thường, không lỗi
  JS. **Đã deploy lên fbads.digimar.site lúc 10:53.**

---

## v2.0.4 — 16/11/2026 (luồng nộp bài case — đã deploy 10:31)

- **Nộp bài case:** học viên chỉnh case trong editor 3 bước rồi bấm "Nộp
  bài" (hoặc bấm "Nộp bài" ngay trên trang case — nộp theo setup đang chạy
  của case + số liệu slider hiện tại) → hiện đáp án gợi ý của giảng viên
  kèm bảng đối chiếu 5 mục (Objective / Budget / Audience / Placements /
  Ad creative) so sánh bài làm với gợi ý, ghi rõ đúng bao nhiêu mục và
  thiếu/khác gì ở từng mục. Nộp lại thay bài cũ (chỉ giữ bài nộp gần nhất
  mỗi case).
- **Máy chủ (mới):** bảng `submissions` (1 dòng JSON theo tài khoản, theo
  mẫu bảng `audiences`); `PUT /api/submissions` (đăng nhập + `sameOrigin`,
  validate qua `parseSubmissions`: body là object, tối đa 15 case
  case1–case15, mỗi entry có `caseId` khớp key và `submittedAt` là chuỗi —
  sai → 400, chưa đăng nhập → 401; server chỉ lưu nguyên object bài nộp,
  không chấm lại vì `result` đã tính sẵn ở client); `GET /api/bootstrap`
  trả thêm `submissions`; endpoint admin `GET /api/admin/students/:id/work`
  trả thêm `submissions` (+ `submissionsCount` trong tổng quan học viên)
  để giáo viên xem bài nộp — học viên gọi API admin vẫn 403.
- **Cầu nối:** `bridge.js` thêm `srv.submissions` + `__srvSaveSubmissions(caseId, sub)`
  (debounce 600ms, theo đúng mẫu `__srvSaveAudiences`, kể cả cơ chế giữ bản
  chờ `pendingSubmissions` khi nộp trước khi bootstrap xong rồi gộp khi
  bootstrap xong — bản chờ thắng theo từng case); patch script thêm P23
  thay thân `subLoad()`/`subSave()` trong file tĩnh bằng bản đọc/ghi qua
  `window.__srv.submissions` / `window.__srvSaveSubmissions` (giữ nguyên
  tên + chữ ký), kèm patch dòng ghi chú trong khối comment v2.0.4 — sau
  patch không còn chuỗi `localStorage` nào trong `public/app/index.html`.
- **Trang Quản trị:** panel "Xem bài làm" hiện thêm mục "Bài đã nộp": mỗi
  case 1 dòng (tên case, thời gian nộp `submittedAtVN`, mục tiêu, ngân
  sách, số mục đối chiếu đúng `okCount/total`) + chi tiết đầy đủ trong
  `<details>`, cùng cấu trúc với các mục bài làm sẵn có.
- **Kiểm thử:** `scripts/test_api.py` thêm mục 18 (401 chưa đăng nhập; 400
  khi body không phải object / caseId ngoài case1–case15 / caseId không
  khớp key / thiếu `submittedAt` / quá 15 case; lưu rồi bootstrap thấy đủ;
  2 học viên không thấy bài nộp của nhau; nộp lại thay bản cũ; học viên
  gọi API admin → 403; giáo viên xem bài làm thấy bài nộp) — toàn bộ
  suite pass (95 cũ + 14 mới = 109). Probe API end-to-end và probe jsdom
  `subLoad`/`subSave` đã patch đều đạt (xem báo cáo bàn giao). **Chưa
  deploy lên fbads.digimar.site.**

---

## v2.0.3 — 16/11/2026 (sửa các chức năng chưa chạy + Customise columns + nhật ký cập nhật)

- **Nhóm 1 — các trường nhập trong editor nay lưu thật vào bản nháp** (dùng
  cơ chế `draftSet` sẵn có; bản login lưu theo tài khoản qua
  `__srvSaveDraft`): tên Campaign/Ad set/Ad, Primary text / Headline /
  Description (headline cập nhật live preview cả tab Feed lẫn tab Search),
  Conversion location + Performance goal + "Customer life cycle strategy" ở
  bước Ad set, Buying type + Category ở bước Campaign, Welcome message +
  Suggested questions, Destination (7 radio), Partnership ad +
  Multi-advertiser ads + công tắc On/Off trong editor. **Giá thầu mở theo
  chiến lược:** chọn "Cost per result goal" → mở ô cost-per-result, "Bid
  cap"/"Other options" → mở ô Bid control, "Cost per 1,000 people reached"
  → mở ô cost per unit of incremental reach; giá trị nhập lưu vào nháp;
  hint viết lại cho đúng thực tế. **Logo topbar:** bấm logo Meta hoặc chữ
  "Ads Manager" gọi `goHome()` — đóng mọi lớp đang mở (tool page, editor,
  case view, trang Tối ưu, Insights, dialog...) rồi về đúng bảng Campaigns.
- **Nhóm 2 — các nút báo thành công giả nay làm thật** (cơ chế lưu chung mới
  `sim-row-state-v1`: bản tĩnh localStorage, bản login bảng `row_state` +
  `PUT /api/row-state`): Duplicate nhân bản thật (tên "Copy of …", trạng
  thái nháp, số dòng tăng); Name editor đổi tên thật của dòng đang chọn;
  Publish trong editor (bản tĩnh) thêm chiến dịch Active vào bảng như bản
  login; Discard Drafts **chỉ xoá nháp do học viên tạo** (sau hộp xác nhận),
  không bao giờ đụng 6 nháp mẫu và 15 campaign case, không có nháp thì báo
  rõ; Media picker Select gắn media mẫu vào preview và lưu vào nháp; công
  tắc On/Off từng dòng lưu trạng thái `active`; Export tải file CSV thật
  của bảng đang hiển thị (đúng cột/bộ lọc đang chọn); Publish/Delete trên
  bảng làm thật — **campaign bài tập được bảo vệ, không xoá** (chọn cách
  chặn kèm giải thích để nút "Mở campaign đang chạy" trong case không mất
  đích). Tab Review nay đọc tên/Partnership/Multi-advertiser từ draft.
- **Trang Quản trị:** form tạo học viên thêm `autocomplete="off"` /
  `autocomplete="new-password"` (trình duyệt không còn tự điền tài khoản
  giáo viên — chính là nguyên nhân tạo ra tài khoản lạ "hocvien" trước
  đây); banner tạo tài khoản chỉ hiện 1 lần rồi tự ẩn sau 12 giây và ẩn
  khi tải lại trang (nguyên nhân bám dai là bfcache khôi phục DOM); bảng
  học viên đủ rộng (cuộn ngang, `white-space:nowrap` cho pill và tiêu đề
  cột). Mục "Đổi mật khẩu quản trị" đã xác nhận có trên site live (v2.0.1)
  nên không sửa gì thêm.
- **Mô phỏng:** mô tả Opportunity score không còn bị cắt giữa chữ; ô
  Budget trên bảng xuống dòng gọn trong ô, hàng tiêu đề gọn hơn; editor mở
  campaign của Case 1 đúng số liệu/tên/nội dung của case (ngân sách
  ₫400.000/ngày, tên ad set/ad, primary text, headline) — sửa chung cơ
  chế nên cả 15 case đều mở đúng; avatar topbar lấy chữ viết tắt từ tên
  tài khoản đang đăng nhập (học viên "Học sinh Test" hiện "HT", không còn
  "GV" hardcode); ô đăng nhập không còn kẹt giá trị đã điền sẵn (bỏ
  `value="giaovien"` ở form thiết lập lần đầu, thêm `name` cho form đăng
  nhập). Chuông học viên hiện "Chưa có thông báo nào." là đúng vì không có
  seed thông báo chào mừng nào trong code (thông báo chào mừng ngày 15/11
  là tạo tay qua Admin); khối 19 Tối ưu thiếu tiêu đề con "Vì sao…" là cố
  ý nên để nguyên.
- **Thông báo thành nhật ký cập nhật:** mảng `CHANGELOG_DATA` trong file
  tĩnh (v2.0.0 01:23, v2.0.1 07:30, v2.0.2 08:54 ngày 16/11/2026, v2.0.3
  — giờ deploy điền sau); chuông hiện 2 mục riêng: "Thông báo của giảng
  viên" (giáo viên vẫn đăng/sửa/xoá từ Quản trị) và "Nhật ký cập nhật hệ
  thống" (chỉ đọc); số chưa đọc tính cả phiên bản mới chưa xem, lưu
  "phiên bản đã xem gần nhất" theo tài khoản (bảng `seen_version` +
  `PUT /api/seen-version`) / theo trình duyệt (bản tĩnh). Trang Quản trị
  thêm mục nhật ký cập nhật chỉ đọc.
- **Thuật ngữ:** thêm bảng "Tổng hợp công thức KPI hay dùng" (12 dòng:
  CPM, CTR link/all, CPC, Cost per result, CPL, CPA, Cost per message,
  ROAS, Conversion rate, Frequency, Reach vs Impressions, CPA hoà vốn),
  mỗi dòng có công thức, cách đọc và ví dụ số lấy từ case trong bản mô
  phỏng (ghi rõ case; số minh họa ghi rõ); ngưỡng tham khảo chỉ dùng
  ngưỡng đã có trong mục Tối ưu & Đề xuất; ghi chú ROAS chưa trừ 10% VAT
  + ~1,1% phí ngân hàng, chi phí thực ≈111% (Case 4).
- **Customise columns làm thật:** dialog liệt kê đủ 33 cột, tick chọn/bỏ,
  kéo thả (hoặc bấm ↑ ↓) sắp xếp, Apply render lại bảng đúng cột và thứ
  tự; "Save as preset" lưu preset riêng (chặn trùng tên, dùng lại được
  trong menu Columns); preset lưu theo tài khoản (bảng `col_state` +
  `PUT /api/col-state`) / theo trình duyệt (bản tĩnh). "View your column
  presets" liệt kê và xoá preset riêng; "Discover more column presets"
  mở dialog Customise; "Compare attribution settings" đổi Attribution
  setting hiển thị trên bảng (số liệu mẫu cố định nên chỉ đổi nhãn cột,
  không tính lại chỉ số — đã ghi rõ trong dialog); "Conditional
  formatting" tô màu ô thật theo ngưỡng tự đặt (lưu lại và xoá được).
  Không còn toast giả nào trong menu Columns.
- API mới `PUT /api/row-state`, `PUT /api/seen-version`,
  `PUT /api/col-state` (chỉ tài khoản đã đăng nhập; validate như
  `parseAudiences`: giới hạn số mục/kích thước JSON, sai → 400, chưa đăng
  nhập → 401); `GET /api/bootstrap` trả thêm `rowState`, `seenVersion`,
  `colState`. Bảng mới `row_state`, `seen_version`, `col_state` trong
  SQLite. Patch script thêm P16–P22 (không đổi chuỗi neo cũ).
- Bộ kiểm thử API `scripts/test_api.py`: **95/95 mục đạt** (70 cũ vẫn đạt
  + 13 mục mới row-state/seen-version + 12 mục mới col-state). Probe
  jsdom: Nhóm 1: 84/84 + logo 22/22; Nhóm 2 + UI + changelog + KPI:
  101/101; Customise columns: 35/35 (bản tĩnh) + 9/9 (bản login đã patch);
  hồi quy Nhóm 1+2 trên file cuối: 101/101. Hạn chế đã biết: mục Opportunity
  score (CSS) và hiệu ứng cắt chữ chỉ kiểm chứng được bằng mắt trên Chrome
  thật sau deploy (jsdom không có layout); đổi Attribution setting chỉ đổi
  nhãn cột vì số liệu mẫu cố định.
- **Đã deploy:** 10:00 ngày 16/11/2026 — đã push lên GitHub, Hostinger tự
  cập nhật site fbads.digimar.site; giờ deploy thật đã điền vào mục v2.0.3
  trong `CHANGELOG_DATA` (file tĩnh) và mục nhật ký cập nhật ở trang Quản trị.

## v2.0.2 — 16/11/2026 (Audiences: Custom Audience + Lookalike, lưu theo tài khoản)

- **Trang Audiences trong bản mô phỏng nay lưu theo tài khoản trên máy chủ:**
  học viên tạo **Custom Audience** (tải file CSV/TXT danh sách khách hàng,
  map cột Email/Số điện thoại/Tên/Họ, hoặc tạo tệp mẫu từ nguồn mô phỏng
  Website/Video/Lead form/Page) và **Lookalike** (chọn tệp nguồn, kéo 1–10%,
  ước lượng theo 98.000.000 × % đã chọn); danh sách tệp hiện ở trang
  Audiences và gắn được vào 2 dropdown Include/Exclude ở bước Ad set.
  Chỉ metadata của tệp được lưu (id, tên, loại, nguồn, cột đã map, số dòng,
  ngày tạo, % Lookalike); nội dung file upload chỉ đọc và parse trên trình
  duyệt, không bao giờ rời máy học viên.
- API mới `PUT /api/audiences` (chỉ tài khoản đã đăng nhập): validate body
  `audiences` phải là mảng tối đa 50 tệp, mỗi tệp chỉ gồm key metadata cho
  phép, `name` ≤ 200 ký tự, `type` thuộc `custom`/`lookalike` (sai → 400,
  chưa đăng nhập → 401); `GET /api/bootstrap` trả thêm `audiences` của tài
  khoản đó (mặc định `[]`). Bảng mới `audiences` trong SQLite, theo mẫu
  `editor_draft` (1 dòng JSON theo user, xoá theo user).
- **Chống mất dữ liệu khi tạo tệp trước khi bootstrap xong:** bridge chỉ PUT
  sau khi bootstrap đã nạp xong; bản lưu nào tới sớm được giữ lại, gộp vào
  danh sách máy chủ (trùng id thì bản mới thắng) rồi mới đẩy lên — tệp tạo
  sớm không bị mất và không xoá mất tệp cũ.
- Bộ kiểm thử API `scripts/test_api.py`: **70/70 mục đạt** (59 cũ vẫn đạt +
  11 mục mới: chưa đăng nhập → 401, body không phải mảng → 400, type sai →
  400, key lạ → 400, tên quá dài → 400, quá 50 tệp → 400, lưu 1 Custom +
  1 Lookalike rồi đọc lại qua bootstrap, 2 học viên không thấy tệp của nhau,
  lưu mảng rỗng xoá hết).
- **Đã deploy:** đã push lên GitHub lúc 08:54 ngày 16/11/2026, Hostinger tự deploy lên fbads.digimar.site.

## v2.0.1 — 16/11/2026 (giáo viên tự đổi mật khẩu quản trị)

- **Trang Quản trị có thêm mục “Đổi mật khẩu quản trị”:** giáo viên nhập mật
  khẩu hiện tại + mật khẩu mới (≥ 6 ký tự, khác mật khẩu cũ) để đổi; đổi xong
  sẽ đăng xuất khỏi mọi thiết bị và đăng nhập lại bằng mật khẩu mới.
- API mới `POST /api/teacher/change-password` (chỉ giáo viên, kiểm tra mật
  khẩu hiện tại bằng bcrypt, đổi xong huỷ mọi phiên của giáo viên).
- Bộ kiểm thử API `scripts/test_api.py`: **59/59 mục đạt** (thêm 6 mục cho
  tính năng này: học viên bị chặn 403, mật khẩu hiện tại sai, mật khẩu mới
  trùng cũ, đổi thành công, mật khẩu cũ không vào được, mật khẩu mới vào
  được).
- **Đã deploy:** đã push lên GitHub lúc 07:30 ngày 16/11/2026, Hostinger tự deploy lên fbads.digimar.site.

## v2.0.0 — 16/11/2026 (website đăng nhập — Node.js + Express + SQLite)

### Công nghệ
- Backend **Node.js 24 + Express 4** (chỉ 2 dependency: `express`, `bcryptjs` —
  toàn mã JS thuần, `npm install` chạy được trên Hostinger Business).
- Cơ sở dữ liệu **SQLite (file)** qua `node:sqlite` có sẵn trong Node 22+ —
  không cần tạo database MySQL riêng; file DB đã gitignore nên deploy bằng
  git pull không xoá dữ liệu học viên.
- Chạy trên Hostinger gói **Business** qua hPanel → Web Apps (deploy từ GitHub,
  tự deploy lại khi push). Xem `README_DEPLOY.md` để biết từng bước.

### Đăng nhập & tài khoản
- Mở trang là **màn hình đăng nhập** hiện đầu tiên; chưa đăng nhập thì không
  xem được bất kỳ nội dung nào (trang mô phỏng và trang quản trị đều chặn).
- **Thiết lập lần đầu:** khi chưa có tài khoản giáo viên, form đăng nhập hiện
  lối “Thiết lập lần đầu” để giáo viên tự đặt tên đăng nhập + mật khẩu quản trị
  — **không có mật khẩu mặc định**. Sau khi thiết lập, lối này biến mất.
- **Giáo viên** đăng nhập vào **trang Quản trị** (`/admin`):
  - Tạo tài khoản học viên (tên đăng nhập, mật khẩu, tên hiển thị).
  - Đặt lại mật khẩu học viên (đồng thời đăng xuất học viên đó khỏi mọi thiết bị).
  - Vô hiệu hoá / kích hoạt lại tài khoản học viên (vô hiệu hoá thì học viên
    không đăng nhập được và mọi phiên cũ bị huỷ ngay).
  - Thẻ “Tổng quan dữ liệu lớp học”: số học viên, tổng case đã làm, đáp án đã
    xem, chiến dịch học viên đã tạo.
  - Nút “Xem bài làm” ở từng học viên: chi tiết số liệu từng case, đáp án đã
    xem, ghi chú, campaign đã sửa tên/ngân sách, chiến dịch nháp đã Publish,
    bản nháp editor đang làm dở.
  - Đăng / sửa / xoá **thông báo của giảng viên**.
  - Tải file sao lưu JSON toàn bộ dữ liệu lớp học.
- **Học viên** đăng nhập bằng tài khoản giáo viên cấp:
  - Thấy chung một tệp dữ liệu gốc như mọi người (6 chiến dịch nháp mẫu,
    15 case bài tập, 19 khối Tối ưu & Đề xuất, 3 brief, thuật ngữ).
  - Mọi bài làm lưu riêng theo tài khoản trên máy chủ, đổi máy vẫn còn:
    số liệu đã chỉnh trong từng case, đáp án đã xem, ghi chú trong case,
    tên/ngân sách đã sửa ở campaign của case, bản nháp trình chỉnh sửa đang
    làm dở, chiến dịch đã Publish (mô phỏng).
  - Học viên **không xem được** bài làm của học viên khác và **không gọi được**
    bất kỳ API quản trị nào (trả 403).

### Bài làm lưu theo tài khoản — chi tiết từng chỗ
- **Case tình huống:** kéo thanh trượt chỉnh số → kết quả tính lại ngay và
  lưu lên máy chủ (không còn localStorage); mở lại trên máy khác vẫn thấy số
  của mình. Nút “Khôi phục dữ liệu gốc” khôi phục số gốc và lưu lên máy chủ.
- **Đáp án gợi ý:** bấm “Xem đáp án gợi ý” thì máy chủ ghi nhận “đã xem đáp
  án” cho case đó; giáo viên nhìn thấy cờ này trong “Xem bài làm”.
- **Ghi chú trong case (mới):** mỗi case có thêm ô “Ghi chú của bạn” để học
  viên ghi lại nhận xét/phương án; lưu theo tài khoản, giáo viên xem được.
- **Campaign đang chạy của case:** bấm “Mở campaign đang chạy” mở editor 3
  bước với cấu hình case điền sẵn; tên campaign và ngân sách học viên sửa
  trong đó được lưu riêng theo tài khoản.
- **Trình chỉnh sửa (editor 3 bước):** mọi lựa chọn ở bước Ad set và Ad
  (Advantage+ ↔ setup thường, đối tượng, vị trí, ngân sách, creative…) được
  lưu nháp theo tài khoản; đang làm dở thì lần sau mở lại vẫn còn.
- **Publish (mô phỏng):** bấm Publish ở bước cuối thì chiến dịch được lưu
  thành “chiến dịch nháp” theo tài khoản, hiện thêm 1 dòng “Nháp của bạn”
  trong bảng Campaigns (bấm tên để mở lại trong editor chỉnh tiếp; nút
  “Xuất file Word” ở dòng đó xuất đúng setup đã lưu). Giáo viên xem được
  toàn bộ chiến dịch nháp trong “Xem bài làm”.
- **Thông báo:** giáo viên đăng/sửa/xoá; học viên thấy thanh thông báo mới
  trên màn hình chính sau khi đăng nhập và chuông có số chưa đọc; mở danh
  sách thông báo thì đánh dấu đã đọc.

### Bảo mật
- Mật khẩu lưu dạng **hash bcrypt** (không lưu plaintext).
- Phiên đăng nhập bằng token ngẫu nhiên trong cookie `httpOnly`,
  `SameSite=Lax` (+ `Secure` khi chạy production/HTTPS), hạn 30 ngày.
- Mọi API đều kiểm tra phiên; API quản trị kiểm tra vai trò giáo viên;
  mọi dữ liệu học viên đều lấy theo `user_id` từ phiên (không lấy từ tham
  số client gửi lên).
- Đăng nhập sai 5 lần / 10 phút / IP thì bị chặn tạm thời (mã 429).
- API thay đổi dữ liệu kiểm tra Origin cùng host (chống CSRF cơ bản).
- **Đổi mật khẩu giáo viên:** từ v2.0.1, giáo viên tự đổi được trong trang
  Quản trị (mục “Đổi mật khẩu quản trị”) — xem mục v2.0.1 ở trên.

### Kiểm thử (chạy local ngày 16/11/2026)
- Bộ kiểm thử API `scripts/test_api.py`: **59/59 mục đạt**, bao gồm:
  thiết lập lần đầu (và chặn thiết lập lần 2), tạo học viên, đăng nhập,
  lưu/đọc lại số liệu case + đáp án + ghi chú + override + bản nháp editor +
  chiến dịch Publish, giáo viên xem bài làm, học viên khác bị chặn 403 ở
  mọi API quản trị, thông báo + đánh dấu đã đọc, vô hiệu hoá/kích hoạt lại,
  đặt lại mật khẩu, phân quyền trang `/admin`, sao lưu JSON, giới hạn đăng
  nhập sai (429), giáo viên tự đổi mật khẩu quản trị.
- Cú pháp JavaScript đạt (`node --check`) cho server, `bridge.js` và cả 2
  script trong trang app đã patch.
- Mật khẩu trong DB đã kiểm tra: hash bcrypt `$2a$10$`, không có plaintext.
- **Chưa kiểm chứng trực quan:** bấm tay từng nút/công tắc trên trình duyệt
  (subagent không có trình duyệt thật) — cần giáo viên mở thử trên website
  sau deploy và báo lại nếu có chỗ lạ. Các luồng API phía dưới đã chạy thật
  đạt 59/59 (sau khi thêm tính năng đổi mật khẩu giáo viên ở v2.0.1).

### Nội dung học tập (giữ nguyên từ bản tĩnh v1.2.0)
- Mô phỏng Ads Manager: topbar, banner TEST ENVIRONMENT, thanh icon trái,
  3 tab Campaigns / Ad sets / Ads, 4 preset cột, hộp thoại Create (6 mục tiêu),
  trình chỉnh sửa 3 bước theo từng mục tiêu, 21 CTA, 3 bài tập brief, thuật ngữ.
- 19 khối **Tối ưu & Đề xuất** (đã mở rộng chi tiết ở v1.2.0 — xem dưới).
- 15 case tình huống thực tế, mỗi case có 1 chiến dịch Active tương ứng trong
  bảng Campaigns với nhãn “Bài tập”.
- Bước Ad set đầy đủ: Budget & schedule, Audience, Placements, Optimisation &
  delivery; Advantage+ ↔ setup thường chuyển đổi thật ở mọi cấp; cây Browse
  Detailed targeting ~200 mục; bước Ad có Create new ad và Use existing post
  với 5 bài đăng demo; nút “Xuất file Word” (.docx) ở từng chiến dịch và
  trong editor.
- Thông tin liên hệ GV. Đỗ Quốc Việt — SĐT 0789111126 — Email vietdq.ncs@gmail.com.

---

## v1.2.0 — 16/11/2026 00:36 (+07:00) — bản tĩnh (nền tảng giao diện của v2.0.0)

- Mở rộng tab **“Tối ưu & Đề xuất”** (19 khối): khối 1–18 mỗi khối thêm 4 mục
  làm rõ — **“Vì sao nguyên tắc này đúng”**, **“Cách làm từng bước”**,
  **“Lỗi thường gặp”**, **“Liên hệ trong editor”** (chỉ rõ mục nào trong
  trình chỉnh sửa 3 bước áp dụng nguyên tắc đó); khối 19 giữ nguyên bảng tra
  nhanh Target theo ngành. Bỏ dòng meta-ghi-chú trong khối 5. Không thêm số
  liệu mới, không trích nguồn (giữ quy ước: không tên cộng đồng, không link,
  không tên tác giả/ngày đăng trong toàn bộ bản mô phỏng).
- 19 khối gồm: 1. Checklist setup tài khoản & chiến dịch; 2. Lên camp & test;
  3. Scale ngân sách; 4. Đánh giá & quyết định tắt/giữ; 5. Tối ưu nhân khẩu học
  & vị trí địa lý; 6. Checklist setup 2026; 7. Những sự thật cần nhớ về ads
  (chọn lọc); 8. Creative Audience Pairing (tính năng mới 2026); 9. Chạy sạch
  — đường dài mới bền; 10. AI trong chạy quảng cáo — dùng máy, nhưng người giữ
  tiền; 11. Chuẩn bị fanpage mới trước khi chạy quảng cáo; 12. Công thức ra
  trăm đơn mỗi ngày; 13. Quản lý ngân sách — test, scale và stop-loss; 14. 4
  nguyên tắc test quảng cáo; 15. Target nâng cao 2026 — tín hiệu mua, 3 giai
  đoạn khách và Lookalike; 16. Target đúng — nghĩ xem ai là người mua;
  17. Chiến dịch tin nhắn — người nhắn đầu tiên quyết định; 18. Google Ads 3
  giai đoạn cho thương mại điện tử; 19. Target theo ngành — bảng tra nhanh.

## v1.1.0 — 16/11/2026 00:12 (+07:00) — bản tĩnh
- Bổ sung đầy đủ setup cấp Ad set (bước 2 của editor 3 bước): Budget & schedule
  (ngân sách ngày/tổng, ngày + giờ bắt đầu, "Set an end date" cho ngày/giờ kết
  thúc, "Run ads on a schedule" theo khung giờ + ngày trong tuần); Audience
  (vị trí thêm/xoá từng dòng với Include/Exclude và bán kính 10–80 km, tuổi
  tối thiểu, ngôn ngữ, loại trừ custom audience; Advantage+ audience với tuổi
  từ–đến, giới tính, Detailed targeting dạng chip kèm Browse
  Demographics/Interests/Behaviours, thu hẹp AND, custom audience/Lookalike;
  Audience size ước lượng thay đổi theo lựa chọn); Placements (Advantage+
  placements hoặc Manual placements theo từng nền tảng Facebook/Instagram/
  Messenger/Audience Network/Threads & WhatsApp, tick từng bề mặt, chọn thiết
  bị và hệ điều hành, chỉ Wi-Fi); thẻ mới Optimisation & delivery (sự kiện tối
  ưu hoá theo từng mục tiêu, Dataset/Pixel, Cost controls, Attribution setting
  + Attribution model). Mọi trường kèm dòng giải thích tiếng Việt và tự lưu
  vào bản nháp.
- Tuỳ chọn Advantage+ ↔ setup thường chuyển đổi thật ở mọi cấp: Advantage+
  audience (bật: chế độ gợi ý; tắt: hiện đầy đủ trường manual), Advantage+
  placements (bật: chỉ xem trước, bị khoá; tắt: tick tay từng nền tảng/bề mặt),
  các công tắc Advantage+ sales/leads/app campaign, iOS 14+, Dynamic creative,
  Advantage+ catalogue ads, thẻ Advantage+ creative mới ở cấp quảng cáo
  (5 nâng cấp), hộp thoại chọn setup Recommended/Manual áp thật vào bản nháp;
  Estimated audience size tự tính lại theo chế độ.
- Cây Browse Detailed targeting đầy đủ đúng taxonomy Ads Manager: Demographics,
  Interests (9 nhóm), Behaviors — gần 200 mục con tick chọn được, kèm ô tìm
  kiếm, quy mô ước lượng từng mục, chọn xong thành chip trong ô targeting và
  tính vào Audience size.
- Nút "Xuất file Word" ở từng chiến dịch trong bảng Campaigns và trong editor
  3 bước: nhập họ tên học viên rồi tải thẳng file .docx chứa toàn bộ setup
  chiến dịch/nhóm quảng cáo/quảng cáo kèm ngày xuất.
- Bước Ad có đủ 2 lựa chọn Create new ad (thêm trường Headline, Description,
  CTA) và Use existing post với 5 bài đăng demo mẫu của Page — chọn bài nào
  nội dung bài đó điền vào quảng cáo và hiện trong Ad preview, chuyển đổi qua
  lại và lưu bản nháp.

## v1.0.0 — 15/11/2026 23:36 (+07:00) — bản tĩnh
- Bản đầu tiên: mô phỏng Facebook Ads Manager (3 tab Chiến dịch / Nhóm quảng
  cáo / Quảng cáo, editor 3 bước theo từng mục tiêu, 4 preset cột), 19 khối
  Tối ưu & Đề xuất, 15 case tình huống thực tế với campaign đang chạy tương
  ứng, 3 bài tập brief, thuật ngữ, banner TEST ENVIRONMENT. Không kết nối Meta,
  không chạy quảng cáo thật.
