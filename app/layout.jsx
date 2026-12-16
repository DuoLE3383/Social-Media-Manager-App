import { Suspense } from 'react';
import './globals.css';

export const metadata = {
  title: 'Huyen Bao Sicial — 100 Clip 15 Giây | Studio',
  description: 'Kế hoạch 100 clip 15 giây • 50 ngày • Xưởng tạo video AI, giọng đọc và ghép hoàn chỉnh.',
};

export default function RootLayout({ children }) {
  return (
    <html lang="vi">
      <body>{children}</body>
    </html>
  );
}
