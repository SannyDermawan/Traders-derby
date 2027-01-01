import site from '../config/site.json' with { type: 'json' };
import './styles/style.css';

const home = site.site || (process.env.VERCEL_PROJECT_PRODUCTION_URL ? 'https://' + process.env.VERCEL_PROJECT_PRODUCTION_URL : 'http://localhost:3000');
export const metadata = {
  metadataBase: new URL(home),
  title: 'Traders Derby: win trading contests, keep your main wallet private',
  description: 'Win trading contests on Four.meme coins. Keep your main wallet private.',
  icons: { icon: '/art/m-orange.webp' },
  openGraph: { title: 'Traders Derby', description: 'Win trading contests on Four.meme coins. Keep your main wallet private.', images: ['/art/og.jpg'] },
  twitter: { card: 'summary_large_image' },
};
export const viewport = { width: 'device-width', initialScale: 1, themeColor: '#07080f' };

export default function Layout({ children }) {
  return (
    <html lang="en">
      <body>{children}</body>
    </html>
  );
}
