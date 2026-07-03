/** @type {import('next').NextConfig} */
const nextConfig = {
  reactStrictMode: true,
  // Static export for Capacitor (native Android/iOS WebView bundle)
  output: "export",
};

module.exports = nextConfig;
