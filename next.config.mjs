/** @type {import('next').NextConfig} */
export default {
  reactStrictMode: false, // the pages attach plain DOM code once, as in the approved design
  poweredByHeader: false,
  agentRules: false,
  experimental: { agentUpgrade: false },
  // Node-only packages used by the relayer. They are loaded at run time, not bundled.
  serverExternalPackages: ['snarkjs', '@semaphore-protocol/group', '@semaphore-protocol/identity', 'ffjavascript'],
  outputFileTracingIncludes: {
    '/': ['./app/markup/*.html'],
    '/app': ['./app/markup/*.html'],
    '/api/*': ['./public/zk/*', './lib/**/*.js', './lib/contracts.json', './node_modules/snarkjs/**/*', './node_modules/ffjavascript/**/*', './node_modules/@semaphore-protocol/**/*'],
  },
  outputFileTracingExcludes: { '*': ['./lib/chain/*.gz', './node_modules/hardhat/**/*', './node_modules/@nomicfoundation/**/*', './node_modules/solc/**/*'] },
  headers: async () => [
    { source: '/(art|fonts|zk)/:path*', headers: [{ key: 'Cache-Control', value: 'public, max-age=604800' }] },
    { source: '/:path*', headers: [{ key: 'X-Content-Type-Options', value: 'nosniff' }, { key: 'Referrer-Policy', value: 'no-referrer' }, { key: 'X-Frame-Options', value: 'SAMEORIGIN' }] },
  ],
};
