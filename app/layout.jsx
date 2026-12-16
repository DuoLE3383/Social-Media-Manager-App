import './globals.css';

export const metadata = {
  title: 'Huyen Bao Social — 100 Clip 15 Giây | Studio',
  description: 'Kế hoạch 100 clip 15 giây • 50 ngày • Xưởng tạo video AI, giọng đọc và ghép hoàn chỉnh.',
  icons: { icon: '/100clip/icon.svg' },
};

export default function RootLayout({ children }) {
  return (
    <html lang="vi">
      <body>{children}</body>
    </html>
  );
}
