# random-wheel

Vòng quay ngẫu nhiên để chọn câu hỏi, tên hoặc thử thách từ danh sách bạn nhập — dùng khi chơi nhóm, họp lớp, tiệc tùng hoặc lúc cần chọn cho công bằng.

Trang đang chạy tại: https://hoanghieu2385.github.io/random-wheel/

![Giao diện vòng quay câu hỏi trên máy tính](assets/images/preview-desktop.png)

<p align="center">
  <img src="assets/images/preview-mobile.png" alt="Giao diện vòng quay câu hỏi trên điện thoại ở chế độ tối" width="260">
</p>

## Có gì

- Bấm vào ô danh sách là gõ ngay (mỗi dòng một câu); vòng quay chia đều và chọn ngẫu nhiên.
- Tự lưu danh sách, thời gian quay và cài đặt âm thanh trong trình duyệt.
- Gợi ý nhanh: **Tiền lì xì** và **Thật hay thách**.
- Xoá câu, xoá tất cả hoặc tải gợi ý đều có nút **Hoàn tác**; có nút xáo trộn danh sách.
- Chọn thời gian quay 3–5, 5–7 hoặc 7–10 giây; bật/tắt âm thanh.
- Toàn màn hình hoặc chế độ chỉ hiện vòng quay; hỗ trợ điện thoại, giao diện sáng/tối, bàn phím.
- Trang tĩnh, tự chứa, không dùng CDN hay thư viện ngoài; dữ liệu chỉ nằm trong trình duyệt của bạn.

## Cách dùng

1. Mở trang, nhập danh sách (mỗi dòng một câu) hoặc chọn gợi ý nhanh.
2. Bấm **QUAY** ở giữa vòng quay.
3. Kết quả hiện trong hộp thoại: bấm **Quay tiếp**, **Đóng** hoặc **Xoá câu này**.

## Cấu trúc

```text
random-wheel/
├── index.html                # Trang chính
├── assets/
│   ├── css/
│   │   └── index.css         # Giao diện
│   ├── js/
│   │   └── wheel.js          # Vòng quay, nhập/xoá/xáo trộn, lưu trữ, âm thanh
│   ├── sounds/
│   │   ├── spin.mp3          # Âm thanh khi quay
│   │   └── result.mp3        # Âm thanh khi có kết quả
│   ├── data/
│   │   ├── random_money.txt  # Gợi ý: Tiền lì xì
│   │   └── truth_dare.txt    # Gợi ý: Thật hay thách
│   └── images/
│       ├── preview-desktop.png # Ảnh minh hoạ trên máy tính
│       └── preview-mobile.png  # Ảnh minh hoạ trên điện thoại (chế độ tối)
└── README.md
```
