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
});
