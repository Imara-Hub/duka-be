import assert from 'node:assert/strict';
import { after, before, beforeEach, test } from 'node:test';
import { codeOf, PASSWORD, startTestApp } from '../../../test/helpers.ts';
import { Shop } from '../shops/shop.model.ts';
import { User } from './user.model.ts';

const SAVE = `mutation ($input: SaveCashierInput!) {
  saveCashier(input: $input) { id name phone role active shop { id } }
}`;
const LIST = '{ cashiers { id name active } }';

let app: Awaited<ReturnType<typeof startTestApp>>;
let owner: { token: string; user: { id: string; shop: { id: string } } };
before(async () => {
  app = await startTestApp();
});
after(() => app.stop());
beforeEach(async () => {
  await Promise.all([User.deleteMany(), Shop.deleteMany()]);
  owner = (await app.register()).data.register;
});

const save = (input: object, token = owner.token) => app.send(SAVE, { input }, token);
const add = (phone: string, name = 'Jean') => save({ name, phone, password: PASSWORD });
const loginToken = async (phone: string, password = PASSWORD) =>
  (await app.login(phone, password)).data.login.token as string;

test('a new cashier belongs to the shop of the owner and can log in', async () => {
  const cashier = (await add('68000001')).data.saveCashier;
  assert.equal(cashier.role, 'CASHIER');
  assert.equal(cashier.phone, '+25768000001');
  assert.equal(cashier.shop.id, owner.user.shop.id);
  const { me } = (await app.me(await loginToken('68000001'))).data;
  assert.equal(me.id, cashier.id);
});

test('a cashier is refused owner actions', async () => {
  const { id } = (await add('68000001')).data.saveCashier;
  const token = await loginToken('68000001');
  assert.equal(codeOf(await app.send(LIST, {}, token)), 'FORBIDDEN');
  assert.equal(codeOf(await save({ id, name: 'Boss' }, token)), 'FORBIDDEN');
  assert.equal(
    codeOf(await save({ name: 'Friend', phone: '68000002', password: PASSWORD }, token)),
    'FORBIDDEN',
  );
  const update = 'mutation { updateShop(input: { name: "Mine" }) { id } }';
  assert.equal(codeOf(await app.send(update, {}, token)), 'FORBIDDEN');
});

test('a visitor cannot see or save cashiers', async () => {
  assert.equal(codeOf(await app.send(LIST)), 'UNAUTHENTICATED');
  assert.equal(codeOf(await app.send(SAVE, { input: { name: 'Jean' } })), 'UNAUTHENTICATED');
});

test('a shop has 2 active cashiers at most, and turning one off makes room', async () => {
  const first = (await add('68000001')).data.saveCashier;
  await add('68000002');
  assert.equal(codeOf(await add('68000003')), 'CASHIER_LIMIT');

  await save({ id: first.id, active: false });
  assert.ok((await add('68000003')).data.saveCashier);
  assert.equal(codeOf(await save({ id: first.id, active: true })), 'CASHIER_LIMIT');
  assert.equal((await app.send(LIST, {}, owner.token)).data.cashiers.length, 3);
});

test('5 cashiers added at once still gives only 2', async () => {
  const replies = await Promise.all([1, 2, 3, 4, 5].map((n) => add(`6800000${n}`)));
  assert.equal(replies.filter((reply) => reply.data?.saveCashier).length, 2);
  assert.equal(replies.filter((reply) => codeOf(reply) === 'CASHIER_LIMIT').length, 3);
  assert.equal(await User.countDocuments({ role: 'CASHIER' }), 2);
});

test('a turned-off cashier is stopped, and the old login stays dead when turned on again', async () => {
  const { id } = (await add('68000001')).data.saveCashier;
  const oldToken = await loginToken('68000001');
  await save({ id, active: false });
  assert.equal(codeOf(await app.me(oldToken)), 'UNAUTHENTICATED');
  assert.equal(codeOf(await app.login('68000001', PASSWORD)), 'ACCOUNT_DISABLED');

  await save({ id, active: true });
  assert.equal(codeOf(await app.me(oldToken)), 'UNAUTHENTICATED');
  assert.ok((await app.me(await loginToken('68000001'))).data.me);
});

test('a password reset signs out every phone and ends a login block', async () => {
  const { id } = (await add('68000001')).data.saveCashier;
  const oldToken = await loginToken('68000001');
  await User.updateOne({ _id: id }, { loginBlockedUntil: new Date(Date.now() + 60_000) });
  await save({ id, password: 'new-password' });
  assert.equal(codeOf(await app.me(oldToken)), 'UNAUTHENTICATED');
  assert.ok(await loginToken('68000001', 'new-password'));
  assert.equal(codeOf(await app.login('68000001', PASSWORD)), 'INVALID_LOGIN');
});

test('changing only the name keeps the cashier logged in', async () => {
  const { id } = (await add('68000001')).data.saveCashier;
  const token = await loginToken('68000001');
  const { data } = await save({ id, name: 'Jean Claude' });
  assert.equal(data.saveCashier.name, 'Jean Claude');
  assert.equal(data.saveCashier.phone, '+25768000001');
  assert.ok((await app.me(token)).data.me);
});

test('an owner cannot see or change the cashiers of another shop', async () => {
  const { id } = (await add('68000001')).data.saveCashier;
  const other = (await app.register({ phone: '71000001' })).data.register;
  assert.deepEqual((await app.send(LIST, {}, other.token)).data.cashiers, []);
  assert.equal(codeOf(await save({ id, password: 'stolen-123' }, other.token)), 'CASHIER_NOT_FOUND');
  assert.ok(await loginToken('68000001'));
});

test('the owner account cannot be changed as if it were a cashier', async () => {
  const reply = await save({ id: owner.user.id, active: false });
  assert.equal(codeOf(reply), 'CASHIER_NOT_FOUND');
  assert.ok((await app.me(owner.token)).data.me);
});

test('a phone that is already used is refused, for a new or a changed cashier', async () => {
  const { id } = (await add('68000001')).data.saveCashier;
  assert.equal(codeOf(await add('79123456')), 'PHONE_TAKEN');
  assert.equal(codeOf(await save({ id, phone: '79123456' })), 'PHONE_TAKEN');
});

test('a new cashier needs a name, a phone and a password', async () => {
  const reply = await save({});
  assert.equal(codeOf(reply), 'INVALID_INPUT');
  assert.deepEqual(reply.errors![0]!.extensions.fields!.sort(), ['name', 'password', 'phone']);
});
