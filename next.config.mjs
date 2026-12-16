/** @type {import('next').NextConfig} */
const nextConfig = {
  output: 'standalone',
  serverExternalPackages: ['z-ai-web-dev-sdk'],
  eslint: { ignoreDuringBuilds: true },
  typescript: { ignoreBuildErrors: true },
  // App also reachable at /100clip (and /100clip/*) — e.g. /100clip, /100clip/api/state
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
