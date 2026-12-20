// Generate web and Android icons from the same MasterMoney vector artwork.
import { chromium } from 'playwright';
import { mkdir, readFile, writeFile } from 'node:fs/promises';

const web = new URL('../client/public/app-icons/', import.meta.url);
const android = new URL('../../android/res/drawable-xxxhdpi/', import.meta.url);
const mark = await readFile(new URL('master.svg', web), 'utf8');
// Standalone SVG images cannot depend on external symbols. Embed the same
// mark before the existing lettering in both horizontal logos.
const artwork = mark.split('</title>')[1].split('</svg>')[0].replace(/>\s+</g, '><').trim();
const word = await readFile(new URL('master-money.svg', web), 'utf8');
const inverse = word.replaceAll('#12204C', '#F6F8FF').replaceAll('#965600', '#FFCC67');
await writeFile(new URL('master-money-dark.svg', web), inverse);
for (const [name, source] of [['light', word], ['dark', inverse]]) {
  const lettering = source.split('</title>')[1].split('</svg>')[0];
  const logo = '<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 378 64" role="img" aria-label="MasterMoney"><title>MasterMoney</title>'
    + artwork + '<g transform="translate(80 12)">' + lettering + '</g></svg>';
  await writeFile(new URL('../../docs/brand/master-money-' + name + '.svg', import.meta.url), logo);
}
const browser = await chromium.launch();
try {
  const page = await browser.newPage();
  const images = await page.evaluate(async source => {
    const svg = new DOMParser().parseFromString(source, 'image/svg+xml').documentElement;
    const background = svg.querySelector('#background');
    const group = document.createElementNS(svg.namespaceURI, 'g');
    group.append(...svg.querySelectorAll(':scope > g'));
    svg.append(group);
    async function png(size, artworkSize, rounded = false) {
      const offset = (size - artworkSize) / 2;
      background.setAttribute('rx', rounded ? 14.5 * size / 64 : 0);
      svg.setAttribute('viewBox', '0 0 ' + size + ' ' + size);
      svg.setAttribute('width', size);
      svg.setAttribute('height', size);
      background.setAttribute('width', size);
      background.setAttribute('height', size);
      group.setAttribute('transform', 'translate(' + offset + ' ' + offset + ') scale(' + artworkSize / 64 + ')');
      const img = new Image();
      img.src = 'data:image/svg+xml,' + encodeURIComponent(new XMLSerializer().serializeToString(svg));
      await img.decode();
      const canvas = document.createElement('canvas');
      canvas.width = canvas.height = size;
      canvas.getContext('2d').drawImage(img, 0, 0);
      return canvas.toDataURL().split(',')[1];
    }
    // Regular PWA tiles keep their rounded corners. iOS and adaptive masks supply their own.
    const small = await png(192, 192, true);
    const large = await png(512, 512, true);
    const apple = await png(180, 180);
    const maskable = await png(512, 380);
    // 108 dp at xxxhdpi. Leave space for the launcher's mask and motion effects.
    background.remove();
    const foreground = await png(432, 244);
    return { small, large, apple, maskable, foreground };
  }, mark);
  await mkdir(android, { recursive: true });
  for (const [path, image] of [
    [new URL('wallet-180.png', web), images.apple],
    [new URL('wallet-192.png', web), images.small],
    [new URL('wallet-512.png', web), images.large],
    [new URL('wallet-maskable.png', web), images.maskable],
    [new URL('wallet_foreground.png', android), images.foreground],
  ]) await writeFile(path, Buffer.from(image, 'base64'));
} finally {
  await browser.close();
}
