import { GraphQLScalarType } from 'graphql';
import { createSchema } from 'graphql-yoga';
import type { Context } from './context.ts';
import { authResolvers, authTypeDefs } from './modules/auth/auth.graphql.ts';
import { shopsResolvers, shopsTypeDefs } from './modules/shops/shops.graphql.ts';

// Sent as UTC text. No action takes a date yet, so it is only ever an output.
const DateTime = new GraphQLScalarType({
  name: 'DateTime',
  serialize: (value) => (value as Date).toISOString(),
});

export const schema = createSchema<Context>({
  typeDefs: ['scalar DateTime', authTypeDefs, shopsTypeDefs],
  resolvers: [{ DateTime }, authResolvers, shopsResolvers],
});
