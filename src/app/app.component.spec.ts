import { TestBed } from '@angular/core/testing';
import { provideHttpClient } from '@angular/common/http';
import { HttpTestingController, provideHttpClientTesting } from '@angular/common/http/testing';
import { AppComponent } from './app.component';

describe('AppComponent', () => {
  let http: HttpTestingController;

  beforeEach(async () => {
    await TestBed.configureTestingModule({
      imports: [AppComponent],
      providers: [provideHttpClient(), provideHttpClientTesting()],
    }).compileComponents();

    http = TestBed.inject(HttpTestingController);
  });

  afterEach(() => {
    http.verify();
  });

  it('should create the app', () => {
    const fixture = TestBed.createComponent(AppComponent);
    const app = fixture.componentInstance;

    expect(app).toBeTruthy();
  });

  it('should render the unlock form', () => {
    const fixture = TestBed.createComponent(AppComponent);

    fixture.detectChanges();

    const compiled = fixture.nativeElement as HTMLElement;
    expect(compiled.querySelector('label')?.textContent).toContain('Bookmark key');
  });

  it('should split unquoted keywords on whitespace', () => {
    const fixture = TestBed.createComponent(AppComponent);
    const app = fixture.componentInstance;

    app.entries.set([
      {
        id: 'entry-1',
        url: '',
        keywords: [],
        lastAccess: '',
        attributes: {},
      },
    ]);

    app.updateKeywords('entry-1', 'google search docs');

    expect(app.entries()[0].keywords).toEqual(['google', 'search', 'docs']);
    expect(app.keywordText(app.entries()[0])).toBe('google search docs');
  });

  it('should preserve quoted compound keywords', () => {
    const fixture = TestBed.createComponent(AppComponent);
    const app = fixture.componentInstance;

    app.entries.set([
      {
        id: 'entry-1',
        url: '',
        keywords: [],
        lastAccess: '',
        attributes: {},
      },
    ]);

    app.updateKeywords('entry-1', 'google search "machine learning" docs');

    expect(app.entries()[0].keywords).toEqual(['google', 'search', 'machine learning', 'docs']);
    expect(app.keywordText(app.entries()[0])).toBe('google search "machine learning" docs');
  });

  it('should support escaped characters inside quoted keywords', () => {
    const fixture = TestBed.createComponent(AppComponent);
    const app = fixture.componentInstance;

    app.entries.set([
      {
        id: 'entry-1',
        url: '',
        keywords: [],
        lastAccess: '',
        attributes: {},
      },
    ]);

    app.updateKeywords('entry-1', '"say \\"hello\\""');

    expect(app.entries()[0].keywords).toEqual(['say "hello"']);
    expect(app.keywordText(app.entries()[0])).toBe('"say \\"hello\\""');
  });

  it('should treat periods as part of a keyword, not separators', () => {
    const fixture = TestBed.createComponent(AppComponent);
    const app = fixture.componentInstance;

    app.entries.set([
      {
        id: 'entry-1',
        url: '',
        keywords: [],
        lastAccess: '',
        attributes: {},
      },
    ]);

    app.updateKeywords('entry-1', 'Big Yellow.Taxi');

    expect(app.entries()[0].keywords).toEqual(['Big', 'Yellow.Taxi']);
  });

  it('should re-split spaced keywords when loading stored arrays', () => {
    const fixture = TestBed.createComponent(AppComponent);
    const app = fixture.componentInstance;

    const entries = (
      app as unknown as {
        validateEntries(entries: unknown): Array<{ keywords: string[] }>;
      }
    ).validateEntries([
      {
        id: 'entry-1',
        url: 'https://example.com',
        keywords: ['Big Yellow Taxi', 'Big Yellow.Taxi'],
        lastAccess: '',
        attributes: {},
      },
    ]);

    expect(entries[0].keywords).toEqual(['Big', 'Yellow', 'Taxi', 'Big', 'Yellow.Taxi']);
  });

  it('should filter plain search as whitespace-separated keyword terms', () => {
    const fixture = TestBed.createComponent(AppComponent);
    const app = fixture.componentInstance;

    app.entries.set([
      {
        id: 'taxi',
        url: 'https://example.com/taxi',
        keywords: ['Big', 'Yellow', 'Taxi'],
        lastAccess: '',
        attributes: {},
      },
      {
        id: 'dot',
        url: 'https://example.com/dot',
        keywords: ['Big', 'Yellow.Taxi'],
        lastAccess: '',
        attributes: {},
      },
      {
        id: 'other',
        url: 'https://example.com/other',
        keywords: ['Blue', 'Cab'],
        lastAccess: '',
        attributes: {},
      },
    ]);
    app.regexFilterMode.set(false);

    app.filterText.set('Big Yellow Taxi');
    expect(app.filteredEntries().map((entry) => entry.id)).toEqual(['taxi']);

    app.filterText.set('Big Yellow.Taxi');
    expect(app.filteredEntries().map((entry) => entry.id)).toEqual(['dot']);

    app.filterText.set('Yellow');
    expect(app.filteredEntries().map((entry) => entry.id)).toEqual(['taxi']);
  });
});
