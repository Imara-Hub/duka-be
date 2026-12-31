import express from 'express';
import { createYoga } from 'graphql-yoga';
import type { Context } from './context.ts';
import { authenticate } from './modules/auth/auth.service.ts';
import { schema } from './schema.ts';

export function createApp({ jwtSecret }: { jwtSecret: string }) {
  const app = express();
  app.disable('x-powered-by');

  app.get('/health', (_req, res) => {
    res.json({ status: 'ok' });
  });

  const yoga = createYoga<object, Context>({
    schema,
    graphqlEndpoint: '/graphql',
    context: async ({ request }) => ({
      user: await authenticate(request.headers.get('authorization'), jwtSecret),
      jwtSecret,
    }),
  });
  app.use(yoga.graphqlEndpoint, yoga);

  return app;
}
