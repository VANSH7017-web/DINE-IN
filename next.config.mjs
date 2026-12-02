/** @type {import('next').NextConfig} */
const nextConfig = {
  transpilePackages: ["date-fns"],
  images: {
    remotePatterns: [
      { protocol: "https", hostname: "**.supabase.co" }
    ]
  }
};
export default nextConfig;
