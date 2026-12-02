import { beforeEach, describe, expect, it } from 'vitest';
import {
  SERVER_URL_STORAGE_KEY,
  clearSavedServerUrl,
  getSavedServerUrl,
  isValidServerUrl,
  normalizeServerUrl,
  saveServerUrl,
} from '../src/storage.js';

describe('storage: normalizeServerUrl', () => {
  it('adds http:// when protocol is missing and strips trailing slashes', () => {
    expect(normalizeServerUrl('localhost:8080')).toBe('http://localhost:8080');
    expect(normalizeServerUrl('localhost:8080/')).toBe('http://localhost:8080');
    expect(normalizeServerUrl('127.0.0.1:8080///')).toBe('http://127.0.0.1:8080');
  });

  it('preserves https:// and subpaths without trailing slash', () => {
    expect(normalizeServerUrl('https://api.example.com/')).toBe('https://api.example.com');
    expect(normalizeServerUrl('  HTTPS://API.EXAMPLE.COM/v1/  ')).toBe('https://api.example.com/v1');
  });

  it('rejects empty, whitespace, unsupported schemes, and malformed URLs', () => {
    expect(() => normalizeServerUrl('')).toThrow();
    expect(() => normalizeServerUrl('   ')).toThrow();
    expect(() => normalizeServerUrl(null)).toThrow();
    expect(() => normalizeServerUrl('ftp://localhost:8080')).toThrow();
    expect(() => normalizeServerUrl('javascript:alert(1)')).toThrow();
    expect(() => normalizeServerUrl('http://')).toThrow();
    expect(() => normalizeServerUrl('http://local host:8080')).toThrow();
    expect(() => normalizeServerUrl('http://localhost:8080?foo=bar')).toThrow();
    expect(() => normalizeServerUrl('http://user:pass@localhost:8080')).toThrow();
  });

  it('validates server URLs with isValidServerUrl', () => {
    expect(isValidServerUrl('http://localhost:8080')).toBe(true);
    expect(isValidServerUrl('localhost:8080')).toBe(true);
    expect(isValidServerUrl('ftp://localhost:8080')).toBe(false);
    expect(isValidServerUrl('')).toBe(false);
  });
});

describe('storage: localStorage persistence', () => {
  beforeEach(() => {
    window.localStorage.clear();
  });

  it('returns empty string when URL is not stored or corrupted', () => {
    expect(getSavedServerUrl()).toBe('');

    window.localStorage.setItem(SERVER_URL_STORAGE_KEY, 'ftp://invalid');
    expect(getSavedServerUrl()).toBe('');
  });

  it('normalizes and persists URL under expense_splitter_server_url', () => {
    const saved = saveServerUrl('localhost:8080///');

    expect(saved).toBe('http://localhost:8080');
    expect(window.localStorage.getItem(SERVER_URL_STORAGE_KEY)).toBe('http://localhost:8080');
    expect(getSavedServerUrl()).toBe('http://localhost:8080');
  });

  it('clears saved server URL', () => {
    saveServerUrl('http://localhost:8080');
    clearSavedServerUrl();

    expect(window.localStorage.getItem(SERVER_URL_STORAGE_KEY)).toBeNull();
    expect(getSavedServerUrl()).toBe('');
  });
});
