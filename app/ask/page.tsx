import type { Metadata } from 'next';
import { AskPage } from '@/components/AskPage';
import { site } from '@/content/site';
import { askBudgetConfig } from '@/lib/ask/budget.mjs';
import { followupConfig } from '@/lib/ask/followup.mjs';
import { speakConfig } from '@/lib/ask/speak.mjs';

export const metadata: Metadata = {
  title: `${site.askPage.title} · gappa.me`,
  description: site.askPage.description,
  alternates: { canonical: '/ask' },
  openGraph: { title: site.askPage.title, description: site.askPage.description, url: 'https://gappa.me/ask', siteName: 'gappa.me', type: 'profile', images: [{ url: '/og.png', width: 1200, height: 630 }] },
};

export default function Ask() {
  const answersEnabled = Boolean(process.env.GEMINI_API_KEY?.trim()) && askBudgetConfig(process.env) !== null;
  const speechEnabled = answersEnabled && speakConfig(process.env) !== null;
  const followupEnabled = answersEnabled && followupConfig(process.env) !== null;
  return <AskPage answersEnabled={answersEnabled} speechEnabled={speechEnabled} followupEnabled={followupEnabled} />;
}
