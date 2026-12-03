import type { Metadata } from 'next';
import { LegalLine } from '@/components/LegalLine';

export const metadata: Metadata = {
  title: 'Privacy · Emilio Gappa',
  description: "Privacy notice for gappa.me and Emilio Gappa's personal tools.",
  alternates: { canonical: '/privacy.html' },
};

function H2({ children }: { children: React.ReactNode }) {
  return <h2 className="display mb-3 mt-12 text-3xl text-text">{children}</h2>;
}

const link = 'text-text underline decoration-stroke underline-offset-4 hover:decoration-[#4e85bf]';

export default function Privacy() {
  return (
    <main className="mx-auto max-w-2xl px-4 py-16 text-[15px] leading-relaxed text-muted sm:px-6 md:py-24">
      <a href="/" className="press inline-flex min-h-11 items-center rounded-full border border-stroke px-4 text-xs text-text">
        ← gappa.me
      </a>
      <h1 className="display mt-12 text-5xl leading-none text-text md:text-6xl">Privacy</h1>
      <p className="label mt-4">Last updated 3 December 2026</p>

      <H2>This website</H2>
      <p>
        gappa.me is a personal portfolio. It uses PostHog (EU servers) to count page views, CV download clicks, case study visits, walkthrough starts
        and completions, contact clicks, built-in terminal commands and Ask outcomes. Ask events contain the outcome category and entry point
        (for example the email signature or a QR code), never the question text.
        The site keeps analytics state in memory and respects your browser&apos;s Do Not Track setting.
      </p>
      <p className="mt-4">
        Portfolio search matches your query against a public index in your browser. When generated answers are available, the site&apos;s server
        function sends your question and matching passages from Emilio&apos;s public project write-ups to Google&apos;s Gemini API to write an answer.
      </p>

      <H2>Ask page (gappa.me/ask)</H2>
      <p>
        The chat on gappa.me/ask is an AI that answers as Emilio&apos;s digital persona; it is not Emilio writing. Unlike the Ask box on the home
        page, it keeps a record so Emilio can read what visitors want to know: each question, the answer the site gave, the time, how you arrived
        (email signature, QR code or direct link) and, only if you choose &quot;Use my name&quot;, the name you enter. No IP address is stored with
        it. The record sits in an Upstash Redis database on servers in the United States (US East), only Emilio can read it, and it is deleted
        automatically after 90 days. Pick &quot;Stay anonymous&quot; to leave your name out.
      </p>
      <p className="mt-4">
        To write a short summary of a longer conversation for Emilio, the questions of that conversation are sent to Google&apos;s Gemini API.
        When you press &quot;Listen&quot;, the text of that answer is sent to ElevenLabs (United States), which returns it as audio in Emilio&apos;s
        cloned voice; the site does not store the audio.
      </p>
      <p className="mt-4">
        If you leave your email address so Emilio can follow up, it is stored with that conversation under the same rules (US East, deleted
        with the conversation after at most 90 days), and Emilio receives one notification email about it, sent through Resend. The address is
        used only to reply to you.
      </p>
      <p className="mt-4">
        To limit abuse, the site also keeps daily counters keyed by a one-way hash of your network address; they are deleted within two days
        and are never stored with the conversation. To have a record deleted earlier, write to Emilio with the time of your visit.
      </p>

      <H2>gog-cli (Google sign-in)</H2>
      <p>
        gog-cli is a private command-line tool that only Emilio Gappa uses on his own computer to read his own Gmail, for example to save attachments. It
        requests read-only access. Data it reads stays on that computer; it is not sent to any server operated for this tool, not shared with third
        parties, not sold, and not used for advertising or to train AI models. Access can be revoked at any time at{' '}
        <a className={link} href="https://myaccount.google.com/permissions">
          myaccount.google.com/permissions
        </a>
        .
      </p>
      <p className="mt-4">
        The use of information received from Google APIs adheres to the{' '}
        <a className={link} href="https://developers.google.com/terms/api-services-user-data-policy">
          Google API Services User Data Policy
        </a>
        , including the Limited Use requirements.
      </p>

      <H2>Contact</H2>
      <p>
        Emilio Gappa ·{' '}
        <a className={link} href="mailto:emilio@gappa.me">
          emilio@gappa.me
        </a>
      </p>
      <LegalLine className="mt-16 border-t border-stroke pt-6" />
    </main>
  );
}
