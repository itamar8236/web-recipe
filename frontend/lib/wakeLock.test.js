import { describe, expect, it, vi } from 'vitest';
import { keepScreenOn } from './wakeLock';

function fakeSentinel() {
  return { release: vi.fn(() => Promise.resolve()) };
}

function fakeDocument() {
  const listeners = new Set();
  return {
    visibilityState: 'visible',
    addEventListener: (type, fn) => listeners.add(fn),
    removeEventListener: (type, fn) => listeners.delete(fn),
    show() {
      this.visibilityState = 'visible';
      listeners.forEach((fn) => fn());
    },
    hide() {
      this.visibilityState = 'hidden';
      listeners.forEach((fn) => fn());
    },
    listenerCount: () => listeners.size,
  };
}

const settle = () => new Promise((resolve) => setTimeout(resolve, 0));

describe('keepScreenOn', () => {
  it('asks for the lock and releases it when turned off', async () => {
    const sentinel = fakeSentinel();
    const nav = { wakeLock: { request: vi.fn(() => Promise.resolve(sentinel)) } };
    const doc = fakeDocument();
    const stop = keepScreenOn(nav, doc);
    await settle();
    expect(nav.wakeLock.request).toHaveBeenCalledWith('screen');
    stop();
    expect(sentinel.release).toHaveBeenCalled();
    expect(doc.listenerCount()).toBe(0);
  });

  it('asks again when the page becomes visible, not when it is hidden', async () => {
    const nav = { wakeLock: { request: vi.fn(() => Promise.resolve(fakeSentinel())) } };
    const doc = fakeDocument();
    keepScreenOn(nav, doc);
    await settle();
    doc.hide();
    expect(nav.wakeLock.request).toHaveBeenCalledTimes(1);
    doc.show();
    await settle();
    expect(nav.wakeLock.request).toHaveBeenCalledTimes(2);
  });

  it('releases a lock that arrives after it was turned off', async () => {
    const sentinel = fakeSentinel();
    let resolve;
    const nav = { wakeLock: { request: () => new Promise((r) => { resolve = r; }) } };
    const stop = keepScreenOn(nav, fakeDocument());
    stop();
    resolve(sentinel);
    await settle();
    expect(sentinel.release).toHaveBeenCalled();
  });

  it('does nothing where the API is missing or refuses', async () => {
    expect(() => keepScreenOn({}, fakeDocument())()).not.toThrow();
    const refusing = { wakeLock: { request: () => Promise.reject(new Error('NotAllowedError')) } };
    const stop = keepScreenOn(refusing, fakeDocument());
    await settle();
    expect(() => stop()).not.toThrow();
  });
});
