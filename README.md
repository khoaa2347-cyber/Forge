# Thợ Rèn Hầm Mỏ 3D — Tài Liệu Chuyển Giao & Hướng Dẫn Tiếp Tục Phát Triển (AI Handoff)

> Tài liệu này được viết để **bạn** dễ dàng mang dự án sang các AI khác (**Claude, Claude Code, ChatGPT, Codex, Cursor, Windsurf...**) và giúp AI mới hiểu ngay kiến trúc, quy tắc, vị trí file và thông số hiện tại của game mà không làm hỏng những phần đã hoàn thiện.

---

## PHẦN 1: HƯỚNG DẪN CHUYỂN DỰ ÁN SANG AI KHÁC (CHO NGƯỜI DÙNG)

Các AI bên ngoài không thể truy cập trực tiếp vào phiên trò chuyện này, nhưng bạn có thể chuyển toàn bộ dự án sang trong **2 phút** theo 1 trong 2 cách sau:

### Cách 1: Dùng công cụ AI đọc toàn bộ dự án (Khuyên dùng — Mạnh nhất)
Phù hợp với **Claude Code, Cursor, Windsurf, GitHub Copilot, OpenAI Codex CLI**:

1. **Xuất mã nguồn từ AI Studio:**
   - Mở **Menu / Settings** của dự án trong AI Studio.
   - Chọn **Push to GitHub** (đẩy lên kho GitHub cá nhân) **hoặc** **Download / Export ZIP** rồi giải nén ra một thư mục trên máy tính.
2. **Mở dự án trong công cụ AI mới:**
   - Với **Cursor / Windsurf / VS Code + Copilot**: Chọn `File -> Open Folder...` trỏ vào thư mục dự án (nơi có file `README.md` và `build.gradle.kts`).
   - Với **Claude Code / Codex CLI**: Mở Terminal tại thư mục dự án và chạy `claude` hoặc `codex`.
3. **Nhắn câu mở đầu để AI đọc ngữ cảnh trước khi sửa:**
   > *"Hãy đọc kỹ file `README.md` để nắm toàn bộ kiến trúc dự án game Thợ Rèn Hầm Mỏ 3D, sau đó thực hiện yêu cầu tiếp theo của tôi: [ghi yêu cầu của bạn]."*

---

### Cách 2: Dùng Claude Web hoặc ChatGPT Web
Nếu bạn chỉ dùng trình duyệt web (không cài IDE trên máy):

- **Cách 2A — Kết nối GitHub (khuyên dùng nếu có):**
  1. Đẩy dự án từ AI Studio lên **GitHub**.
  2. Trong **Claude Projects** (hoặc **ChatGPT** có kết nối GitHub), gắn kho GitHub của bạn vào cuộc trò chuyện.
  3. Nhắc AI đọc `README.md` trước khi đưa ra thay đổi.
- **Cách 2B — Upload file ZIP / từng file:**
  1. Tải ZIP dự án về máy.
  2. Upload file `README.md` + các file liên quan trực tiếp tới tính năng bạn muốn sửa (xem bảng bản đồ file ở Phần 2 bên dưới), rồi bảo AI trả về code sửa hoặc tải lại lên mã nguồn.

### Cách build ra file APK cài điện thoại khi làm bên ngoài
- Mở dự án bằng **Android Studio** và bấm **Run** (hoặc `Build -> Build APK(s)`).
- Hoặc chạy lệnh trong terminal tại thư mục gốc:
  ```bash
  ./gradlew :app:assembleDebug
  ```
  File APK đầu ra nằm tại `app/build/outputs/apk/debug/app-debug.apk`.

---

## PHẦN 2: BẢN ĐỒ KIẾN TRÚC DỰ ÁN (DÀNH CHO AI MỚI)

### 1. Tổng quan kỹ thuật
- **App ID:** `com.aistudio.forgemine3d.kxrvtq` | **Namespace:** `com.example`
- **Tên ứng dụng:** `Thợ Rèn Hầm Mỏ 3D` (`app/src/main/res/values/strings.xml`)
- **Nền tảng:** Ứng dụng Android (Kotlin + Jetpack Compose) bọc **WebView** tải game 3D **Three.js (ES Modules thuần, không dùng bundler/Webpack/Vite)** qua `https://appassets.androidplatform.net/assets/index.html`.
- **Giao tiếp Android <-> Web:** `AndroidBridge` trong `MainActivity.kt` (`setFullscreen`, `isFullscreen`, `isAndroidApp`, `saveSettingsJson`, `loadSettingsJson`, `vibrate`).
- **Ngôn ngữ hiển thị:** 100% **Tiếng Việt**.

### 2. Cấu trúc thư mục & File trọng tâm

| Đường dẫn | Vai trò |
| :--- | :--- |
| `app/src/main/java/com/example/MainActivity.kt` | Vỏ Android Compose, cấu hình `WebView`, `shouldInterceptRequest` phục vụ assets từ APK, `ensureWebViewCacheDirectories`, `AndroidBridge`, vòng đời `onPause`/`onDestroy`. |
| `app/src/main/AndroidManifest.xml` | Quyền `VIBRATE`, `INTERNET`, `ACCESS_NETWORK_STATE`, khóa màn hình ngang `sensorLandscape`. |
| `app/src/main/assets/index.html` | Toàn bộ DOM HUD, thanh công cụ, cửa hàng, rương đồ, cài đặt, modal tử vong, Test Panel. |
| `app/src/main/assets/css/style.css` | Giao diện HUD gọn bên trái, thanh sinh tồn mảnh, la bàn, menu RPG, điều khiển cảm ứng mobile. |
| `app/src/main/assets/js/main.js` | Vòng lặp game (`requestAnimationFrame`), khởi tạo scene, kết nối UI <-> World <-> Controls <-> Multiplayer. |
| `app/src/main/assets/js/state.js` | Quản lý trạng thái game (`GameState`), lưu/tải `localStorage`, tiền vàng, nợ theo ngày, nâng cấp chỉ số, kho đồ, công thức, cấp bậc. |
| `app/src/main/assets/js/data.js` | Hằng số dữ liệu: các tầng mỏ, quặng, vũ khí, áo giáp, vật phẩm thám hiểm, mốc nợ. |
| `app/src/main/assets/js/controls.js` | Điều khiển góc nhìn FPS (`FPSController`), di chuyển, chạy/ngồi/nhảy, stamina, HP/oxy/dầu/pin đèn, ragdoll, animation kết liễu, tương tác vật thể, cầm vật phẩm hai tay. |
| `app/src/main/assets/js/world.js` | Quản lý không gian Xưởng Rèn & Tầng Mỏ (`World`), va chạm vật thể xưởng (bàn, đe, thùng gỗ, giường, lò rèn), thang máy, ánh sáng, cập nhật quái. |
| `app/src/main/assets/js/voxel_cave.js` | Sinh hang động voxel theo `worldSeed` (nhánh chính, ngã rẽ, phòng lớn, dung nham, khí lưu huỳnh, hàm SDF `getCaveSdfAtWorld`). |
| `app/src/main/assets/js/screamer_ai.js` | Trí tuệ nhân tạo quái **Kẻ Hét (Screamer)**: tuần tra A* trên lưới hang động, né tường/đá, tầm nhìn, choáng do đèn pin quay tay, rượt đuổi & tấn công. |
| `app/src/main/assets/js/screamer_entity.js` | Dựng hình 3D + procedural texture + animation cho Kẻ Hét (`walk`, `roar`, `lunge`, `attack`, `stunned`, `finisher`). |
| `app/src/main/assets/js/ui.js` | Cập nhật HUD, túi đồ, rương, cửa hàng, bảng nâng cấp, thông báo toast/banner, điều khiển cảm ứng. |
| `app/src/main/assets/js/menu_ui.js` | Menu chính (Chơi mới, Tiếp tục, Chơi mạng, Chế độ Test Mode), Cài đặt, HUD Layout Editor. |
| `app/src/main/assets/js/forge_stage.js` | Sân khấu rèn vũ khí 3D 6 bước (nung, rót khuôn, đập phôi, mài, lắp cán, hoàn thiện) + `forge_stage_helpers.js`, `forge_ui.js`. |
| `app/src/main/assets/js/meshes.js` | Tạo mesh 3D công cụ, đèn lồng, đèn pin quay tay, vật phẩm rơi/đặt. |
| `app/src/main/assets/js/audio.js` | Hệ thống âm thanh Web Audio API tổng hợp theo thời gian thực. |
| `app/src/main/assets/js/icons.js` | Toàn bộ SVG icon dùng trong UI (thay thế emoji Unicode). |
| `app/src/main/assets/js/multiplayer.js` | Đồng bộ chơi mạng (P2P / WebSocket). |
| `app/src/main/assets/js/*_asset.js`, `glb_loader.js`, `gltf_weapon_builder.js` | Dữ liệu & trình dựng model 3D các loại vũ khí. |
| `app/src/main/assets/js/kopi_miner.js` | NPC/nhân vật phụ trong hệ thống thợ mỏ. |

---

## PHẦN 3: THÔNG SỐ CƠ CHẾ HIỆN TẠI (QUAN TRỌNG KHI CÂN BẰNG)

Để AI mới không vô tình chỉnh lệch các cơ chế đã tinh chỉnh kỹ:

1. **Di chuyển & Thể lực (`controls.js`, `state.js`):**
   - Tốc độ đi bộ gốc: `5.6 * (1 + moveSpeedLv * 0.08)` m/s.
   - Tốc độ chạy nước rút: `1.8x` tốc độ đi bộ (`10.08 m/s` ở cấp 0).
   - Thể lực tối đa: `200`; chạy tiêu hao `15/giây`; nhảy tốn `10` (chặn nhảy nếu thể lực `< 10`); hồi `10.5/giây` khi đi bộ và `21/giây` khi đứng yên.
   - Theo dõi tổng stamina chạy nước rút đã tiêu hao qua `totalSprintStaminaSpent` -> truyền `sprintStaminaSpent` sang `screamer_ai.js`.

2. **Quái vật Kẻ Hét (`screamer_ai.js`):**
   - Xuất hiện theo hạt giống `worldSeed` ở tầng 3 hoặc 4 (`getScreamerTierForSeed`).
   - **Tầm phát hiện (`_canSeePlayer`):** Góc nhìn phía trước `150°` (không nghe tiếng động), tầm xa `25m` bình thường, `27m` khi bật đèn lồng/đèn pin, `21m` khi ngồi trong tối.
   - **Tốc độ truy đuổi (`chaseSpeed`):** `1.60x` tốc độ đi bộ của người chơi (`8.96 m/s` ở cấp 0 — chậm hơn mức tăng tốc chạy của người chơi 25%).
   - **Điều kiện cắt đuôi:** Khoảng cách `> 30m` (`CHASE_BREAK_DIST = 30.0`) **HOẶC** người chơi tiêu hao cộng dồn đủ `150` stamina chạy nước rút trong chính cuộc rượt đuổi đó (`CHASE_STAMINA_BREAK_SPENT = 150.0`). Nếu chạy hết thanh nhưng chưa tiêu hao đủ 150 stamina kể từ lúc bị phát hiện, quái vẫn đuổi tiếp.
   - **Làm choáng bằng đèn pin quay tay:** Rọi tia đèn pin vào đầu/ngực trong `< 10m`, lệch tâm ngắm `< 25°`, không bị che trong `0.4s` -> Choáng `2.5s`, sau đó miễn nhiễm choáng `25s`.
   - **Tấn công & Chống khóa cứng:** Đánh trúng gây `35` sát thương, hất văng ragdoll `1.75s` + người chơi nhận `3.5s` bất tử sau khi đứng dậy; Kẻ Hét đứng im `2.0s` (`hit_freeze`), hồi chiêu đánh `>= 2.8s` (`2.95s`).
   - **Tìm đường & Chống xuyên tường:** Tìm đường ngắn nhất A* trên `cave.floorMask` (`_findShortestCavePath`), tuần tra lặp theo chu kỳ điểm ngẫu nhiên cách `60–120m`, kiểm tra va chạm phân đoạn chống xuyên tường (`SCREAMER_WALL_CLEARANCE = 0.64`).

3. **Giao diện (HUD) & Hồi sinh:**
   - Cụm HUD bên trái làm gọn bán trong suốt: 1 hàng thông tin trên cùng, vòng HP nhỏ gọn bên dưới, thanh oxy/dầu/pin mảnh (chỉ hiện thanh đèn khi đang cầm).
   - Khi chết trong mỏ (chế độ thường), hồi sinh sẽ đưa người chơi về Xưởng Rèn an toàn và đặt lại trạng thái Kẻ Hét về tuần tra (`onExitToWorkshop`). Riêng hồi sinh tại chỗ trong Test Mode đẩy quái ra xa khỏi người chơi.

---

## PHẦN 4: QUY TẮC BẮT BUỘC CHO AI KHI CHỈNH SỬA

1. **Không sửa/tạo `local.properties`**, không xóa hoặc thay đổi `signingConfigs` trong `build.gradle.kts`.
2. **Không dùng ký tự Unicode Emoji** trong UI (`index.html`, `ui.js`, `menu_ui.js`); dùng SVG từ `icons.js`. Toàn bộ chữ hiển thị phải là **tiếng Việt**.
3. **CSS trên Android WebView:** Không dùng đơn vị `vh`/`dvh` gây vỡ layout khi bàn phím/thanh hệ thống ẩn hiện; dùng `%`, `clamp()`, `px` và `env(safe-area-inset-*)`.
4. **Kiểm tra nhanh logic JS bằng Node ESM** trước khi build APK (vì các file trong `app/src/main/assets/js/` là ES Modules thuần, có thể import kiểm tra trực tiếp bằng `node --input-type=module`).
5. **Kiểm tra build Android:** Chạy `./gradlew :app:assembleDebug` để đảm bảo cả phần Kotlin (`MainActivity.kt`) và assets đều đóng gói sạch lỗi.
