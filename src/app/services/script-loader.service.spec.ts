import { TestBed } from '@angular/core/testing';
import { ScriptLoaderService } from './script-loader.service';

describe('ScriptLoaderService', () => {
  let loader: ScriptLoaderService;

  const tags = (src: string): HTMLScriptElement[] =>
    Array.from(document.head.querySelectorAll<HTMLScriptElement>('script')).filter((s) => s.getAttribute('src') === src);

  beforeEach(() => {
    TestBed.configureTestingModule({});
    loader = TestBed.inject(ScriptLoaderService);
  });

  afterEach(() => {
    for (const s of Array.from(document.head.querySelectorAll('script[src^="/test-"]'))) s.remove();
  });

  it('adds the script once and resolves when it loads, however many times it is asked', async () => {
    const first = loader.load('/test-a.js');
    const second = loader.load('/test-a.js');

    expect(tags('/test-a.js').length).toBe(1);
    tags('/test-a.js')[0].onload!(new Event('load'));
    await Promise.all([first, second]);
  });

  it('rejects when the script fails, removes the tag, and tries again next time', async () => {
    const failed = loader.load('/test-b.js');
    tags('/test-b.js')[0].onerror!(new Event('error'));
    await expectAsync(failed).toBeRejected();
    expect(tags('/test-b.js').length).toBe(0);

    // A second ask starts a fresh attempt (the real fetch of this made-up path then fails, which is fine here).
    loader.load('/test-b.js').catch(() => undefined);
    expect(tags('/test-b.js').length).toBe(1);
  });
});
