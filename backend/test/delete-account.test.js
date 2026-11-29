import { env } from 'cloudflare:test';
import { afterEach, describe, expect, it } from 'vitest';
import { call, cookiesFrom, insertImport, register } from './helpers.js';

const soup = { en: { name: 'Soup', ingredients: [], steps: [] }, he: { name: '', ingredients: [], steps: [] } };

const signUp = async (username) => {
  const response = await register(username);
  return { cookie: cookiesFrom(response), id: (await response.json()).user.id };
};

// A recipe with a tag and a picture, plus one in "Recently deleted", all belonging to `user`.
const fillAccount = async (user) => {
  const { recipe } = await (await call('/api/recipes', { method: 'POST', cookie: user.cookie, body: soup })).json();
  await call(`/api/recipes/${recipe.id}/tags`, { method: 'PUT', cookie: user.cookie, body: { tags: ['Dinner'] } });
  await env.DB.prepare(`INSERT INTO recipe_pictures (recipe_id, full, thumb, type, updated_at) VALUES (?, X'00', X'00', 'image/jpeg', 1)`)
    .bind(recipe.id)
    .run();
  const { recipe: second } = await (await call('/api/recipes', { method: 'POST', cookie: user.cookie, body: soup })).json();
  await call(`/api/recipes/${second.id}`, { method: 'DELETE', cookie: user.cookie });
  await insertImport(user.id);
};

const countFor = async (userId) =>
  (
    await env.DB.prepare(
      `SELECT (SELECT COUNT(*) FROM users WHERE id = ?1) AS users,
              (SELECT COUNT(*) FROM recipes WHERE user_id = ?1) AS recipes,
              (SELECT COUNT(*) FROM tags WHERE user_id = ?1) AS tags,
              (SELECT COUNT(*) FROM deleted_recipes WHERE user_id = ?1) AS deleted,
              (SELECT COUNT(*) FROM llm_requests WHERE user_id = ?1) AS imports,
              (SELECT COUNT(*) FROM sessions WHERE user_id = ?1) AS sessions,
              (SELECT COUNT(*) FROM recipe_pictures) AS pictures,
              (SELECT COUNT(*) FROM deleted_recipe_pictures) AS deletedPictures`,
    )
      .bind(userId)
      .first()
  );

const deleteMe = (cookie) => call('/api/auth/me', { method: 'DELETE', cookie });

// The database never lets the admin row go, so lift that rule to empty the table after a test.
afterEach(async () => {
  const { sql } = await env.DB.prepare(`SELECT sql FROM sqlite_master WHERE name = 'users_admin_not_deleted'`).first();
  await env.DB.prepare('DROP TRIGGER users_admin_not_deleted').run();
  await env.DB.prepare('DELETE FROM users WHERE is_admin = 1').run();
  await env.DB.prepare(sql).run();
});

describe('DELETE /api/auth/me', () => {
  it('deletes the user with their recipes, tags, pictures and logins, and leaves others alone', async () => {
    const dana = await signUp('dana');
    const noa = await signUp('noa');
    await fillAccount(dana);
    await call('/api/recipes', { method: 'POST', cookie: noa.cookie, body: soup });
    const before = await countFor(dana.id);
    expect(before).toMatchObject({ users: 1, recipes: 1, tags: 1, deleted: 1, imports: 1, pictures: 1 });

    const response = await deleteMe(dana.cookie);
    expect(response.status).toBe(200);
    expect(response.headers.getSetCookie().some((c) => c.startsWith('session=;'))).toBe(true);
    expect(await countFor(dana.id)).toEqual({ users: 0, recipes: 0, tags: 0, deleted: 0, imports: 0, sessions: 0, pictures: 0, deletedPictures: 0 });

    expect((await call('/api/auth/me', { cookie: dana.cookie })).status).toBe(401);
    expect((await (await call('/api/recipes', { cookie: noa.cookie })).json()).recipes).toHaveLength(1);
    // The name and the place among the 50 are free again.
    expect((await register('dana')).status).toBe(201);
  });

  it('refuses the admin', async () => {
    const admin = await signUp('boss');
    await env.DB.prepare('UPDATE users SET is_admin = 1 WHERE id = ?').bind(admin.id).run();
    const response = await deleteMe(admin.cookie);
    expect(response.status).toBe(403);
    expect((await response.json()).error).toBe('admin_cannot_delete');
    expect((await countFor(admin.id)).users).toBe(1);
  });

  it('lets the admin acting as a user delete that user, and the device is the admin again', async () => {
    const admin = await signUp('boss');
    await env.DB.prepare('UPDATE users SET is_admin = 1 WHERE id = ?').bind(admin.id).run();
    const dana = await signUp('dana');
    await call('/api/admin/impersonate', { method: 'POST', cookie: admin.cookie, body: { userId: dana.id } });

    expect((await deleteMe(admin.cookie)).status).toBe(200);
    expect((await countFor(dana.id)).users).toBe(0);
    const me = await (await call('/api/auth/me', { cookie: admin.cookie })).json();
    expect(me.user).toMatchObject({ username: 'boss', is_admin: true });
  });

  it('requires a login', async () => {
    expect((await deleteMe()).status).toBe(401);
  });
});
