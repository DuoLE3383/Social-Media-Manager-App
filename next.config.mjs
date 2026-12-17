/** @type {import('next').NextConfig} */
const nextConfig = {
  output: 'standalone',
  experimental: { proxyClientMaxBodySize: '200mb' },
  serverExternalPackages: ['z-ai-web-dev-sdk'],
  typescript: { ignoreBuildErrors: true },
  // App also reachable at /100clip (and /100clip/*) — e.g. /100clip, /100clip/api/state
  async redirects() {
    return [{ source: '/dang', destination: '/', permanent: false }];
  },
  async rewrites() {
    return {
      beforeFiles: [
        { source: '/100clip', destination: '/' },
        { source: '/100clip/:path*', destination: '/:path*' },
      ],
    };
  },
};

export default nextConfig;
