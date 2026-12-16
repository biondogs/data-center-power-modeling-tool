// Renders build/icon.png (1024x1024); electron-builder derives .icns/.ico from it.
import path from 'node:path';
import sharp from 'sharp';

const svg = `<svg xmlns="http://www.w3.org/2000/svg" width="1024" height="1024" viewBox="0 0 1024 1024">
  <defs>
    <linearGradient id="bg" x1="0" y1="0" x2="1" y2="1">
      <stop offset="0" stop-color="#1e3a8a"/><stop offset="1" stop-color="#0f172a"/>
    </linearGradient>
  </defs>
  <rect x="64" y="64" width="896" height="896" rx="200" fill="url(#bg)"/>
  <g fill="#334155">
    <rect x="232" y="300" width="400" height="96" rx="20"/>
    <rect x="232" y="464" width="400" height="96" rx="20"/>
    <rect x="232" y="628" width="400" height="96" rx="20"/>
  </g>
  <g fill="#38bdf8">
    <circle cx="290" cy="348" r="18"/><circle cx="290" cy="512" r="18"/><circle cx="290" cy="676" r="18"/>
  </g>
  <path d="M752 232 L612 552 H712 L660 792 L824 448 H720 Z" fill="#facc15"/>
</svg>`;

const out = path.join(process.cwd(), 'build', 'icon.png');
await sharp(Buffer.from(svg)).png().toFile(out);
console.log(`wrote ${out}`);
