type CaseMediaPath = `/work/${string}`;

export type CaseStudy = {
  slug: string;
  projectId: string;
  /** Shown after "Case study ·" in the page header. */
  context: string;
  title: string;
  summary: string;
  status: string;
  role: string;
  problem: readonly string[];
  contribution: readonly string[];
  decision: { title: string; choice: string; tradeoff: string };
  workflow: readonly string[];
  outcomes: readonly { title: string; detail: string }[];
  engineering: {
    /** Header label; defaults to "Engineering example · fictional inputs". */
    label?: string;
    title: string;
    summary: string;
    examples: readonly {
      title: string;
      fields: readonly { label: string; value: string }[];
      result: string;
    }[];
    verification: string;
    reproduce: string;
  };
  media?: {
    /** Section heading; defaults to "Product media". */
    title?: string;
    recording?: {
      src: CaseMediaPath;
      poster?: CaseMediaPath;
      captions?: CaseMediaPath;
      width: number;
      height: number;
      description: string;
    };
    screenshots?: readonly {
      src: CaseMediaPath;
      width: number;
      height: number;
      alt: string;
      caption: string;
      /** Spans both columns from the small breakpoint up. */
      wide?: boolean;
    }[];
  };
  /** Optional: a study without an interactive walkthrough skips that section. */
  demo?: { kind: 'gonder' | 'co-driver'; title: string; description: string };
  stack: readonly string[];
  evidenceNote: string;
  /** Extra links in the footer, next to "Discuss this project". */
  links?: readonly { label: string; href: string }[];
};

/** Publishable project facts. Fictional walkthrough values live in the demo helper. */
export const CASE_STUDIES: readonly CaseStudy[] = [
  {
    slug: 'gonder-operations',
    projectId: 'gonder-platform',
    context: 'Gonder Group',
    title: 'Turning operational rules into working software',
    summary: 'An operations platform and a facility-management portal for Gonder Group, taking quoting, costing and service workflows into two applications on Microsoft Azure.',
    status: 'Two applications in production',
    role: 'Product definition, architecture and delivery in the CEO Office. I directed AI-assisted implementation and independent code review.',
    problem: [
      'Facility services involve more than writing an offer. Costing rules, contracts, fleet exceptions and service tickets all need to remain understandable as a job moves between people.',
      'The challenge was to translate established operating and pricing rules into software while giving different roles the access and review steps their work requires.',
    ],
    contribution: [
      'I defined the product scope and workflows, chose the application architecture, and directed implementation and review with coding agents.',
      'For the operations platform, I worked on quoting and costing, a deterministic calculation engine, role-based access and fleet checks. Reference calculations and golden tests made changes to pricing rules inspectable.',
      'For the facility-management portal, I directed the path from the initial concept to contract-deadline tracking, AI-assisted extraction from PDFs, ticket intake and inspection reports, including the move to Azure.',
    ],
    decision: {
      title: 'Keep pricing rules deterministic and reviewable',
      choice: 'I translated the established costing workbook into explicit calculation rules and checked them against reference cases. AI can assist with documents and implementation; the pricing calculation remains a repeatable computation.',
      tradeoff: 'Changing a pricing rule also means maintaining its reference checks. That extra work makes a changed total explainable and gives reviewers a way to catch a rule being applied to the wrong item.',
    },
    workflow: ['Capture the work', 'Calculate with rules', 'Review the result', 'Hand off the job'],
    outcomes: [
      { title: 'Two applications on Azure', detail: 'The operations platform handles quoting, costing and fleet workflows. The facility-management portal covers contracts and service work. Both are in production on Microsoft Azure.' },
      { title: 'Repeatable costing checks', detail: 'Established calculation rules can be checked against reference results when the software changes. This provides a concrete review mechanism for pricing logic.' },
      { title: 'Exceptions reach a person', detail: 'Fuel-card checks surface transactions for investigation. Contract deadlines, tickets and inspection reports have dedicated workflows in the customer portal.' },
    ],
    engineering: {
      title: 'Catch a missing charge with a reference calculation',
      summary: 'I used reference cases to compare the costing engine with an established workbook. This fictional quote shows how the same check can pinpoint a missing setup fee.',
      examples: [
        {
          title: 'Reference calculation',
          fields: [
            { label: 'Three visits at €85', value: '€255' },
            { label: 'Materials allowance', value: '€72' },
            { label: 'Setup and checks', value: '€45' },
          ],
          result: 'Expected total €372',
        },
        {
          title: 'Simulated omission',
          fields: [
            { label: 'Three visits at €85', value: '€255' },
            { label: 'Materials allowance', value: '€72' },
            { label: 'Setup and checks', value: 'Omitted' },
          ],
          result: 'Incorrect total €327',
        },
      ],
      verification: 'Comparing the lines isolates the missing setup fee and explains the €45 difference. The portfolio’s automated check compares each line and the total against the fixed reference.',
      reproduce: 'Set the walkthrough to three visits and check for €372 before reviewing the quote.',
    },
    demo: {
      kind: 'gonder',
      title: 'From a work item to a reviewed quote',
      description: 'Change a quantity, inspect the calculation, then mark the example as reviewed. All work items, rates and amounts are invented for this walkthrough.',
    },
    stack: ['Next.js', 'TypeScript', 'PostgreSQL', 'Entra ID', 'Microsoft Azure'],
    evidenceNote: 'This case study describes employer work in general terms. The walkthrough uses fictional data and simplified rules; it is a demonstration of the workflow, not a company pricing tool.',
  },
  {
    slug: 'co-driver',
    projectId: 'co-driver',
    context: 'Co-Driver',
    title: 'An assistant that waits for your approval',
    summary: 'Co-Driver is a private AI assistant and personal CRM for message triage, meeting briefs and reply drafts. Its central design decision is to keep the authority to act with the person using it.',
    status: 'Native iOS app in internal TestFlight testing',
    role: 'Product owner and architect. I defined the scope, interaction model and approval boundaries, then directed AI-assisted implementation and review.',
    problem: [
      'An assistant needs enough context to sort messages, prepare a useful meeting brief and suggest a reply. Reading that context and taking an action are different responsibilities.',
      'The product challenge was to make preparation useful while preserving a deliberate decision at the moment a draft becomes an action.',
    ],
    contribution: [
      'I defined the personal assistant and CRM product: cross-channel triage, meeting preparation, draft replies and a native iOS front door.',
      'I chose a Reader / Planner / Executor architecture with device-signed approvals. Preparing a suggested action does not, by itself, authorize the executor to carry it out.',
      'I directed the TypeScript and SwiftUI implementation and independent review of changes, with internal TestFlight builds for the iOS app.',
    ],
    decision: {
      title: 'Put an explicit approval between a plan and an action',
      choice: 'I separated reading and planning from execution. The product requires each action to be approved and signed on the phone before it can proceed.',
      tradeoff: 'A person has to take an extra step before an action runs. In exchange, the assistant can help with preparation while the user retains control over what actually happens.',
    },
    workflow: ['Read the context', 'Prepare a draft', 'Approve on the phone', 'Execute the action'],
    outcomes: [
      { title: 'Preparation becomes a reviewable action', detail: 'Message triage, meeting briefs and reply drafts are part of one product flow, ending in an action the user can inspect before approving.' },
      { title: 'A concrete boundary for automation', detail: 'The device-approval requirement separates an AI proposal from permission to act. A native iOS interface makes that approval a first-class part of the product.' },
      { title: 'A native app in TestFlight', detail: 'The iOS app has reached internal TestFlight testing, providing a native interface for the assistant and its approval workflow.' },
    ],
    engineering: {
      title: 'Require a new approval when a draft changes',
      summary: 'I separated preparation, approval and execution so the user can review the specific action they authorize. This browser example exercises that boundary with a fictional reply.',
      examples: [
        {
          title: 'After approval',
          fields: [
            { label: 'Current reply', value: 'Thursday at 14:00' },
            { label: 'Approved reply', value: 'Thursday at 14:00' },
          ],
          result: 'Completion enabled',
        },
        {
          title: 'After an edit',
          fields: [
            { label: 'Current reply', value: 'Friday at 10:00' },
            { label: 'Approved reply', value: 'Approval cleared' },
          ],
          result: 'Completion blocked',
        },
      ],
      verification: 'The portfolio’s automated checks cover attempts to complete before approval and after editing an approved reply. A new review and simulated approval enable completion again.',
      reproduce: 'Approve the sample reply, edit its text, and check that the completion button becomes disabled.',
    },
    demo: {
      kind: 'co-driver',
      title: 'A draft is a proposal until you approve it',
      description: 'Walk through a fictional reply. Edit the sample draft, review the proposed action and simulate phone approval. The demo stays in this browser and sends no messages.',
    },
    stack: ['TypeScript', 'SwiftUI', 'PostgreSQL', 'Claude API'],
    evidenceNote: 'The product requires a device-signed approval. This walkthrough simulates that step with local UI state; its message and recipient are fictional.',
  },
];

/**
 * Drafts render at /work/<slug> with noindex, but stay out of the sitemap, the home page rows and the Ask index
 * (all three read CASE_STUDIES). To publish one, move it into CASE_STUDIES and rebuild the index.
 */
export const DRAFT_CASE_STUDIES: readonly CaseStudy[] = [
  {
    slug: 'honest-odds-study',
    projectId: 'honest-odds',
    context: 'honest-odds',
    title: 'Does a 20-cent contract come true 20% of the time?',
    summary: 'A calibration study of 2,946 resolved Polymarket markets. I compared available price snapshots 30, 7 and 1 days before resolution with what happened, then tested whether a rule fitted on older markets could have made money on newer ones after costs.',
    status: 'Study public on GitHub · forward test since 2 December 2026',
    role: 'Sole author. I set the question and the method, built the data pipeline and the analysis, and wrote up the results. Code, tests and data are public under the MIT licence.',
    problem: [
      'A Polymarket contract pays $1 if the event happens. A price of 20 cents is the market saying the chance is about 20%. With enough resolved markets, you can check whether that holds.',
      'Studies of racetrack betting describe a favourite-longshot bias: cheap longshots are overpriced. I wanted to know whether Polymarket shows it, where its prices are least reliable, and whether a simple correction would have paid out of sample once spread and fees are counted.',
    ],
    contribution: [
      'I listed 313,647 closed markets with at least USD 20,000 in volume from the public Gamma and CLOB APIs. 18,734 of them were clean Yes/No markets open for at least 31 days. Of a seeded random sample of 3,000, 54 had no eligible snapshots, including 52 with no price history.',
      'The remaining 2,946 markets contributed at least one of 8,559 snapshots. I took the last price at or before each of the 30-, 7- and 1-day cutoffs, skipping missing prices and prices more than two days older than the cutoff. Tests check that no later price leaks in. Calibration is measured with Brier scores, a Murphy decomposition and a logistic regression of the outcome on logit(price), with standard errors clustered by market.',
      'The whole analysed dataset is committed as a 110 KB file, so every table and figure rebuilds offline with one command.',
    ],
    decision: {
      title: 'Split by date, not at random',
      choice: 'A random train/test split would let the correction learn from markets that resolved after the bets it is scored on. I split at 1 April 2026, the 60th percentile of resolution dates. The mapping is fitted only on markets that resolved before that day, and a test bet counts only if its price snapshot and its resolution fall on or after it. Markets that straddle the date are dropped.',
      tradeoff: 'That leaves one test window of about six months: 1,117 markets at 7 days, 283 of which got a bet. The intervals are wide, and the result depends on the split date. The README says both.',
    },
    workflow: ['List resolved markets', 'Price 30, 7 and 1 days out', 'Fit before 1 April', 'Bet after 1 April'],
    outcomes: [
      { title: 'Prices are close to calibrated', detail: 'At 30 days the calibration slope is 0.999 (SE 0.040), where 1.0 is calibrated. At 7 and 1 days it is 1.09 and 1.11: prices are slightly too moderate. Reliability is 0.0004 to 0.0011 against resolution of 0.07 to 0.11, so almost all of the forecast skill is in telling events apart.' },
      { title: 'No favourite-longshot bias', detail: 'Contracts under 5% resolve Yes about as often as their price says. At 7 days, contracts priced between 10% and 20% came true 18.2% of the time against an average price of 14.0%. If anything, longshots were slightly underpriced.' },
      { title: '+0.047 per contract, and zero is still inside the interval', detail: 'The 7-day rule, betting whenever its expected profit after costs is above zero, made +0.047 per contract over 283 out-of-sample bets, with a 95% interval of -0.002 to +0.099. No interval after costs excludes zero. For the forward test I kept the same decision rule and refit the calibration coefficients on all 2,863 historical 7-day snapshots. On 2 December 2026 I froze that fit and started logging its picks on live markets before they resolve. Paper trading only; the first verdict comes after 300 resolved picks.' },
    ],
    engineering: {
      label: 'Engineering example · study data',
      title: 'Counting costs moves the interval below zero',
      summary: 'The rule buys whichever side has the higher expected profit. Here it bets only when that expected profit is above 0.02 per contract. Counting costs in the same test window changes which bets qualify and how much they earn, shifting the lower bound.',
      examples: [
        {
          title: 'With costs',
          fields: [
            { label: 'Bets', value: '185' },
            { label: 'Mean per contract', value: '+0.029' },
            { label: '95% CI', value: '-0.034 to +0.093' },
            { label: 'Hit rate', value: '63%' },
          ],
          result: 'Interval includes zero',
        },
        {
          title: 'Frictionless',
          fields: [
            { label: 'Bets', value: '249' },
            { label: 'Mean per contract', value: '+0.054' },
            { label: '95% CI', value: '+0.001 to +0.110' },
            { label: 'Hit rate', value: '59%' },
          ],
          result: 'Interval just clears zero',
        },
      ],
      verification: '7-day horizon, 1,117 test markets from 1 April 2026. Costs are a 1 cent half-spread on entry and a 2% fee on winnings. Intervals are cluster bootstraps over markets.',
      reproduce: 'Run uv sync, then uv run pmcal analyze in the repository. It rebuilds this table and every other one in docs/results.md from data/sample.parquet.',
    },
    media: {
      title: 'Figures from the study',
      screenshots: [
        {
          src: '/work/honest-odds-study/calibration.png',
          width: 2051,
          height: 803,
          alt: 'Three calibration charts for 30, 7 and 1 days before resolution. Each plots the share of markets that resolved Yes against the Yes price in ten bins, with 95% Wilson intervals, and the points follow the diagonal closely.',
          caption: 'Calibration at 30, 7 and 1 days before resolution. The dashed diagonal is perfect calibration; the insets show that most prices sit below 10 cents.',
          wide: true,
        },
        {
          src: '/work/honest-odds-study/strategy.png',
          width: 1032,
          height: 582,
          alt: 'Cumulative P&L in US dollars from one-contract bets from April to September 2026 at thresholds 0.02 and 0.05. Both lines end around $5. The 0.02 line falls to about -$4 in late June.',
          caption: 'Cumulative P&L in US dollars from one-contract bets in the test window, after costs. The 0.02 line reached about -$4 in June 2026.',
          wide: true,
        },
      ],
    },
    stack: ['Python', 'Polymarket data', 'Statistics', 'GitHub Actions'],
    evidenceNote: 'Every number on this page comes from the study’s README and docs/results.md, and both charts come from its docs folder. No money was placed, and nothing here is investment advice.',
    links: [
      { label: 'Follow the forward test →', href: '/work/honest-odds' },
      { label: 'Code and data on GitHub ↗', href: 'https://github.com/CH4RL3I/honest-odds' },
    ],
  },
];

const ALL_CASE_STUDIES = [...CASE_STUDIES, ...DRAFT_CASE_STUDIES];

export function isDraftCaseStudy(slug: string): boolean {
  return DRAFT_CASE_STUDIES.some((study) => study.slug === slug);
}

export function getCaseStudy(slug: string): CaseStudy | undefined {
  return ALL_CASE_STUDIES.find((study) => study.slug === slug);
}

export function allCaseStudySlugs(): string[] {
  return ALL_CASE_STUDIES.map((study) => study.slug);
}
