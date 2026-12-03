// Writes the contact card: public/emilio-gappa.vcf (download) and public/contact/qr.svg (a QR code that
// holds the same vCard, so a phone camera offers "Add contact" without loading anything).
// Run after changing `contact` in content/site.json: node scripts/build-contact.mjs
import { mkdirSync, readFileSync, writeFileSync } from 'node:fs';
import QRCode from 'qrcode';

const { contact: c } = JSON.parse(readFileSync(new URL('../content/site.json', import.meta.url), 'utf8'));

// vCard 3.0 is the version iOS, Android and Outlook all import. Escape , ; \\ and newlines in values.
const esc = (s) => String(s).replace(/\\/g, '\\\\').replace(/([,;])/g, '\\$1').replace(/\r\n?|\n/g, '\\n');
// Email and URLs go in unescaped, so they must be one plain line.
const plain = (s, re) => {
  if (!re.test(s)) throw new Error(`not a valid single-line value: ${s}`);
  return s;
};
const URI = /^https:\/\/[^\s]+$/;
const EMAIL = /^[^\s@]+@[^\s@]+\.[a-z]{2,}$/i;
// RFC 2426 2.6: lines longer than 75 octets are folded with CRLF + one space (ASCII content here).
const fold = (line) => line.length <= 75 ? line : line.match(/.{1,74}/g).join('\r\n ');
export function vcard(card) {
  return [
    'BEGIN:VCARD',
    'VERSION:3.0',
    `N:${esc(card.family)};${esc(card.given)};;;`,
    `FN:${esc(card.name)}`,
    `TITLE:${esc(card.title)}`,
    `NOTE:${esc(card.role)}`,
    `EMAIL;TYPE=INTERNET:${plain(card.email, EMAIL)}`,
    `URL:${plain(card.url, URI)}`,
    `X-SOCIALPROFILE;TYPE=linkedin:${plain(card.linkedin, URI)}`,
    `X-SOCIALPROFILE;TYPE=github:${plain(card.github, URI)}`,
    `ADR;TYPE=WORK:;;;${esc(card.place.split(',')[0].trim())};;;${esc(card.place.split(',').slice(1).join(',').trim())}`,
    'END:VCARD',
  ].map(fold).join('\r\n') + '\r\n';
}

const text = vcard(c);
writeFileSync(new URL('../public/emilio-gappa.vcf', import.meta.url), text);
mkdirSync(new URL('../public/contact/', import.meta.url), { recursive: true });
const svg = await QRCode.toString(text, { type: 'svg', errorCorrectionLevel: 'M', margin: 4, color: { dark: '#0b111b', light: '#e6ebf2' } });
writeFileSync(new URL('../public/contact/qr.svg', import.meta.url), svg);
console.log(`vcf ${text.length} bytes, qr.svg ${svg.length} bytes`);
