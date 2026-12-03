// Writes the contact card: public/emilio-gappa.vcf (download) and public/contact/qr.svg (a QR code that
// holds the same vCard, so a phone camera offers "Add contact" without loading anything).
// Run after changing `contact` in content/site.json: node scripts/build-contact.mjs
import { mkdirSync, readFileSync, writeFileSync } from 'node:fs';
import QRCode from 'qrcode';

const { contact: c } = JSON.parse(readFileSync(new URL('../content/site.json', import.meta.url), 'utf8'));

// vCard 3.0 is the version iOS, Android and Outlook all import. Escape , ; \\ and newlines in values.
const esc = (s) => String(s).replace(/\\/g, '\\\\').replace(/([,;])/g, '\\$1').replace(/\r?\n/g, '\\n');
export function vcard(card) {
  return [
    'BEGIN:VCARD',
    'VERSION:3.0',
    `N:${esc(card.family)};${esc(card.given)};;;`,
    `FN:${esc(card.name)}`,
    `TITLE:${esc(card.title)}`,
    `NOTE:${esc(card.role)}`,
    `EMAIL;TYPE=INTERNET:${card.email}`,
    `URL:${card.url}`,
    `X-SOCIALPROFILE;TYPE=linkedin:${card.linkedin}`,
    `X-SOCIALPROFILE;TYPE=github:${card.github}`,
    `ADR;TYPE=WORK:;;;${esc(card.place.split(',')[0].trim())};;;${esc(card.place.split(',').slice(1).join(',').trim())}`,
    'END:VCARD',
  ].join('\r\n') + '\r\n';
}

const text = vcard(c);
writeFileSync(new URL('../public/emilio-gappa.vcf', import.meta.url), text);
mkdirSync(new URL('../public/contact/', import.meta.url), { recursive: true });
const svg = await QRCode.toString(text, { type: 'svg', errorCorrectionLevel: 'M', margin: 2, color: { dark: '#0b111b', light: '#e6ebf2' } });
writeFileSync(new URL('../public/contact/qr.svg', import.meta.url), svg);
console.log(`vcf ${text.length} bytes, qr.svg ${svg.length} bytes`);
