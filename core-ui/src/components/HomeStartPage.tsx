import React, { useMemo, useRef, useState } from 'react';
import type { BookmarkItem, BrowserState, HistoryEntry, SearchEngineId } from '../adblock/types';
import { buildOmniboxSuggestions, type OmniboxSuggestion } from '../utils/suggestions';
import { SEARCH_ENGINES, resolveOmniboxInput } from '../utils/urlResolver';
import '../styles/home.css';
import {
  BookmarkToggleIcon,
  ChevronDownIcon,
  DownloadIcon,
  HistoryIcon,
  IncognitoIcon,
  SettingsIcon,
  TrashIcon,
} from './BrowserIcons';
import { NivrokCrest, PlusIcon, SearchIcon, ShieldIcon, StopIcon } from './Icons';
import { SuggestionDropdown } from './SuggestionDropdown';

interface HomeStartPageProps {
  state: BrowserState;
  bookmarks: BookmarkItem[];
  historyEntries: HistoryEntry[];
  searchEngine: SearchEngineId;
  incognito: boolean;
  onChangeEngine: (engine: SearchEngineId) => void;
  onOpenUrl: (url: string) => void;
  onAddFavorite: (title: string, url: string) => void;
  onRemoveFavorite: (id: string) => void;
  onDismissRecommendation: (host: string) => void;
  onOpenIncognitoTab: () => void;
  onOpenShields: () => void;
  onOpenBookmarks: () => void;
  onOpenHistory: () => void;
  onOpenDownloads: () => void;
  onOpenSettings: () => void;
}

/** Brand colours for well-known sites; everything else gets a stable colour from its host. */
const BRAND_COLORS: Array<[string, string]> = [
  ['youtube.', '#ff0033'],
  ['news.google.', '#1a73e8'],
  ['google.', '#4285f4'],
  ['cricbuzz.', '#0d9f61'],
  ['twitch.', '#9146ff'],
  ['weather.', '#2563eb'],
  ['fast.com', '#e50914'],
  ['netflix.', '#e50914'],
  ['spotify.', '#1db954'],
  ['primevideo.', '#00a8e1'],
  ['hotstar.', '#1f80e0'],
];
const FALLBACK_COLORS = ['#ef4444', '#3b82f6', '#10b981', '#8b5cf6', '#f59e0b', '#ec4899', '#14b8a6', '#f06428'];

function hostOf(url: string): string {
  try {
    return new URL(url).hostname.replace(/^www\./, '');
  } catch {
    return url;
  }
}

function siteColor(url: string): string {
  const host = hostOf(url).toLowerCase();
  for (const [needle, color] of BRAND_COLORS) {
    if (host.includes(needle)) return color;
  }
  let hash = 0;
  for (let i = 0; i < host.length; i += 1) hash = (hash * 31 + host.charCodeAt(i)) >>> 0;
  return FALLBACK_COLORS[hash % FALLBACK_COLORS.length];
}

function compactCount(n: number): string {
  return n >= 1000 ? `${(n / 1000).toFixed(n >= 10000 ? 0 : 1)}K` : String(n);
}

const ENGINE_TAG: Record<SearchEngineId, string> = {
  duckduckgo: 'D',
  brave: 'B',
  startpage: 'S',
  google: 'G',
};

const SiteIcon: React.FC<{ url: string; title: string }> = ({ url, title }) => (
  <span className="hp-ico" style={{ background: siteColor(url) }} aria-hidden="true">
    {/youtube\./i.test(url) ? (
      <svg width="46%" height="46%" viewBox="0 0 24 24" fill="currentColor">
        <path d="M8 5.5v13l11-6.5z" />
      </svg>
    ) : (
      (title.trim()[0] ?? hostOf(url)[0] ?? '?').toUpperCase()
    )}
  </span>
);

export const HomeStartPage: React.FC<HomeStartPageProps> = ({
  state,
  bookmarks,
  historyEntries,
  searchEngine,
  incognito,
  onChangeEngine,
  onOpenUrl,
  onAddFavorite,
  onRemoveFavorite,
  onDismissRecommendation,
  onOpenIncognitoTab,
  onOpenShields,
  onOpenBookmarks,
  onOpenHistory,
  onOpenDownloads,
  onOpenSettings,
}) => {
  const [query, setQuery] = useState('');
  const [focused, setFocused] = useState(false);
  const [engineOpen, setEngineOpen] = useState(false);
  const [adding, setAdding] = useState(false);
  const [editing, setEditing] = useState(false);
  const [favTitle, setFavTitle] = useState('');
  const [favUrl, setFavUrl] = useState('');
  const inputRef = useRef<HTMLInputElement>(null);
  const searchWrapRef = useRef<HTMLDivElement>(null);

  const engineName = SEARCH_ENGINES[searchEngine]?.label ?? 'DuckDuckGo';
  const rules = state.filterStats.domainRuleCount + state.filterStats.patternRuleCount;
  const recents =
    !incognito && state.settings?.showRecommendations !== false ? state.recommendations ?? [] : [];
  const activeDownloads = state.downloadsSummary?.activeCount ?? 0;

  const suggestions = useMemo(
    () => (focused ? buildOmniboxSuggestions(query, historyEntries, bookmarks, 6) : []),
    [bookmarks, historyEntries, query, focused]
  );

  const submitSearch = (e: React.FormEvent) => {
    e.preventDefault();
    if (!query.trim()) return;
    setFocused(false);
    setEngineOpen(false);
    onOpenUrl(query.trim());
  };

  const saveFavorite = (e: React.FormEvent) => {
    e.preventDefault();
    const raw = favUrl.trim();
    if (!raw) return;
    const url = resolveOmniboxInput(raw, searchEngine);
    onAddFavorite(favTitle.trim() || hostOf(url), url);
    setFavTitle('');
    setFavUrl('');
    setAdding(false);
  };

  return (
    <main className="main-stage" id="main" data-incognito={incognito ? 'true' : 'false'}>
      <div className="hp">
        {incognito ? (
          <section className="hp-incog">
            <span className="hp-incog-ico">
              <IncognitoIcon size={30} />
            </span>
            <h1>You&apos;re browsing privately</h1>
            <p>
              Pages you visit in this tab won&apos;t be saved to History, and cookies and site data are
              cleared when you close it.
            </p>
          </section>
        ) : (
          <header className="hp-brand">
            <NivrokCrest size={state.platform === 'webos' ? 64 : 44} />
            <h1 className="hp-word">Nivrok</h1>
          </header>
        )}

        <div>
          <div className="hp-search-wrap" ref={searchWrapRef}>
            <form className="hp-search" role="search" onSubmit={submitSearch}>
              <button
                type="button"
                className="hp-engine"
                aria-expanded={engineOpen}
                aria-label={`Search engine: ${engineName}. Change`}
                onClick={() => setEngineOpen((v) => !v)}
              >
                <span className="hp-badge">{ENGINE_TAG[searchEngine]}</span>
                <span className="hp-engine-name">{engineName}</span>
                <ChevronDownIcon size={14} />
              </button>
              <span className="hp-sep" aria-hidden="true" />
              <input
                ref={inputRef}
                id="home-search-input"
                className="hp-input"
                type="text"
                enterKeyHint="search"
                autoComplete="off"
                autoCorrect="off"
                aria-label={`Search with ${engineName} or type a web address`}
                placeholder="Search or type a web address"
                value={query}
                onFocus={() => {
                  setFocused(true);
                  setEngineOpen(false);
                }}
                onBlur={() =>
                  window.setTimeout(() => {
                    if (!searchWrapRef.current?.contains(document.activeElement)) {
                      setFocused(false);
                    }
                  }, 140)
                }
                onChange={(e) => setQuery(e.target.value)}
              />
              {query && (
                <button
                  type="button"
                  className="hp-x"
                  aria-label="Clear"
                  onMouseDown={(e) => e.preventDefault()}
                  onClick={() => {
                    setQuery('');
                    inputRef.current?.focus();
                  }}
                >
                  <StopIcon size={15} />
                </button>
              )}
              <button type="submit" className="hp-go" aria-label="Search">
                <SearchIcon size={state.platform === 'webos' ? 26 : 19} />
              </button>
            </form>

            {engineOpen && (
              <div className="hp-menu" role="menu" aria-label="Search engine">
                {(Object.keys(SEARCH_ENGINES) as SearchEngineId[]).map((id) => (
                  <button
                    key={id}
                    type="button"
                    role="menuitemradio"
                    aria-checked={searchEngine === id}
                    onClick={() => {
                      onChangeEngine(id);
                      setEngineOpen(false);
                      inputRef.current?.focus();
                    }}
                  >
                    <span className="hp-badge">{ENGINE_TAG[id]}</span>
                    <span>
                      {SEARCH_ENGINES[id].label}
                      {state.platform === 'webos' && SEARCH_ENGINES[id].tvVerifies && (
                        <small className="hp-menu-note">May ask you to verify on TV</small>
                      )}
                    </span>
                  </button>
                ))}
              </div>
            )}

            {focused && !engineOpen && suggestions.length > 0 && (
              <div className="hp-pop">
                <SuggestionDropdown
                  variant="home"
                  suggestions={suggestions}
                  onSelect={(item: OmniboxSuggestion) => {
                    setFocused(false);
                    onOpenUrl(item.navigateTarget);
                  }}
                  onFill={(text) => {
                    setQuery(text);
                    inputRef.current?.focus();
                  }}
                />
              </div>
            )}
          </div>

          {!incognito && (
            <div className="hp-chips">
              <button type="button" className="hp-chip" onClick={onOpenShields}>
                <ShieldIcon size={15} />
                <b>{state.telemetry.totalBlocked.toLocaleString()}</b>
                ads &amp; trackers blocked
                {rules > 0 ? ` · ${compactCount(rules)} rules` : ''}
              </button>
              <button type="button" className="hp-chip" onClick={onOpenIncognitoTab}>
                <IncognitoIcon size={15} />
                Private tab
              </button>
            </div>
          )}
        </div>

        {!incognito && (
          <section aria-labelledby="hp-shortcuts">
            <div className="hp-head">
              <h2 id="hp-shortcuts">Shortcuts</h2>
              <button
                type="button"
                className="hp-link"
                aria-pressed={editing}
                onClick={() => {
                  setEditing((v) => !v);
                  setAdding(false);
                }}
              >
                {editing ? 'Done' : 'Edit'}
              </button>
            </div>

            {adding && (
              <form className="hp-addform" onSubmit={saveFavorite}>
                <input
                  type="text"
                  placeholder="Name (optional)"
                  aria-label="Shortcut name"
                  value={favTitle}
                  onChange={(e) => setFavTitle(e.target.value)}
                />
                <input
                  type="text"
                  placeholder="Web address, e.g. cricbuzz.com"
                  aria-label="Shortcut web address"
                  value={favUrl}
                  onChange={(e) => setFavUrl(e.target.value)}
                  required
                />
                <div>
                  <button type="button" className="hp-btn" onClick={() => setAdding(false)}>
                    Cancel
                  </button>
                  <button type="submit" className="hp-btn" data-primary="">
                    Add shortcut
                  </button>
                </div>
              </form>
            )}

            <div className="hp-grid">
              {bookmarks.map((bm) => (
                <div key={bm.id} className="hp-cell">
                  <button type="button" className="hp-tile" onClick={() => onOpenUrl(bm.url)}>
                    <SiteIcon url={bm.url} title={bm.title} />
                    <span className="hp-name">{bm.title}</span>
                  </button>
                  {editing && (
                    <button
                      type="button"
                      className="hp-del"
                      aria-label={`Remove ${bm.title}`}
                      onClick={() => onRemoveFavorite(bm.id)}
                    >
                      <TrashIcon size={13} />
                    </button>
                  )}
                </div>
              ))}
              <div className="hp-cell">
                <button
                  type="button"
                  className="hp-tile hp-add"
                  aria-expanded={adding}
                  onClick={() => {
                    setAdding((v) => !v);
                    setEditing(false);
                  }}
                >
                  <span className="hp-ico" aria-hidden="true">
                    <PlusIcon size={state.platform === 'webos' ? 32 : 20} />
                  </span>
                  <span className="hp-name">Add</span>
                </button>
              </div>
            </div>
          </section>
        )}

        {recents.length > 0 && (
          <section aria-labelledby="hp-recent">
            <div className="hp-head">
              <h2 id="hp-recent">Frequently visited</h2>
              <button type="button" className="hp-link" onClick={onOpenHistory}>
                History
              </button>
            </div>
            <div className="hp-recent">
              {recents.map((rec) => {
                const host = rec.host.replace(/^www\./, '');
                return (
                  <button
                    key={rec.host}
                    type="button"
                    className="hp-pill"
                    data-editing={editing ? '' : undefined}
                    aria-label={editing ? `Hide ${host}` : undefined}
                    onClick={() => (editing ? onDismissRecommendation(rec.host) : onOpenUrl(rec.url))}
                  >
                    <SiteIcon url={rec.url} title={rec.title || host} />
                    <span>{editing ? `× ${rec.title || host}` : rec.title || host}</span>
                  </button>
                );
              })}
            </div>
          </section>
        )}

        <nav className="hp-tools" aria-label="Browser tools">
          <button type="button" className="hp-tool" onClick={onOpenBookmarks}>
            <BookmarkToggleIcon size={18} />
            Bookmarks
          </button>
          <button type="button" className="hp-tool" onClick={onOpenHistory}>
            <HistoryIcon size={18} />
            History
          </button>
          {state.platform !== 'webos' && (
            <button type="button" className="hp-tool" onClick={onOpenDownloads}>
              <DownloadIcon size={18} />
              Downloads{activeDownloads > 0 ? ` (${activeDownloads})` : ''}
            </button>
          )}
          <button type="button" className="hp-tool" onClick={onOpenSettings}>
            <SettingsIcon size={18} />
            Settings
          </button>
        </nav>

        <p className="hp-foot">
          Feedback? <a href="mailto:nivrok75@gmail.com">nivrok75@gmail.com</a>
        </p>
      </div>
    </main>
  );
};
