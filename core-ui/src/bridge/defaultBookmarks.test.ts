import { describe, expect, it } from 'vitest';
import { DEFAULT_PREVIEW_BOOKMARKS, migrateDefaultBookmarks } from './nativeBridge';

describe('default shortcuts migration', () => {
  it('swaps untouched legacy defaults for the new shortcuts and keeps user bookmarks', () => {
    const saved = [
      { id: 'bm-yt', title: 'YouTube', url: 'https://www.youtube.com/', tag: 'Video', pinned: true },
      { id: 'bm-wiki', title: 'Wikipedia', url: 'https://en.wikipedia.org', tag: 'Wiki', pinned: true },
      { id: 'bm-bbc', title: 'BBC News', url: 'https://www.bbc.com', tag: 'News', pinned: true },
      { id: 'bm-mine', title: 'My site', url: 'https://example.com/', tag: 'Saved', pinned: true },
    ];
    const out = migrateDefaultBookmarks(saved);
    const urls = out.map((b) => b.url);
    expect(urls).not.toContain('https://en.wikipedia.org');
    expect(urls).not.toContain('https://www.bbc.com');
    expect(urls).toContain('https://example.com/');
    expect(urls.filter((u) => u === 'https://www.youtube.com/')).toHaveLength(1);
    for (const d of DEFAULT_PREVIEW_BOOKMARKS) expect(urls).toContain(d.url);
  });

  it('keeps a legacy-id bookmark the user re-pointed to another site', () => {
    const saved = [{ id: 'bm-wiki', title: 'Wiki', url: 'https://hi.wikipedia.org', tag: 'Wiki', pinned: true }];
    expect(migrateDefaultBookmarks(saved).map((b) => b.url)).toContain('https://hi.wikipedia.org');
  });
});
