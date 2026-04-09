/**
 * PDF 轉圖模組 (PDF Converter)
 * 將 PDF Buffer 轉換為 PNG 圖片 Buffer
 */
const sharp = require('sharp');

async function convertPdfToImages(pdfBuffer) {
  try {
    return await convertWithPoppler(pdfBuffer);
  } catch (err) {
    console.warn(`⚠️ pdf-poppler 不可用 (${err.message})，改用直傳策略`);
    return [];
  }
}

async function convertWithPoppler(pdfBuffer) {
  const pdfPoppler = require('pdf-poppler');
  const fs = require('fs');
  const path = require('path');
  const os = require('os');

  const tempDir = path.join(os.tmpdir(), `invoice_${Date.now()}`);
  const tempPdf = path.join(tempDir, 'input.pdf');

  try {
    fs.mkdirSync(tempDir, { recursive: true });
    fs.writeFileSync(tempPdf, pdfBuffer);

    await pdfPoppler.convert(tempPdf, {
      format: 'png', out_dir: tempDir, out_prefix: 'page', page: null, scale: 2048,
    });

    const pngFiles = fs.readdirSync(tempDir).filter(f => f.endsWith('.png')).sort();
    const buffers = [];
    for (const file of pngFiles) {
      const optimized = await sharp(path.join(tempDir, file)).png({ quality: 95 }).toBuffer();
      buffers.push(optimized);
    }
    console.log(`📄 PDF 轉換完成：${buffers.length} 頁`);
    return buffers;
  } finally {
    try { require('fs').rmSync(tempDir, { recursive: true, force: true }); } catch {}
  }
}

async function optimizeForVision(imageBuffer) {
  const metadata = await sharp(imageBuffer).metadata();
  if (metadata.width <= 2048 && metadata.height <= 2048) return imageBuffer;
  return sharp(imageBuffer).resize(2048, 2048, { fit: 'inside', withoutEnlargement: true }).png({ quality: 95 }).toBuffer();
}

module.exports = { convertPdfToImages, optimizeForVision };
