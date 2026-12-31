import assert from 'node:assert/strict';
import { after, before, beforeEach, test } from 'node:test';
import { codeOf, startTestApp } from '../../../test/helpers.ts';
import { User } from '../auth/user.model.ts';
import { Shop } from './shop.model.ts';
import { makeLinkName } from './shops.service.ts';

const UPDATE = `mutation ($input: UpdateShopInput!) {
  updateShop(input: $input) { name linkName lumicashNumber ecocashNumber }
}`;

let app: Awaited<ReturnType<typeof startTestApp>>;
let token: string;
before(async () => {
  app = await startTestApp();
});
after(() => app.stop());
beforeEach(async () => {
  await Promise.all([User.deleteMany(), Shop.deleteMany()]);
  token = (await app.register()).data.register.token;
});

test('the owner changes the shop, and missing fields stay as they are', async () => {
  await app.send(UPDATE, { input: { lumicashNumber: '79 123 456', ecocashNumber: '71123456' } }, token);
  const { data } = await app.send(UPDATE, { input: { name: 'Aimée Mode', ecocashNumber: null } }, token);
  assert.deepEqual(data.updateShop, {
    name: 'Aimée Mode',
    linkName: 'chez-aimee',
    lumicashNumber: '+25779123456',
    ecocashNumber: null,
  });
});

test('a cashier and a visitor cannot change the shop', async () => {
  await User.updateOne({}, { role: 'CASHIER' });
  assert.equal(codeOf(await app.send(UPDATE, { input: { name: 'Mine' } }, token)), 'FORBIDDEN');
  assert.equal(codeOf(await app.send(UPDATE, { input: { name: 'Mine' } })), 'UNAUTHENTICATED');
  assert.equal((await Shop.findOne())!.name, 'Chez Aimée');
});

test('one owner only sees and changes their own shop', async () => {
  const other = (await app.register({ phone: '68123456', shopName: 'Kwa Jean' })).data.register;
  await app.send(UPDATE, { input: { name: 'Changed' } }, token);
  assert.equal((await app.me(other.token)).data.me.shop.name, 'Kwa Jean');
  assert.equal((await app.me(token)).data.me.shop.name, 'Changed');
});

test('a bad payment number is refused', async () => {
  const reply = await app.send(UPDATE, { input: { lumicashNumber: '12' } }, token);
  assert.equal(codeOf(reply), 'INVALID_INPUT');
  assert.deepEqual(reply.errors![0]!.extensions.fields, ['lumicashNumber']);
});

test('link names are plain letters, digits and dashes', () => {
  assert.equal(makeLinkName('  Été & Fils!  ', false), 'ete-fils');
  assert.equal(makeLinkName('!!!', false), 'shop');
});
