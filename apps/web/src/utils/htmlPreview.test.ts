import { JSDOM } from 'jsdom';
import { describe, expect, it, vi } from 'vitest';
import {
  HTML_PREVIEW_REFERRER_POLICY,
  HTML_PREVIEW_SANDBOX,
  buildHtmlPreviewDocument,
  injectHtmlPreviewAnchorBridge,
} from './htmlPreview';

describe('HTML preview sandbox policy', () => {
  it('allows interactive scripts without exposing the Light Note origin', () => {
    const tokens = new Set(HTML_PREVIEW_SANDBOX.split(/\s+/));

    expect(tokens).toContain('allow-scripts');
    expect(tokens).toContain('allow-pointer-lock');
    expect(tokens).not.toContain('allow-same-origin');
  });

  it.each([
    'allow-forms',
    'allow-popups',
    'allow-downloads',
    'allow-top-navigation',
    'allow-top-navigation-by-user-activation',
  ])('does not grant %s', (permission) => {
    expect(HTML_PREVIEW_SANDBOX.split(/\s+/)).not.toContain(permission);
  });

  it('does not expose the Light Note page as a referrer', () => {
    expect(HTML_PREVIEW_REFERRER_POLICY).toBe('no-referrer');
  });

  it('injects the anchor bridge at the start of head without changing the sandbox policy', () => {
    const source = '<!doctype html><html><head><title>目录</title></head><body>正文</body></html>';
    const result = injectHtmlPreviewAnchorBridge(source);

    expect(result).toMatch(/^<!doctype html><html><head><script data-light-note-anchor-bridge>/);
    expect(result).toContain("source.closest('a[href]')");
    expect(result).toContain('decodeURIComponent(rawHash)');
    expect(result).toContain('document.getElementsByName(candidate)');
    expect(result).toContain('const anchorOffset = 10;');
    expect(result).toContain('targetTop - anchorOffset');
    expect(result).toContain('<title>目录</title>');
  });

  it('supports legacy HTML without head and only injects once', () => {
    const source = '<!doctype html><a href="#%E7%AB%A0%E8%8A%82">章节</a><a name="章节">正文</a>';
    const first = injectHtmlPreviewAnchorBridge(source);
    const second = injectHtmlPreviewAnchorBridge(first);

    expect(first.startsWith('<!doctype html><script data-light-note-anchor-bridge>')).toBe(true);
    expect(second).toBe(first);
    expect(second.match(/data-light-note-anchor-bridge/g)).toHaveLength(1);
  });

  it('injects before SingleFile comments when the document only has an html tag', () => {
    const source = '<html style><!-- Page saved with SingleFile --><meta charset=utf-8><body>正文</body>';
    const result = injectHtmlPreviewAnchorBridge(source);

    expect(result).toMatch(/^<html style><script data-light-note-anchor-bridge>[\s\S]*<\/script><!-- Page saved/);
  });

  it('prevents file navigation inside the preview without claiming text or overriding a handled drop', () => {
    const dom = new JSDOM(buildHtmlPreviewDocument('<body>预览</body>'), { runScripts: 'dangerously' });
    const target = dom.window.document.body;
    const drag = (type: string, types: string[]) => {
      const event = new dom.window.Event(type, { bubbles: true, cancelable: true });
      const dataTransfer = { types, dropEffect: 'copy' };
      Object.defineProperty(event, 'dataTransfer', { value: dataTransfer });
      target.dispatchEvent(event);
      return { prevented: event.defaultPrevented, effect: dataTransfer.dropEffect };
    };
    expect(drag('dragover', ['Files'])).toEqual({ prevented: true, effect: 'none' });
    expect(drag('drop', ['Files']).prevented).toBe(true);
    expect(drag('dragover', ['text/plain']).prevented).toBe(false);
    expect(drag('drop', ['text/plain']).prevented).toBe(false);
    target.addEventListener('dragover', (event) => event.preventDefault());
    expect(drag('dragover', ['Files'])).toEqual({ prevented: true, effect: 'copy' });
    dom.window.close();
  });

  it('scrolls to a percent-encoded legacy name anchor inside the isolated document', () => {
    const source =
      '<!doctype html><a href="#%E7%AB%A0%E8%8A%82"><span>章节目录</span></a><div></div><a name="章节">正文</a>';
    const dom = new JSDOM(injectHtmlPreviewAnchorBridge(source), {
      runScripts: 'dangerously',
      url: 'https://preview.invalid/document',
    });
    const target = dom.window.document.getElementsByName('章节')[0];
    const scrollTo = vi.fn();
    Object.defineProperty(dom.window, 'scrollTo', { configurable: true, value: scrollTo });
    Object.defineProperty(dom.window, 'scrollY', { configurable: true, value: 120 });
    Object.defineProperty(target, 'getBoundingClientRect', {
      configurable: true,
      value: () => ({ top: 230 }) as DOMRect,
    });

    const event = new dom.window.MouseEvent('click', { bubbles: true, cancelable: true, button: 0 });
    dom.window.document.querySelector('a span')?.dispatchEvent(event);

    expect(event.defaultPrevented).toBe(true);
    expect(scrollTo).toHaveBeenCalledWith({ top: 340, behavior: 'smooth' });
    dom.window.close();
  });
});

describe('HTML srcdoc document', () => {
  it('isolates relative URLs while preserving interactive source', () => {
    const result = buildHtmlPreviewDocument(
      '<!doctype html><html><head></head><body><img src="photo.png"><script>window.started=true</script></body></html>',
    );
    const dom = new JSDOM(result, { url: 'https://boluo66.top/app' });
    expect(dom.window.document.baseURI).toBe('about:blank');
    expect(dom.window.document.querySelector('img')?.src).not.toContain('boluo66.top');
    expect(result).toContain('<script>window.started=true</script>');
    dom.window.close();
  });
  it('preserves an explicit saved-page base URL', () => {
    const result = buildHtmlPreviewDocument(
      '<html><head><base href="https://example.com/saved/"></head><body><img src="photo.png"></body></html>',
    );
    const dom = new JSDOM(result);
    expect(dom.window.document.querySelector('img')?.src).toBe('https://example.com/saved/photo.png');
    expect(dom.window.document.querySelectorAll('base')).toHaveLength(1);
    dom.window.close();
  });
  it.each(['', '/assets/', '../'])('does not inherit the app origin through a relative base: %s', (href) => {
    const result = buildHtmlPreviewDocument(`<html><head><base href="${href}"></head><body></body></html>`);
    const dom = new JSDOM(result, { url: 'https://boluo66.top/app' });
    expect(dom.window.document.baseURI).toBe('about:blank');
    dom.window.close();
  });
  it('renders an empty file as an isolated document', () => {
    expect(buildHtmlPreviewDocument('')).toContain('<base href="about:blank">');
  });
});
