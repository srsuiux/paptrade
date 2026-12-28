/** @type {import('next').NextConfig} */
const nextConfig = { reactStrictMode: false,
  // the game moved here; old links and open lessons (?run=) carry on
  async redirects() { return [
    { source: '/trade-practice-gamified', has: [{ type: 'query', key: 'run' }], destination: '/learn', permanent: false },
    { source: '/trade-practice-gamified', destination: '/predict', permanent: false },
  ]; } };
export default nextConfig;
