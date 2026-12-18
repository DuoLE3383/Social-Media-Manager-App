// Số liệu tham chiếu 2026 (đọc từ báo cáo công khai, ngày 18/12/2026). Chỉ để so sánh tương đối.
export const BENCHMARKS = {
  asOf: '2026-12-18',
  // tỉ lệ tương tác trung bình = tương tác / lượt xem (Socialinsider 2026)
  er: { tiktok: 2.6, instagram: 0.45, youtube: 0.30 },
  commentsPerVideo: { tiktok: 50, instagram: 20, youtube: 10 },
  platforms: [
    { id: 'tiktok', name: 'TikTok', note: 'Dẫn đầu về tương tác và lượt xem cho kênh nhỏ; kênh dưới 2.000 người theo dõi có lượt xem gần gấp đôi Shorts.' },
    { id: 'instagram', name: 'Instagram Reels', note: 'Nhiều bình luận và chia sẻ nhất ở nhóm kênh lớn; "xem hai lần tính hai lượt" nên số lượt xem cao hơn trước.' },
    { id: 'youtube', name: 'YouTube Shorts', note: 'Tín hiệu chính là tỉ lệ vuốt bỏ (swipe-away) và giữ chân; lượt xem tính từ khung hình đầu, tiền chỉ tính "engaged views".' },
    { id: 'facebook', name: 'Facebook Reels', note: 'Từ 11/2025 Facebook thay "impressions" bằng "views"; quy mô lớn, hợp người xem 30+.' },
    { id: 'threads', name: 'Threads', note: 'Hợp câu chốt ngắn dạng chữ; đăng ảnh kèm caption để kéo người xem sang video.' },
  ],
  trends: [
    { t: 'Sống chậm lan rộng ở Gen Z và millennials: nhiều người giảm mạng xã hội để tìm cân bằng và ổn định (CNBC, qua Báo Văn Hóa).', url: 'https://baovanhoa.vn/doi-song/loi-song-cham-dang-lan-rong-trong-gioi-tre-toan-cau-204008.html' },
    { t: 'Video "một ngày năng suất" gây kiệt sức: người trẻ mệt vì lý tưởng hóa, nên nội dung dịu và thực tế có chỗ đứng (Tiền Phong).', url: 'https://tienphong.vn/post-1792714.html' },
    { t: 'Người xem Việt quay lại trải nghiệm xem có chủ đích: cần giữ chiều sâu thay vì chỉ giật gân (Vietcetera).', url: 'https://vietcetera.com/vn/hau-thoi-ky-mi-an-lien-khan-gia-viet-dang-tim-kiem-dieu-gi-tren-youtube' },
    { t: 'YouTube Shorts: thuật toán thử nhóm người xem nhỏ trước, vuốt bỏ nhiều thì dừng đẩy; 3 giây đầu quyết định (vidIQ).', url: 'https://vidiq.com/blog/post/youtube-shorts-algorithm/' },
    { t: 'Cách tính view đã đổi: YouTube tính từ khung hình đầu, nên xem thêm "engaged views" và thời gian xem, đừng chỉ nhìn số view (YouTube Blog).', url: 'https://blog.youtube/inside-youtube/engaged-views-youtube-explained/' },
    { t: 'TikTok trung bình ER 2,6% (2026), Reels 0,45%, Shorts 0,30%; bình luận/video lần lượt 50, 20, 10 (Socialinsider).', url: 'https://www.socialinsider.io/blog/instagram-reels-vs-tiktok/' },
    { t: 'Metricool 2026: TikTok dẫn đầu lượt xem cho kênh nhỏ; Reels nhiều bình luận, chia sẻ nhất (375.462 tài khoản).', url: 'https://metricool.com/short-video-social-media-engagement-benchmarks-2026/' },
  ],
};
