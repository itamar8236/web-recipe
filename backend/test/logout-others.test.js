import { env } from 'cloudflare:test';
import { afterEach, describe, expect, it } from 'vitest';
import { call, cookiesFrom, register, registerPending } from './helpers.js';

const signUp = async (username) => {
  const response = await register(username);
  return { cookie: cookiesFrom(response), id: (await response.json()).user.id };
};

// Another device: a login with no device cookie gets its own sessions row.
const loginElsewhere = async (username) =>
  cookiesFrom(await call('/api/auth/login', { method: 'POST', body: { username, password: 'password123' } }));

const logoutOthers = (cookie) => call('/api/auth/logout-others', { method: 'POST', cookie });
const status = async (cookie) => (await call('/api/auth/me', { cookie })).status;

// The database never lets the admin row go, so lift that rule to empty the table after a test.
afterEach(async () => {
  const { sql } = await env.DB.prepare(`SELECT sql FROM sqlite_master WHERE name = 'users_admin_not_deleted'`).first();
  await env.DB.prepare('DROP TRIGGER users_admin_not_deleted').run();
  await env.DB.prepare('DELETE FROM users WHERE is_admin = 1').run();
  await env.DB.prepare(sql).run();
});

describe('POST /api/auth/logout-others', () => {
  it("logs out the user's other devices, keeps this one, and leaves other users alone", async () => {
    const dana = await signUp('dana');
    const danaPhone = await loginElsewhere('dana');
    const danaTablet = await loginElsewhere('dana');
    const noa = await signUp('noa');
    const noaPhone = await loginElsewhere('noa');

    const response = await logoutOthers(dana.cookie);
    expect(response.status).toBe(200);
    expect(await response.json()).toEqual({ loggedOut: 2 });
    expect(response.headers.getSetCookie()).toEqual([]);

    expect(await status(dana.cookie)).toBe(200);
    expect(await status(danaPhone)).toBe(401);
    expect(await status(danaTablet)).toBe(401);
    expect(await status(noa.cookie)).toBe(200);
    expect(await status(noaPhone)).toBe(200);
  });

  it('logs out nothing when this is the only device', async () => {
    const dana = await signUp('dana');
    expect(await (await logoutOthers(dana.cookie)).json()).toEqual({ loggedOut: 0 });
    expect(await status(dana.cookie)).toBe(200);
  });

  it('logs out the acting-as user\'s devices, never the admin\'s', async () => {
    const admin = await signUp('boss');
    await env.DB.prepare('UPDATE users SET is_admin = 1 WHERE id = ?').bind(admin.id).run();
    const adminLaptop = await loginElsewhere('boss');
    const dana = await signUp('dana');
    const danaPhone = await loginElsewhere('dana');
    await call('/api/admin/impersonate', { method: 'POST', cookie: admin.cookie, body: { userId: dana.id } });

    expect(await (await logoutOthers(admin.cookie)).json()).toEqual({ loggedOut: 2 });

    expect(await status(dana.cookie)).toBe(401);
    expect(await status(danaPhone)).toBe(401);
    const me = await (await call('/api/auth/me', { cookie: admin.cookie })).json();
    expect(me.user.username).toBe('dana');
    expect(await status(adminLaptop)).toBe(200);
  });

  it('refuses a guest and a waiting sign-up', async () => {
    expect((await logoutOthers(undefined)).status).toBe(401);
    const pending = await registerPending('dana');
    const response = await logoutOthers(cookiesFrom(pending));
    expect(response.status).toBe(403);
    expect((await response.json()).error).toBe('pending_approval');
  });
});
