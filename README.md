# Đấu Trường 2.0

## Chạy trên máy Windows

Dùng Node.js 24. Không cần cài thêm package. Trong PowerShell chạy

```powershell
Set-Location D:\ga
npm start
```

Mở http://127.0.0.1:3000/ trên máy này. Nếu máy chủ đang chạy, mở trang trực tiếp. Đừng mở index.html bằng file://. Địa chỉ 127.0.0.1 trên điện thoại sẽ trỏ đến chính điện thoại.

1. Lần đầu, mở file data/setup.key bằng trình soạn thảo trên máy chủ. Dán mã vào ô **Mã khởi tạo**, nhập tên đăng nhập, tên hiển thị và mật khẩu quản trị từ 10 đến 128 ký tự.
2. Sau khi tạo admin, máy chủ xoá file mã và đóng chức năng khởi tạo. Mỗi database có một admin. Lưu mật khẩu trong trình quản lý mật khẩu. Hiện chưa có chức năng tự khôi phục mật khẩu admin.
3. Vào **Quản lý tài khoản → Cấp tài khoản**. Giao tên đăng nhập và mật khẩu trực tiếp cho người dùng. Người nhận dùng ngay mật khẩu được cấp. Chỉ admin được đổi mật khẩu. Mật khẩu chỉ hiện lúc cấp hoặc đặt lại, không thể xem lại sau khi đóng cửa sổ.
4. Admin có thể khóa, mở khóa hoặc đặt lại mật khẩu. Máy chủ thu hồi phiên cũ khi khóa hoặc đổi mật khẩu. Người dùng không tự đăng ký, không được tạo tài khoản khác.
5. **Quản lý tài khoản → Lịch sử đăng nhập** hiển thị các lần đăng nhập thành công từ khi cập nhật, 50 lượt mỗi trang. Chỉ admin được xem.

## Thành phần và luồng dữ liệu

| Thành phần | Nhiệm vụ |
|---|---|
| frontend/ | HTML, CSS và JavaScript dùng chung máy tính và điện thoại. accounts.js gọi API cùng tên miền. |
| backend/server.cjs | Node.js phục vụ file giao diện, xử lý API, xác thực, phân quyền, phiên đăng nhập và lưu dữ liệu. |
| backend/workspace.cjs | Kiểm tra dữ liệu trước khi ghi, dùng chung frontend/rules.js để kiểm tra quy tắc. |
| backend/schema.sql | Tạo các bảng SQLite khi khởi động. |
| data/ga.sqlite | Dữ liệu thật khi chạy Node trực tiếp, nằm ngoài frontend. |
| deploy/Caddyfile, Dockerfile, compose.yaml | Cấu hình chạy trên một VPS Linux có tên miền. |
| legacy/ | Bản chạy trên trình duyệt trước đây, giữ riêng để lấy dữ liệu cũ. Không đưa lên VPS. |

Máy tính hoặc điện thoại → HTTPS → Caddy → Node.js → SQLite. Caddy tiếp nhận yêu cầu trên cổng 80 và 443. Node phục vụ giao diện tại / và API tại /api trên cùng tên miền. Không cần mua dịch vụ database hay hosting frontend riêng. Chạy một instance ứng dụng với ổ đĩa lưu bền.

- users lưu tài khoản, vai trò, trạng thái và mật khẩu đã băm bằng scrypt với salt riêng.
- sessions lưu mã phiên đã băm, liên kết tài khoản và thời điểm hết hạn sau 12 giờ. Trình duyệt giữ cookie HttpOnly, SameSite=Strict, có Secure khi chạy HTTPS.
- workspaces lưu một tài liệu JSON cho từng tài khoản, gồm danh sách giải, đội, chủ, số vòng, cân nặng, trận và kết quả. Bảng điểm tính từ kết quả. Admin quản lý tài khoản và có giải của riêng mình. Admin không tự động xem giải của người khác.
- Mỗi lần lưu gửi toàn bộ không gian, giới hạn yêu cầu 10 MB. Phiên bản revision ngăn ghi đè khi một máy khác đã lưu trước. Khi xung đột, ghi lại phần vừa nhập và tải lại trang trước khi sửa tiếp. Giao diện kiểm tra thay đổi mỗi 15 giây và khi quay lại cửa sổ. Khi đang mở hộp thoại, dữ liệu mới chưa áp vào giao diện.
- Chưa có phân quyền nhiều tài khoản cùng quản lý một giải hay tự gộp thay đổi đồng thời. Nếu cần nhiều người ghi kết quả cùng lúc, bước tiếp theo là phân quyền theo giải và tách thao tác ghi từng trận.
- Tên đội duy nhất trong mỗi giải. Các đội cùng tên chủ sau khi chuẩn hóa được tính là cùng một chủ. Hai người trùng tên nên thêm dấu hiệu phân biệt. Mỗi chủ có thể có nhiều đội.
- Xuất / Nhập hỗ trợ JSON, CSV, Excel và in. Tính năng Excel tải thư viện từ CDN, cần kết nối Internet.

## Đưa lên VPS

Chuẩn bị một VPS Linux có Docker Engine và Docker Compose, một tên miền hoặc tên miền con. Trỏ bản ghi A về IP của VPS. Nếu có AAAA, đảm bảo IPv6 cũng trỏ đúng máy. Cho phép truy cập TCP 80 và 443. Giữ cổng 3000 trong mạng Docker.

1. Giải nén ga-deploy.zip vào thư mục riêng trên VPS, ví dụ /opt/ga. Dùng cùng thư mục cho các lần cập nhật. Nếu chuyển thủ công, giữ cả .dockerignore và .env.example. Không đưa data, legacy hay mã khởi tạo của máy cá nhân vào gói.
2. Trong thư mục đó, tạo file .env có dòng DOMAIN=giai.tenmiencuaban.vn, thay bằng tên miền thật, không có https:// hoặc dấu / cuối.
3. Chạy các lệnh sau trên VPS.

```sh
docker compose config --quiet
docker compose up -d --build
docker compose ps
docker compose exec app cat /app/data/setup.key
```

4. Dùng mã vừa đọc tại trang HTTPS của tên miền thật để tạo admin trên VPS. Chỉ người quản trị xem mã. Nếu không mở được trang, kiểm tra DNS và chạy `docker compose logs --tail=100 proxy app`. Đường dẫn /api/health trả về {"ok":true} khi ứng dụng sẵn sàng.
5. Cập nhật bằng cách thay mã nguồn và chạy lại `docker compose up -d --build`. Giữ nguyên .env và tên dự án Compose. Volume ga_data được gắn vào /app/data, chứa ga.sqlite và các file WAL. Không dùng `docker compose down -v` khi cần giữ dữ liệu.

## Sao lưu và chuyển dữ liệu

- Trên máy local, chạy `npm run backup`. Bản sao SQLite nhất quán nằm trong data/backups.
- Trên VPS, chạy `docker compose exec app node backend/backup.cjs`. Chép bản sao ra ngoài VPS bằng `docker compose cp app:/app/data/backups ./backups` rồi lưu ở nơi riêng tư. Bản sao chứa tài khoản và phiên đăng nhập. Giới hạn quyền đọc và sao lưu định kỳ.
- Muốn khôi phục toàn bộ, dừng app, giữ riêng bộ file ga.sqlite, ga.sqlite-wal và ga.sqlite-shm hiện tại trước khi đặt bản sao vào thư mục dữ liệu với tên ga.sqlite. Không ghép WAL cũ với bản sao. Đảm bảo tiến trình Node có quyền ghi thư mục rồi khởi động lại.
- Chuyển riêng giải từ bản cũ bằng `node legacy/preview.cjs` trong thư mục D:\ga. Dùng đúng trình duyệt và địa chỉ http://127.0.0.1:4173/ trước đây, đăng nhập bản cũ, chọn **Xuất / Nhập → Tải bản sao**. Đăng nhập bản mới, chọn khôi phục JSON. Bản mới thêm giải từ bản sao. Không tự chuyển tài khoản, mật khẩu hay dữ liệu trình duyệt.
- Chuyển giải từ local lên VPS cũng dùng JSON. Hai database độc lập.

## Kiểm tra

Chạy `npm test` để kiểm tra quy tắc giao diện và vòng đời API với database tạm. Các tài khoản kiểm thử không được tạo trong database thật.

Tài liệu tham khảo về [lưu mật khẩu](https://cheatsheetseries.owasp.org/cheatsheets/Password_Storage_Cheat_Sheet.html) và [quản lý phiên](https://cheatsheetseries.owasp.org/cheatsheets/Session_Management_Cheat_Sheet.html) của OWASP.
