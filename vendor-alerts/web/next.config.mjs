/** @type {import('next').NextConfig} */
const nextConfig = {
  // The data files are read on the server only, so the current contracts never ship to demo visitors.
  outputFileTracingIncludes: { "/api/contracts": ["./data/**"], "/api/contracts/[id]": ["./data/**"] },
};
export default nextConfig;
