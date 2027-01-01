import assert from 'node:assert/strict';
import { after, before, beforeEach, test } from 'node:test';
import jwt from 'jsonwebtoken';
import { codeOf, JWT_SECRET, PASSWORD, startTestApp } from '../../../test/helpers.ts';
import { Shop } from '../shops/shop.model.ts';
import { User } from './user.model.ts';

let app: Awaited<ReturnType<typeof startTestApp>>;
before(async () => {
  app = await startTestApp();
});
after(() => app.stop());
beforeEach(async () => {
  await Promise.all([User.deleteMany(), Shop.deleteMany()]);
});

test('sign-up creates a shop, its owner and a working login', async () => {
  const { data } = await app.register();
  const { token, user } = data.register;
  assert.equal(user.role, 'OWNER');
  assert.equal(user.phone, '+25779123456');
  assert.equal(user.shop.linkName, 'chez-aimee');
  assert.equal(user.shop.paidUntil, null);
  assert.equal((await app.me(token)).data.me.id, user.id);
  assert.equal(String((await Shop.findOne())?.ownerId), user.id);
});

test('the trial ends 21 days after sign-up at the latest', async () => {
  const { data } = await app.register();
  const days = (Date.parse(data.register.user.shop.trialEndsAt) - Date.now()) / 86_400_000;
  assert.ok(Math.abs(days - 21) < 0.01);
});

test('the password is not stored as typed', async () => {
  await app.register();
  const user = await User.findOne();
  assert.match(user!.passwordHash, /^\$2[aby]\$/);
});

test('a phone is used once, however it is typed, and no shop is left behind', async () => {
  await app.register();
  for (const phone of ['79123456', '+257 79 12 34 56', '0025779123456']) {
    assert.equal(codeOf(await app.register({ phone })), 'PHONE_TAKEN');
  }
  assert.equal(await Shop.countDocuments(), 1);
});

test('the same phone sent 5 times at once makes one shop', async () => {
  const replies = await Promise.all(Array.from({ length: 5 }, () => app.register()));
  assert.equal(replies.filter((reply) => reply.data?.register).length, 1);
  assert.equal(replies.filter((reply) => codeOf(reply) === 'PHONE_TAKEN').length, 4);
  assert.equal(await Shop.countDocuments(), 1);
  assert.equal(await User.countDocuments(), 1);
});

test('two shops with the same name get different links', async () => {
  await app.register();
  const { data } = await app.register({ phone: '68123456' });
  assert.match(data.register.user.shop.linkName, /^chez-aimee-\d+$/);
});

test('bad sign-up fields are named', async () => {
  const reply = await app.register({ phone: '123', password: 'short', shopName: ' ' });
  assert.equal(codeOf(reply), 'INVALID_INPUT');
  assert.deepEqual(reply.errors![0]!.extensions.fields!.sort(), ['password', 'phone', 'shopName']);
});

test('login works, and a wrong password or phone gives the same answer', async () => {
  await app.register();
  const { data } = await app.login('79123456', PASSWORD);
  assert.ok((await app.me(data.login.token)).data.me);
  assert.equal(codeOf(await app.login('79123456', 'wrong')), 'INVALID_LOGIN');
  assert.equal(codeOf(await app.login('68000000', PASSWORD)), 'INVALID_LOGIN');
});

test('10 wrong passwords, even at once, block the login for 15 minutes', async () => {
  await app.register();
  const replies = await Promise.all(
    Array.from({ length: 14 }, () => app.login('79123456', 'wrong')),
  );
  assert.equal(replies.filter((reply) => codeOf(reply) === 'INVALID_LOGIN').length, 10);
  assert.equal(codeOf(await app.login('79123456', PASSWORD)), 'TOO_MANY_TRIES');

  const user = await User.findOne();
  const minutes = (user!.loginBlockedUntil!.getTime() - Date.now()) / 60_000;
  assert.ok(minutes > 14 && minutes <= 15);

  await User.updateOne({}, { loginBlockedUntil: new Date(Date.now() - 1) });
  assert.ok((await app.login('79123456', PASSWORD)).data.login);
});

test('a good login clears the wrong tries', async () => {
  await app.register();
  await User.updateOne({}, { failedLogins: 8 });
  await app.login('79123456', PASSWORD);
  const user = await User.findOne();
  assert.equal(user!.failedLogins, 0);
  assert.equal(user!.loginBlockedUntil, null);
});

test('a turned-off account is stopped at once', async () => {
  const { data } = await app.register();
  await User.updateOne({}, { active: false });
  assert.equal(codeOf(await app.me(data.register.token)), 'UNAUTHENTICATED');
  assert.equal(codeOf(await app.login('79123456', PASSWORD)), 'ACCOUNT_DISABLED');
});

test('a new token version signs out every phone', async () => {
  const { data } = await app.register();
  await User.updateOne({}, { $inc: { tokenVersion: 1 } });
  assert.equal(codeOf(await app.me(data.register.token)), 'UNAUTHENTICATED');
});

test('missing, forged and expired logins are refused', async () => {
  const { data } = await app.register();
  const subject = data.register.user.id;
  const forged = jwt.sign({ version: 0 }, 'another-secret', { subject });
  const expired = jwt.sign({ version: 0 }, JWT_SECRET, { subject, expiresIn: -1 });
  for (const token of [undefined, 'nonsense', forged, expired]) {
    assert.equal(codeOf(await app.me(token)), 'UNAUTHENTICATED');
  }
});

test('renewing gives 30 more days, and only to a working login', async () => {
  const { data } = await app.register();
  const subject = data.register.user.id;
  const almostOver = jwt.sign({ version: 0 }, JWT_SECRET, { subject, expiresIn: '1h' });
  const renewed = await app.send('mutation { renewLogin { token } }', {}, almostOver);
  const { token } = renewed.data.renewLogin;
  const daysLeft = ((jwt.decode(token) as jwt.JwtPayload).exp! - Date.now() / 1000) / 86_400;
  assert.ok(daysLeft > 29.9);
  assert.equal((await app.me(token)).data.me.id, subject);

  await User.updateOne({}, { $inc: { tokenVersion: 1 } });
  const refused = await app.send('mutation { renewLogin { token } }', {}, token);
  assert.equal(codeOf(refused), 'UNAUTHENTICATED');
});

test('a login lasts 30 days', async () => {
  const { data } = await app.register();
  const { iat, exp } = jwt.decode(data.register.token) as jwt.JwtPayload;
  assert.equal(exp! - iat!, 30 * 86_400);
});
