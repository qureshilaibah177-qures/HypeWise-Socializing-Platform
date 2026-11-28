import { afterEach, beforeEach, describe, expect, it } from 'vitest';
import { setAccessToken } from './session';
import { contentApi } from './contentApi';

interface Call {
  url: string;
  init: RequestInit;
}

const realFetch = globalThis.fetch;
let calls: Call[] = [];
let respond: () => Response = () => new Response(JSON.stringify({ data: {} }), { status: 200, headers: { 'Content-Type': 'application/json' } });

beforeEach(() => {
  calls = [];
  setAccessToken('tok');
  globalThis.fetch = ((input: RequestInfo | URL, init?: RequestInit) => {
    calls.push({ url: String(input), init: init ?? {} });
    return Promise.resolve(respond());
  }) as typeof fetch;
});
afterEach(() => {
  globalThis.fetch = realFetch;
  setAccessToken(null);
});

const last = () => calls[calls.length - 1]!;
const header = (name: string) => (last().init.headers as Record<string, string>)[name];

describe('createPost', () => {
  it('sends a text-only post exactly as before images existed', async () => {
    await contentApi.createPost('hello');
    expect(last().url.endsWith('/posts')).toBe(true);
    expect(last().init.method).toBe('POST');
    expect(JSON.parse(String(last().init.body))).toEqual({ content: 'hello' });
    await contentApi.createPost('hello', []);
    expect(JSON.parse(String(last().init.body))).toEqual({ content: 'hello' });
  });
  it('sends the uploaded image ids in order, and allows an image-only post', async () => {
    await contentApi.createPost('', ['b', 'a']);
    expect(JSON.parse(String(last().init.body))).toEqual({ content: '', imageIds: ['b', 'a'] });
  });
});

describe('updatePost', () => {
  it('leaves images out of the request when they did not change', async () => {
    await contentApi.updatePost('p1', 'new text');
    expect(last().init.method).toBe('PATCH');
    expect(last().url.endsWith('/posts/p1')).toBe(true);
    expect(JSON.parse(String(last().init.body))).toEqual({ content: 'new text' });
  });
  it('sends the complete list when images changed, including an empty list to remove them all', async () => {
    await contentApi.updatePost('p1', 'x', ['a', 'c']);
    expect(JSON.parse(String(last().init.body))).toEqual({ content: 'x', imageIds: ['a', 'c'] });
    await contentApi.updatePost('p1', 'x', []);
    expect(JSON.parse(String(last().init.body))).toEqual({ content: 'x', imageIds: [] });
  });
});

describe('uploadImage', () => {
  it('posts the processed image as raw bytes with its own content type and the access token', async () => {
    respond = () => new Response(JSON.stringify({ data: { id: 'img-1', contentType: 'image/jpeg', sizeBytes: 3 } }), { status: 201, headers: { 'Content-Type': 'application/json' } });
    const blob = new Blob([new Uint8Array([0xff, 0xd8, 0xff])], { type: 'image/jpeg' });
    const result = await contentApi.uploadImage(blob);
    expect(result).toEqual({ id: 'img-1', contentType: 'image/jpeg', sizeBytes: 3 });
    expect(last().url.endsWith('/post-images')).toBe(true);
    expect(last().init.method).toBe('POST');
    expect(last().init.body).toBe(blob);
    expect(header('Content-Type')).toBe('image/jpeg');
    expect(header('Authorization')).toBe('Bearer tok');
    expect(last().init.credentials).toBe('include');
  });
  it('passes the abort signal on, so a removed photo cancels its upload', async () => {
    const controller = new AbortController();
    await contentApi.uploadImage(new Blob(['x'], { type: 'image/jpeg' }), controller.signal);
    expect(last().init.signal).toBe(controller.signal);
  });
  it('turns a server rejection into an ApiClientError with its status', async () => {
    respond = () => new Response(JSON.stringify({ error: { code: 'PAYLOAD_TOO_LARGE', message: 'too big' } }), { status: 413, headers: { 'Content-Type': 'application/json' } });
    const error = await contentApi.uploadImage(new Blob(['x'], { type: 'image/jpeg' })).then(
      () => null,
      (caught: unknown) => caught,
    );
    expect(error).toMatchObject({ status: 413, code: 'PAYLOAD_TOO_LARGE' });
  });
});

describe('discardImage', () => {
  it('deletes an uploaded image by id', async () => {
    respond = () => new Response(null, { status: 204 });
    await contentApi.discardImage('img/1');
    expect(last().init.method).toBe('DELETE');
    expect(last().url.endsWith('/post-images/img%2F1')).toBe(true);
  });
});
