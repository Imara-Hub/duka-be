import { once } from 'node:events';
import type { AddressInfo } from 'node:net';
import { MongoMemoryReplSet } from 'mongodb-memory-server';
import mongoose from 'mongoose';
import { createApp } from '../src/app.ts';
import { connectDatabase } from '../src/database.ts';

export const JWT_SECRET = 'only-for-tests-only-for-tests-only-for-tests';
export const PASSWORD = 'ibanga-2027';

export interface Reply {
  data?: any;
  errors?: { extensions: { code: string; fields?: string[] } }[];
}

export async function startTestApp() {
  const mongo = await MongoMemoryReplSet.create({ replSet: { count: 1 } });
  await connectDatabase(mongo.getUri('duka-test'));
  const server = createApp({ jwtSecret: JWT_SECRET }).listen(0);
  await once(server, 'listening');
  const url = `http://localhost:${(server.address() as AddressInfo).port}`;

  async function send(query: string, variables: object = {}, token?: string): Promise<Reply> {
    const res = await fetch(`${url}/graphql`, {
      method: 'POST',
      headers: {
        'content-type': 'application/json',
        ...(token ? { authorization: `Bearer ${token}` } : {}),
      },
      body: JSON.stringify({ query, variables }),
    });
    return (await res.json()) as Reply;
  }

  return {
    url,
    send,
    register: (input: object = {}) =>
      send(
        `mutation ($input: RegisterInput!) {
          register(input: $input) {
            token
            user { id name phone role shop { id name linkName trialEndsAt paidUntil } }
          }
        }`,
        { input: { shopName: 'Chez Aimée', name: 'Aimée', phone: '79 123 456', password: PASSWORD, ...input } },
      ),
    login: (phone: string, password: string) =>
      send('mutation ($input: LoginInput!) { login(input: $input) { token user { id } } }', {
        input: { phone, password },
      }),
    me: (token?: string) => send('{ me { id role shop { id name } } }', {}, token),
    stop: async () => {
      server.close();
      server.closeAllConnections();
      await mongoose.disconnect();
      await mongo.stop();
    },
  };
}

export const codeOf = (reply: Reply) => reply.errors?.[0]?.extensions.code;
