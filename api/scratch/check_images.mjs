import sharp from 'sharp';
import path from 'path';

const assets = [
  'public/assets/Nakhlah_Logo.png',
  'public/assets/finTechHub-logo.png'
];

async function check() {
  for (const asset of assets) {
    const filePath = path.join(process.cwd(), asset);
    try {
      const metadata = await sharp(filePath).metadata();
      console.log(`${asset}: ${metadata.width}x${metadata.height}`);
    } catch (e) {
      console.error(`Error reading ${asset}: ${e.message}`);
    }
  }
}

check();
