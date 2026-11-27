export const PRIVACY_POLICY_VERSION = '2026-11-28-v1';
export const PRIVACY_CONTACT_EMAIL = 'nivrok75@gmail.com';
export const ONLINE_PRIVACY_POLICY_URL = 'https://nivrok.pages.dev/privacy-policy/';

export type LegalDocId = 'privacy' | 'terms' | 'transparency' | 'security';

export const ONLINE_LEGAL_URLS: Record<LegalDocId, string> = {
  privacy: 'https://nivrok.pages.dev/privacy-policy/',
  terms: 'https://nivrok.pages.dev/terms-of-use/',
  transparency: 'https://nivrok.pages.dev/data-transparency/',
  security: 'https://nivrok.pages.dev/security/',
};

export interface LegalSection {
  heading: string;
  paragraphs: string[];
  bullets?: string[];
}

export interface LegalDocument {
  id: LegalDocId;
  tabLabel: string;
  title: string;
  subtitle: string;
  updated: string;
  onlineUrl: string;
  sections: LegalSection[];
}

export const FIRST_LAUNCH_DISCLOSURES: Array<{ label: string; detail: string }> = [
  {
    label: 'Local Device Storage',
    detail:
      'Bookmarks and browser preferences stay locally on your LG TV or mobile device. Browsing history and frequently visited shortcuts are saved locally only if you enable them below.',
  },
  {
    label: 'Search Providers',
    detail:
      'Queries typed into the address bar are sent directly to your chosen search engine (DuckDuckGo HTML, Brave Search, Startpage, or Google), subject to that provider’s own privacy policy.',
  },
  {
    label: 'Visited Websites',
    detail:
      'Opening external websites transmits standard browsing requests directly from your connection, exposing your IP address, browser headers, and site-accepted cookies to those sites.',
  },
  {
    label: 'On-TV Local webOS Proxy (127.0.0.1)',
    detail:
      'On LG webOS TVs, Nivrok runs a bundled loopback proxy strictly on your TV for your own user-initiated browsing, frame compatibility, and ad filtering — never for third-party traffic routing, scraping, or Nivrok telemetry.',
  },
  {
    label: 'GitHub Updates & Filter Mirrors',
    detail:
      'GitHub (nivrokforall/nivrok-releases) and public blocklist CDNs are contacted only when you check manually or opt in to automatic update checks or filter-list syncing below.',
  },
  {
    label: 'External DNS Fallback (Optional)',
    detail:
      'Domain lookups use your TV/router DNS first. Public DNS resolvers (1.1.1.1, 8.8.8.8, 9.9.9.9) are queried as a latency fallback only if you opt in below and your router DNS stalls.',
  },
];

export const LEGAL_DOCUMENTS: Record<LegalDocId, LegalDocument> = {
  privacy: {
    id: 'privacy',
    tabLabel: 'Privacy Policy',
    title: 'Privacy Policy — Nivrok Browser',
    subtitle: 'Independent LG webOS Smart TV & Android browser operated by Nivrok Team',
    updated: 'November 28, 2026',
    onlineUrl: ONLINE_LEGAL_URLS.privacy,
    sections: [
      {
        heading: '1. Who We Are & Core Principles',
        paragraphs: [
          'Nivrok Browser ("Nivrok") is an independent, general-purpose web browser built primarily for LG webOS Smart TVs (with a companion Android build). Nivrok is operated under the public name Nivrok Team and is not affiliated with LG Electronics, Google, Brave Software, DuckDuckGo, or Startpage.',
          'Nivrok follows a local-first privacy architecture: no user accounts, no cloud profile sync, no central database of user browsing histories, and no advertising or cross-site profiling by Nivrok Team.',
        ],
      },
      {
        heading: '2. Information Processed & Where It Stays',
        paragraphs: [
          'Nivrok minimizes stored data to what is required for browser features you enable:',
        ],
        bullets: [
          'Bookmarks & Preferences: Stored locally in app storage on your TV/device so shortcuts, theme, zoom, search engine, and consent choices persist.',
          'Browsing History & Shortcuts (Opt-In): Stored locally only when enabled (capped at 200 history entries and 40 recent hosts). Disabled before first-launch consent and excluded in Incognito tabs.',
          'Open Tabs: Non-incognito tabs are saved locally only if "Restore Open Tabs on Start" is active. Incognito tabs stay in memory only and clear on exit.',
          'Diagnostic Logs: Non-fatal errors and crash summaries stay strictly on-device unless you explicitly copy or email them to nivrok75@gmail.com.',
          'Search & Visited Websites: Search queries and page URLs you visit travel directly over your internet connection to the destination website or chosen search provider.',
        ],
      },
      {
        heading: '3. Bundled On-Device webOS Local Proxy (127.0.0.1)',
        paragraphs: [
          'LG webOS web applications cannot directly use Android-style network request hooks, and many sites block standard TV iframe embedding via frame headers. Nivrok packages a pure-Node.js local loopback proxy service directly inside your TV app.',
        ],
        bullets: [
          'Your TV-Only Traffic: The proxy binds exclusively to 127.0.0.1 inside your TV, authenticates control requests with a per-session secret token, blocks RFC1918/private LAN IP probes from proxied sites, and stops automatically after 10 minutes of inactivity.',
          'No External Relay or Commercial Routing: Traffic never passes through remote Nivrok servers, nor does Nivrok route third-party traffic, crawl external sites, or operate residential proxy nodes.',
          'Short-Lived RAM State: Proxied site cookies (isolated per domain prefix) and short-lived DNS entries live in volatile memory during browsing and are cleared via Privacy Controls or proxy shutdown.',
        ],
      },
      {
        heading: '4. External Services, DNS & Filter Lists',
        paragraphs: [
          'Bundled EasyList, EasyPrivacy, uBlock, and Cosmetic filter lists (52,000+ rules) ship inside the package so protection works immediately with zero external calls.',
        ],
        bullets: [
          'Optional Filter List Updates: Only downloads public lists from GitHub/jsDelivr mirrors when you opt in or manually click Sync Filters.',
          'Optional App Update Checks: Checks GitHub Releases API (nivrokforall/nivrok-releases) only when triggered manually or opted in.',
          'Optional Public DNS Fallback: By default uses only your TV/router OS DNS. Only when you enable Fast Public DNS Fallback will stalled lookups (>220 ms) race Cloudflare (1.1.1.1), Google (8.8.8.8), and Quad9 (9.9.9.9).',
          'Independent Search Policies: DuckDuckGo (duckduckgo.com/privacy), Brave Search (search.brave.com/help/privacy-policy), Startpage (startpage.com/en/privacy-policy/), and Google (policies.google.com/privacy).',
        ],
      },
      {
        heading: '5. Your Privacy Controls & Honest Platform Limits',
        paragraphs: [
          'You can modify consents or clear stored data anytime under Settings → Privacy, Permissions & Storage:',
        ],
        bullets: [
          'Clear History & Shortcuts: Immediately deletes local browsing history and frequently visited host metrics.',
          'Clear Cookies & Proxy Data: Clears the on-device webOS proxy cookie jar, in-memory DNS cache, blocked telemetry log, and loopback cookies. Note: System Chromium HTTP disk cache and external directly-embedded origins (such as YouTube iframe embeds) may require resetting app data in LG TV Settings or uninstalling.',
          'Clear Local Browsing Data: Clears history, shortcuts, proxy cookies/cache, open tabs, and diagnostic logs while leaving saved bookmarks untouched.',
          'Clear All Bookmarks: Available via a separate explicit confirmation prompt.',
          'Incognito Mode: Prevents saving history/tabs locally, but does not hide your IP address, ISP metadata, or authenticated website sessions.',
        ],
      },
      {
        heading: '6. Contact, Retention & Children',
        paragraphs: [
          'Local data persists on your device until you clear it, revoke storage toggles, or uninstall Nivrok. Because Nivrok maintains no central user database, uninstalling removes Nivrok-managed local storage from the TV.',
          'Nivrok is a general-purpose browser not directed at children under applicable digital consent ages; shared TVs should apply household parental controls.',
          `Privacy Contact & Data Rights Inquiries: ${PRIVACY_CONTACT_EMAIL} (Nivrok Team).`,
        ],
      },
    ],
  },

  terms: {
    id: 'terms',
    tabLabel: 'Terms of Use',
    title: 'Terms of Use — Nivrok Browser',
    subtitle: 'Terms governing use of Nivrok Browser software and services',
    updated: 'November 28, 2026',
    onlineUrl: ONLINE_LEGAL_URLS.terms,
    sections: [
      {
        heading: '1. General-Purpose Browsing & User Responsibility',
        paragraphs: [
          'By using Nivrok Browser, you agree to these Terms. Nivrok is a neutral, general-purpose web browser enabling you to navigate public websites and search engines of your choice on LG webOS Smart TVs and companion Android devices.',
          'You remain solely responsible for URLs you enter, websites you access, content you view or download, and compliance with applicable local laws and third-party website terms.',
        ],
      },
      {
        heading: '2. No Hosting, No Endorsement, Non-Affiliation',
        paragraphs: [
          'Nivrok Team does not host, stream, store, curate, or control third-party websites, video streams, search results, or media accessed through the browser.',
          'Nivrok is completely independent software and is not affiliated with, endorsed by, or partnered with LG Electronics, Google, Brave Software, DuckDuckGo, or Startpage.',
        ],
      },
      {
        heading: '3. Ad Blocking & Prohibited Uses',
        paragraphs: [
          'Ad and tracker blocking is best-effort using public filter rules and local browser techniques; complete ad removal or compatibility with every website, anti-bot verification, or DRM platform is not guaranteed.',
          'You may not misuse Nivrok, this local proxy component, or release infrastructure to attack networks, probe private LAN infrastructure, circumvent access controls, distribute malware, or conduct automated scraping or abuse.',
        ],
      },
      {
        heading: '4. Disclaimers, Liability & Governing Context',
        paragraphs: [
          'Subject strictly to any non-excludable consumer rights under mandatory applicable law, Nivrok is provided free of charge on an "AS IS" and "AS AVAILABLE" basis without warranties of uninterrupted operation or compatibility on every Smart TV firmware or site.',
          `These Terms reference the laws of India while respecting mandatory consumer-protection rules in your jurisdiction. Inquiries: ${PRIVACY_CONTACT_EMAIL}.`,
        ],
      },
    ],
  },

  transparency: {
    id: 'transparency',
    tabLabel: 'Data & Third-Party',
    title: 'Data & Third-Party Services Notice',
    subtitle: 'Plain-language summary of local processing vs external connections',
    updated: 'November 28, 2026',
    onlineUrl: ONLINE_LEGAL_URLS.transparency,
    sections: [
      {
        heading: 'How Your Data Moves on LG webOS TV',
        paragraphs: [
          '1. Your LG Remote & UI: Inputs stay on your TV in app storage (bookmarks, preferences, and consented history).',
          '2. Local Loopback Proxy (127.0.0.1): Runs solely inside your TV to enforce local filter lists and render standard sites in the TV viewport. Protected by per-launch token; shuts down when idle.',
          '3. Direct Internet Connections: When you open a website or run a search, your TV connects directly over your network to that external server — never through any remote Nivrok proxy.',
        ],
      },
      {
        heading: 'External Third-Party Services & Permissions',
        paragraphs: [
          'Nivrok requests only minimal TV/device privileges needed to render web content:',
        ],
        bullets: [
          'webOS Manifest Permissions: network.operation (internet/loopback proxy status) and time.query (accurate cookie/certificate timing). No TV microphone, camera, USB, or payment SDK is integrated.',
          'Android Permissions: INTERNET, ACCESS_NETWORK_STATE, and optional runtime website Camera/Mic/Location prompts only if enabled by you.',
          'Chosen Search Engine (DuckDuckGo, Brave Search, Startpage, Google): Receives only searches you submit when selected.',
          'GitHub Releases (nivrokforall/nivrok-releases) & jsDelivr Filter Mirrors: Contacted only on explicit manual click or optional consent toggles.',
          'Cloudflare DNS / Google DNS / Quad9 (1.1.1.1 / 8.8.8.8 / 9.9.9.9): Used strictly as latency fallback when router DNS stalls and ONLY when opted in.',
        ],
      },
      {
        heading: 'What Nivrok Never Does',
        paragraphs: [
          'Nivrok never runs user-tracking analytics SDKs, never sells browsing history, never embeds third-party advertising networks, and never uses your LG TV bandwidth or IP address for external proxy routing, crawling, or scraping.',
        ],
      },
    ],
  },

  security: {
    id: 'security',
    tabLabel: 'Security Disclosure',
    title: 'Security Disclosure Policy — Nivrok Browser',
    subtitle: 'Private vulnerability reporting channel (non-bounty)',
    updated: 'November 28, 2026',
    onlineUrl: ONLINE_LEGAL_URLS.security,
    sections: [
      {
        heading: '1. Private Reporting Channel & Scope',
        paragraphs: [
          `If you discover a vulnerability in Nivrok Browser, the bundled webOS loopback proxy service (127.0.0.1), Android bridge isolation, or https://nivrok.pages.dev, please email ${PRIVACY_CONTACT_EMAIL} privately before disclosing publicly.`,
          'Out of scope: LG Electronics webOS TV firmware/hardware, third-party websites visited by users, external search engines, and volumetric DoS testing.',
        ],
      },
      {
        heading: '2. Responsible Testing & Coordinated Fixes',
        paragraphs: [
          'Test only on your own TV/devices, never access or alter another user’s data, and allow reasonable time to ship an update before publishing exploit details.',
          'What to include: Nivrok version (e.g., v1.0.11), LG TV model & webOS version, exact reproduction steps, and the affected security boundary.',
        ],
      },
      {
        heading: '3. Voluntary Reporting Channel (No Bug Bounty)',
        paragraphs: [
          `Nivrok Browser is free independent software and does not operate a paid bug bounty programme or guarantee fixed response timelines. Valid reports are reviewed seriously on a best-effort basis via ${PRIVACY_CONTACT_EMAIL}.`,
        ],
      },
    ],
  },
};
