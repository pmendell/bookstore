import { CommonModule } from '@angular/common';
import { HttpClient } from '@angular/common/http';
import { Component, computed, HostListener, inject, signal } from '@angular/core';
import { FormsModule } from '@angular/forms';

interface BookmarkEntry {
  id: string;
  url: string;
  keywords: string[];
  lastAccess: string;
  attributes: Record<string, unknown>;
}

type SortColumn = 'keywords' | 'lastAccess';
type KeywordListPanel = 'abc' | 'freq';

interface KeywordStat {
  display: string;
  count: number;
}

interface RegexCribEntry {
  label: string;
  pattern: string;
  note: string;
}

const REGEX_CRIB_SHEET: RegexCribEntry[] = [
  {
    label: 'Contains text',
    pattern: 'google',
    note: 'Keywords include google anywhere.',
  },
  {
    label: 'Either term',
    pattern: 'google|docs',
    note: 'Keywords include google or docs.',
  },
  {
    label: 'Both terms (any order)',
    pattern: '(?=.*google)(?=.*docs)',
    note: 'Keywords include both google and docs.',
  },
  {
    label: 'Exclude text',
    pattern: '^(?!.*find).*$',
    note: 'Keywords do not contain find.',
  },
  {
    label: 'Exclude whole word',
    pattern: '^(?!.*\\bfind\\b).*$',
    note: 'Keywords do not contain find as its own word.',
  },
  {
    label: 'Exclude multiple terms',
    pattern: '^(?!.*find)(?!.*spam).*$',
    note: 'Keywords contain neither find nor spam.',
  },
  {
    label: 'Starts with',
    pattern: '^api',
    note: 'Keywords start with api.',
  },
  {
    label: 'Ends with',
    pattern: 'docs$',
    note: 'Keywords end with docs.',
  },
  {
    label: 'Whole word',
    pattern: '\\bapi\\b',
    note: 'Keywords contain api as a whole word.',
  },
  {
    label: 'Literal dot',
    pattern: 'api\\.dev',
    note: 'Use \\ before . * + ? and other regex symbols for literal matches.',
  },
];

interface BookmarkFile {
  version: 1;
  entries: BookmarkEntry[];
}

interface EncryptedBookmarkFile {
  version: 1;
  encrypted: true;
  algorithm: 'AES-GCM';
  kdf: {
    name: 'PBKDF2';
    hash: 'SHA-256';
    iterations: number;
    salt: string;
  };
  iv: string;
  data: string;
}

const API_URL = '/api/bookmarks';
const BROWSER_TAB_NAME = 'bookstore-content';
const AUTO_LOCK_MS = 30 * 60 * 1000;
const KEY_ITERATIONS = 150_000;
const SEED_BOOKMARK_FILE: BookmarkFile = {
  version: 1,
  entries: [
    {
      id: 'seed-google',
      url: 'https://www.google.com',
      keywords: ['google', 'search'],
      lastAccess: new Date().toISOString(),
      attributes: {},
    },
  ],
};

@Component({
  selector: 'app-root',
  imports: [CommonModule, FormsModule],
  templateUrl: './app.component.html',
  styleUrl: './app.component.css',
})
export class AppComponent {
  private readonly http = inject(HttpClient);
  private saveTimer?: ReturnType<typeof setTimeout>;
  private lockTimer?: ReturnType<typeof setTimeout>;
  private contentTab: Window | null = null;
  private cryptoKey: CryptoKey | null = null;
  private salt = '';
  private lastOpenedUrl = '';
  private lastOpenRequestedAt = 0;

  readonly entries = signal<BookmarkEntry[]>([]);
  readonly filterText = signal('');
  readonly regexFilterMode = signal(false);
  readonly showRegexCribSheet = signal(false);
  readonly regexCribSheet = REGEX_CRIB_SHEET;
  readonly sortColumn = signal<SortColumn>('lastAccess');
  readonly sortDirection = signal<'asc' | 'desc'>('desc');
  readonly keywordListPanel = signal<KeywordListPanel | null>(null);
  readonly pinnedEntryId = signal<string | null>(null);
  readonly pinnedEntryOrder = signal<string[] | null>(null);
  readonly password = signal('');
  readonly newPassword = signal('');
  readonly confirmPassword = signal('');
  readonly errorMessage = signal('');
  readonly isUnlocked = signal(false);
  readonly hasEnteredApp = signal(false);
  readonly isChangingPassword = signal(false);

  readonly filteredEntries = computed(() => {
    const filter = this.filterText().trim();

    if (!filter) {
      return this.entries();
    }

    try {
      if (this.regexFilterMode()) {
        const regex = this.buildFilterRegex(filter);
        return this.entries().filter((entry) => regex.test(this.keywordsSearchText(entry)));
      }

      const terms = filter.split(/\s+/).filter(Boolean).map((term) => term.toLocaleLowerCase());
      return this.entries().filter((entry) =>
        terms.every((term) =>
          entry.keywords.some((keyword) => keyword.toLocaleLowerCase() === term),
        ),
      );
    } catch {
      return [];
    }
  });

  readonly filterPlaceholder = computed(() =>
    this.regexFilterMode() ? 'Regex like google|docs or (?=.*api)' : 'Search',
  );

  readonly filterError = computed(() => {
    if (!this.regexFilterMode()) {
      return '';
    }

    const filter = this.filterText().trim();

    if (!filter) {
      return '';
    }

    try {
      new RegExp(filter);
      return '';
    } catch (error) {
      return error instanceof Error ? error.message : 'Invalid regular expression';
    }
  });

  readonly displayedEntries = computed(() => {
    const entries = this.filteredEntries();
    const pinnedOrder = this.pinnedEntryOrder();

    if (!pinnedOrder) {
      return this.buildSortedEntries(entries);
    }

    const entryMap = new Map(entries.map((entry) => [entry.id, entry]));
    const ordered: BookmarkEntry[] = [];
    const seen = new Set<string>();

    for (const id of pinnedOrder) {
      const entry = entryMap.get(id);

      if (entry) {
        ordered.push(entry);
        seen.add(id);
      }
    }

    for (const entry of this.buildSortedEntries(entries)) {
      if (!seen.has(entry.id)) {
        ordered.push(entry);
      }
    }

    return ordered;
  });

  readonly keywordListItems = computed(() => {
    const mode = this.keywordListPanel();

    if (!mode) {
      return [] as string[];
    }

    const stats = this.collectKeywordStats();

    if (mode === 'abc') {
      return stats
        .sort((left, right) =>
          left.display.localeCompare(right.display, undefined, { sensitivity: 'base' }),
        )
        .map((stat) => stat.display);
    }

    return stats
      .sort((left, right) => {
        const countComparison = right.count - left.count;

        if (countComparison !== 0) {
          return countComparison;
        }

        return left.display.localeCompare(right.display, undefined, { sensitivity: 'base' });
      })
      .map((stat) => stat.display);
  });

  async unlock(): Promise<void> {
    const password = this.password();

    if (!password) {
      this.errorMessage.set('Enter the bookmark password.');
      return;
    }

    try {
      const storedFile = await this.http.get<unknown>(API_URL).toPromise();
      const bookmarkFile = await this.openStoredFile(storedFile, password);

      this.entries.set(this.validateEntries(bookmarkFile.entries));
      this.isUnlocked.set(true);
      this.hasEnteredApp.set(false);
      this.isChangingPassword.set(false);
      this.password.set('');
      this.newPassword.set('');
      this.confirmPassword.set('');
      this.errorMessage.set('');
      this.resetAutoLock();
    } catch (error) {
      this.entries.set([]);
      this.isUnlocked.set(false);
      this.hasEnteredApp.set(false);
      this.isChangingPassword.set(false);
      this.cryptoKey = null;
      this.salt = '';
      const message = error instanceof Error ? error.message : 'Could not unlock bookmarks.';
      this.errorMessage.set(message);
    }
  }

  enterApp(): void {
    this.touchUnlockedSession();
    this.hasEnteredApp.set(true);
    this.isChangingPassword.set(false);
    this.newPassword.set('');
    this.confirmPassword.set('');
    this.errorMessage.set('');
  }

  showChangePassword(): void {
    this.touchUnlockedSession();
    this.isChangingPassword.set(true);
    this.newPassword.set('');
    this.confirmPassword.set('');
    this.errorMessage.set('');
  }

  cancelChangePassword(): void {
    this.touchUnlockedSession();
    this.isChangingPassword.set(false);
    this.newPassword.set('');
    this.confirmPassword.set('');
    this.errorMessage.set('');
  }

  lockNow(): void {
    window.location.reload();
  }

  async changePassword(): Promise<void> {
    this.touchUnlockedSession();

    const newPassword = this.newPassword();
    const confirmPassword = this.confirmPassword();

    if (!newPassword) {
      this.errorMessage.set('Enter the new password.');
      return;
    }

    if (newPassword !== confirmPassword) {
      this.errorMessage.set('New passwords do not match.');
      return;
    }

    try {
      const newSalt = this.bytesToBase64(crypto.getRandomValues(new Uint8Array(16)));
      const newKey = await this.deriveKey(newPassword, newSalt, KEY_ITERATIONS);
      const file: BookmarkFile = {
        version: 1,
        entries: this.entries(),
      };
      const encryptedFile = await this.encryptBookmarkFile(file, newKey, newSalt);

      await this.http.put<EncryptedBookmarkFile>(API_URL, encryptedFile).toPromise();
      this.cryptoKey = newKey;
      this.salt = newSalt;
      this.newPassword.set('');
      this.confirmPassword.set('');
      this.isChangingPassword.set(false);
      this.hasEnteredApp.set(true);
      this.errorMessage.set('');
      this.resetAutoLock();
    } catch (error) {
      const message = error instanceof Error ? error.message : 'Could not change password.';
      this.errorMessage.set(message);
    }
  }

  addEntryAfter(entryId: string): void {
    this.touchUnlockedSession();
    this.updateEntries((entries) => {
      const newEntry = this.createEntry();
      const index = entries.findIndex((entry) => entry.id === entryId);
      const insertAt = index === -1 ? entries.length : index + 1;
      return [...entries.slice(0, insertAt), newEntry, ...entries.slice(insertAt)];
    });
  }

  removeEntry(entryId: string): void {
    this.touchUnlockedSession();

    if (this.pinnedEntryId() === entryId) {
      this.clearPinnedRow();
    }

    this.updateEntries((entries) => entries.filter((entry) => entry.id !== entryId));
  }

  updateUrl(entryId: string, url: string): void {
    this.touchUnlockedSession();
    this.updateEntry(entryId, { url });
  }

  updateKeywords(entryId: string, keywordText: string): void {
    this.touchUnlockedSession();
    this.updateEntry(entryId, { keywords: this.parseKeywords(keywordText) });
  }

  openEntry(entry: BookmarkEntry): void {
    this.touchUnlockedSession();

    if (!entry.url.trim()) {
      return;
    }

    const url = this.normalizeUrl(entry.url);
    const now = Date.now();
    this.updateEntry(entry.id, { lastAccess: new Date(now).toISOString() });

    if (url === this.lastOpenedUrl && now - this.lastOpenRequestedAt < 5000) {
      if (this.contentTab && !this.contentTab.closed) {
        this.contentTab.focus();
      }
      return;
    }

    try {
      const tab = this.contentTab && !this.contentTab.closed ? this.contentTab : window.open('about:blank', BROWSER_TAB_NAME);

      if (!tab) {
        this.errorMessage.set('The browser blocked the content tab. Allow popups for this app and try again.');
        return;
      }

      tab.location.href = url;
      tab.focus();
      this.contentTab = tab;
      this.lastOpenedUrl = url;
      this.lastOpenRequestedAt = now;
      this.errorMessage.set('');
    } catch (error) {
      const fallbackTab = window.open(url, BROWSER_TAB_NAME);

      if (fallbackTab) {
        fallbackTab.focus();
        this.contentTab = fallbackTab;
        this.lastOpenedUrl = url;
        this.lastOpenRequestedAt = now;
        this.errorMessage.set('');
        return;
      }

      const message = error instanceof Error ? error.message : 'Could not open the URL.';
      this.errorMessage.set(message);
    }
  }

  keywordText(entry: BookmarkEntry): string {
    return entry.keywords.map((keyword) => this.formatKeywordForDisplay(keyword)).join(' ');
  }

  private keywordsSearchText(entry: BookmarkEntry): string {
    return entry.keywords.join(' ');
  }

  formatLastAccess(lastAccess: string): string {
    if (!lastAccess) {
      return '';
    }

    const date = new Date(lastAccess);

    if (Number.isNaN(date.getTime())) {
      return '';
    }

    const year = date.getFullYear();
    const month = String(date.getMonth() + 1).padStart(2, '0');
    const day = String(date.getDate()).padStart(2, '0');

    return `${year}${month}${day}`;
  }

  setSort(column: SortColumn, direction: 'asc' | 'desc'): void {
    this.sortColumn.set(column);
    this.sortDirection.set(direction);
  }

  isSortActive(column: SortColumn, direction: 'asc' | 'desc'): boolean {
    return this.sortColumn() === column && this.sortDirection() === direction;
  }

  toggleKeywordListPanel(mode: KeywordListPanel): void {
    this.keywordListPanel.update((current) => (current === mode ? null : mode));
  }

  selectKeywordForFilter(keyword: string): void {
    this.regexFilterMode.set(false);
    this.filterText.set(keyword);
  }

  clearFilter(): void {
    this.filterText.set('');
  }

  toggleRegexFilterMode(): void {
    this.regexFilterMode.update((enabled) => {
      if (enabled) {
        this.showRegexCribSheet.set(false);
      }

      return !enabled;
    });
  }

  toggleRegexCribSheet(): void {
    this.showRegexCribSheet.update((open) => !open);
  }

  closeRegexCribSheet(): void {
    this.showRegexCribSheet.set(false);
  }

  applyRegexExample(pattern: string): void {
    this.filterText.set(pattern);
    this.closeRegexCribSheet();
  }

  @HostListener('document:keydown.escape')
  onEscape(): void {
    if (this.showRegexCribSheet()) {
      this.closeRegexCribSheet();
    }
  }

  pinRow(entryId: string): void {
    if (this.pinnedEntryId() === entryId) {
      return;
    }

    this.pinnedEntryOrder.set(this.buildSortedEntries(this.filteredEntries()).map((entry) => entry.id));
    this.pinnedEntryId.set(entryId);
  }

  onRowFocusOut(event: FocusEvent, entryId: string): void {
    const row = event.currentTarget as HTMLElement | null;

    if (!row) {
      return;
    }

    queueMicrotask(() => {
      if (this.pinnedEntryId() !== entryId) {
        return;
      }

      const activeElement = document.activeElement;

      if (activeElement && row.contains(activeElement)) {
        return;
      }

      this.clearPinnedRow();
    });
  }

  private clearPinnedRow(): void {
    this.pinnedEntryId.set(null);
    this.pinnedEntryOrder.set(null);
  }

  private buildSortedEntries(entries: BookmarkEntry[]): BookmarkEntry[] {
    const column = this.sortColumn();
    const direction = this.sortDirection();

    return [...entries].sort((left, right) => {
      let comparison = 0;

      if (column === 'keywords') {
        comparison = this.keywordsSearchText(left).localeCompare(this.keywordsSearchText(right), undefined, {
          sensitivity: 'base',
        });
      } else {
        const leftTime = left.lastAccess ? Date.parse(left.lastAccess) : 0;
        const rightTime = right.lastAccess ? Date.parse(right.lastAccess) : 0;
        comparison = leftTime - rightTime;
      }

      return direction === 'asc' ? comparison : -comparison;
    });
  }

  private collectKeywordStats(): KeywordStat[] {
    const stats = new Map<string, KeywordStat>();

    for (const entry of this.entries()) {
      for (const keyword of entry.keywords) {
        const key = keyword.toLocaleLowerCase();
        const existing = stats.get(key);

        if (existing) {
          existing.count += 1;
        } else {
          stats.set(key, { display: keyword, count: 1 });
        }
      }
    }

    return [...stats.values()];
  }

  private parseKeywords(text: string): string[] {
    const keywords: string[] = [];
    let index = 0;

    while (index < text.length) {
      while (index < text.length && /\s/.test(text[index])) {
        index++;
      }

      if (index >= text.length) {
        break;
      }

      if (text[index] === '"') {
        index++;
        let value = '';

        while (index < text.length) {
          const char = text[index];

          if (char === '\\') {
            if (index + 1 < text.length) {
              value += text[index + 1];
              index += 2;
              continue;
            }

            value += char;
            index++;
            continue;
          }

          if (char === '"') {
            index++;
            break;
          }

          value += char;
          index++;
        }

        if (value) {
          keywords.push(value);
        }

        continue;
      }

      const start = index;

      while (index < text.length && !/\s/.test(text[index]) && text[index] !== '"') {
        index++;
      }

      const word = text.slice(start, index);

      if (word) {
        keywords.push(word);
      }
    }

    return keywords;
  }

  private formatKeywordForDisplay(keyword: string): string {
    if (!/[\s"]/.test(keyword)) {
      return keyword;
    }

    return `"${keyword.replace(/\\/g, '\\\\').replace(/"/g, '\\"')}"`;
  }

  private normalizeStoredKeywords(keywords: string[]): string[] {
    return keywords.flatMap((keyword) => this.parseKeywords(keyword));
  }

  private buildFilterRegex(filter: string): RegExp {
    return new RegExp(filter, 'i');
  }

  private async openStoredFile(storedFile: unknown, password: string): Promise<BookmarkFile> {
    if (!this.isEncryptedBookmarkFile(storedFile)) {
      this.salt = this.bytesToBase64(crypto.getRandomValues(new Uint8Array(16)));
      this.cryptoKey = await this.deriveKey(password, this.salt, KEY_ITERATIONS);
      await this.saveEncryptedFile(SEED_BOOKMARK_FILE);
      return SEED_BOOKMARK_FILE;
    }

    this.salt = storedFile.kdf.salt;
    this.cryptoKey = await this.deriveKey(password, this.salt, storedFile.kdf.iterations);
    return this.decryptBookmarkFile(storedFile);
  }

  private createEntry(): BookmarkEntry {
    return {
      id: globalThis.crypto?.randomUUID?.() ?? String(Date.now()),
      url: '',
      keywords: [],
      lastAccess: new Date().toISOString(),
      attributes: {},
    };
  }

  private normalizeUrl(url: string): string {
    const trimmedUrl = url.trim();
    return /^[a-z][a-z\d+\-.]*:\/\//i.test(trimmedUrl) ? trimmedUrl : `https://${trimmedUrl}`;
  }

  private updateEntry(entryId: string, changes: Partial<BookmarkEntry>): void {
    this.updateEntries((entries) =>
      entries.map((entry) => (entry.id === entryId ? { ...entry, ...changes } : entry)),
    );
  }

  private updateEntries(updater: (entries: BookmarkEntry[]) => BookmarkEntry[]): void {
    this.setEntries(updater(this.entries()));
  }

  private setEntries(entries: BookmarkEntry[]): void {
    this.entries.set(entries);
    this.scheduleSave();
  }

  private scheduleSave(): void {
    if (this.saveTimer) {
      clearTimeout(this.saveTimer);
    }

    this.saveTimer = setTimeout(() => {
      void this.saveEntries();
    }, 300);
  }

  private async saveEntries(): Promise<void> {
    const file: BookmarkFile = {
      version: 1,
      entries: this.entries(),
    };

    try {
      await this.saveEncryptedFile(file);
      this.errorMessage.set('');
    } catch (error) {
      const message = error instanceof Error ? error.message : 'Could not save bookmarks';
      this.errorMessage.set(message);
    }
  }

  private async saveEncryptedFile(file: BookmarkFile): Promise<void> {
    if (!this.cryptoKey || !this.salt) {
      throw new Error('Bookmarks are locked. Unlock before saving.');
    }

    const encryptedFile = await this.encryptBookmarkFile(file, this.cryptoKey, this.salt);
    await this.http.put<EncryptedBookmarkFile>(API_URL, encryptedFile).toPromise();
  }

  private async encryptBookmarkFile(file: BookmarkFile, key: CryptoKey | null, salt: string): Promise<EncryptedBookmarkFile> {
    if (!key) {
      throw new Error('Encryption key is unavailable.');
    }

    const iv = crypto.getRandomValues(new Uint8Array(12));
    const encodedFile = new TextEncoder().encode(JSON.stringify(file));
    const ciphertext = await crypto.subtle.encrypt({ name: 'AES-GCM', iv }, key, encodedFile);

    return {
      version: 1,
      encrypted: true,
      algorithm: 'AES-GCM',
      kdf: {
        name: 'PBKDF2',
        hash: 'SHA-256',
        iterations: KEY_ITERATIONS,
        salt,
      },
      iv: this.bytesToBase64(iv),
      data: this.bytesToBase64(new Uint8Array(ciphertext)),
    };
  }

  private async decryptBookmarkFile(file: EncryptedBookmarkFile): Promise<BookmarkFile> {
    if (!this.cryptoKey) {
      throw new Error('Encryption key is unavailable.');
    }

    try {
      const decrypted = await crypto.subtle.decrypt(
        { name: 'AES-GCM', iv: this.base64ToBytes(file.iv) },
        this.cryptoKey,
        this.base64ToBytes(file.data),
      );
      const parsed = JSON.parse(new TextDecoder().decode(decrypted)) as Partial<BookmarkFile>;

      return {
        version: 1,
        entries: this.validateEntries(parsed.entries),
      };
    } catch {
      throw new Error('Incorrect password or encrypted bookmark file is corrupt.');
    }
  }

  private async deriveKey(password: string, salt: string, iterations: number): Promise<CryptoKey> {
    const keyMaterial = await crypto.subtle.importKey('raw', new TextEncoder().encode(password), 'PBKDF2', false, [
      'deriveKey',
    ]);

    return crypto.subtle.deriveKey(
      {
        name: 'PBKDF2',
        salt: this.base64ToBytes(salt),
        iterations,
        hash: 'SHA-256',
      },
      keyMaterial,
      { name: 'AES-GCM', length: 256 },
      false,
      ['encrypt', 'decrypt'],
    );
  }

  private touchUnlockedSession(): void {
    if (this.isUnlocked()) {
      this.resetAutoLock();
    }
  }

  private resetAutoLock(): void {
    if (this.lockTimer) {
      clearTimeout(this.lockTimer);
    }

    this.lockTimer = setTimeout(() => {
      this.lockBookmarks();
    }, AUTO_LOCK_MS);
  }

  private lockBookmarks(): void {
    if (this.saveTimer) {
      clearTimeout(this.saveTimer);
      void this.saveEntries();
    }

    this.entries.set([]);
    this.filterText.set('');
    this.regexFilterMode.set(false);
    this.showRegexCribSheet.set(false);
    this.keywordListPanel.set(null);
    this.clearPinnedRow();
    this.password.set('');
    this.newPassword.set('');
    this.confirmPassword.set('');
    this.cryptoKey = null;
    this.salt = '';
    this.isUnlocked.set(false);
    this.hasEnteredApp.set(false);
    this.isChangingPassword.set(false);
    this.errorMessage.set('Bookmarks locked after 30 minutes of inactivity.');
  }

  private validateEntries(entries: unknown): BookmarkEntry[] {
    if (!Array.isArray(entries)) {
      throw new Error('JSON must contain an entries array.');
    }

    return entries.map((entry, index) => {
      if (!this.isRecord(entry)) {
        throw new Error(`Entry ${index + 1} must be an object.`);
      }

      const url = typeof entry['url'] === 'string' ? entry['url'] : '';
      const keywords = Array.isArray(entry['keywords'])
        ? this.normalizeStoredKeywords(
            entry['keywords'].filter((keyword): keyword is string => typeof keyword === 'string'),
          )
        : typeof entry['keywords'] === 'string'
          ? this.parseKeywords(entry['keywords'])
          : [];
      const attributes = this.isRecord(entry['attributes']) ? entry['attributes'] : {};
      const lastAccess = typeof entry['lastAccess'] === 'string' ? entry['lastAccess'] : '';

      return {
        id: typeof entry['id'] === 'string' ? entry['id'] : this.createEntry().id,
        url,
        keywords,
        lastAccess,
        attributes,
      };
    });
  }

  private isEncryptedBookmarkFile(value: unknown): value is EncryptedBookmarkFile {
    if (!this.isRecord(value) || value['encrypted'] !== true || value['algorithm'] !== 'AES-GCM') {
      return false;
    }

    const kdf = value['kdf'];

    return (
      this.isRecord(kdf) &&
      kdf['name'] === 'PBKDF2' &&
      kdf['hash'] === 'SHA-256' &&
      typeof kdf['iterations'] === 'number' &&
      typeof kdf['salt'] === 'string' &&
      typeof value['iv'] === 'string' &&
      typeof value['data'] === 'string'
    );
  }

  private bytesToBase64(bytes: Uint8Array): string {
    let binary = '';
    bytes.forEach((byte) => {
      binary += String.fromCharCode(byte);
    });
    return btoa(binary);
  }

  private base64ToBytes(value: string): Uint8Array {
    return Uint8Array.from(atob(value), (character) => character.charCodeAt(0));
  }

  private isRecord(value: unknown): value is Record<string, unknown> {
    return typeof value === 'object' && value !== null && !Array.isArray(value);
  }
}
