/** @type {import('next').NextConfig} */
const nextConfig = {
  serverExternalPackages: ['pdfjs-dist', 'googleapis'],
  // pdf.js loads its worker at runtime; make sure Vercel ships it with every API route
  outputFileTracingIncludes: { '/api/**': ['./node_modules/pdfjs-dist/legacy/build/pdf.worker.mjs'] },
};
export default nextConfig;
