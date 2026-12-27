import { getRequestListener } from '@hono/node-server';
import { createApi } from './index';

/** Entry of the Vercel function (see scripts/build-vercel.mjs). */
export default getRequestListener(createApi().fetch);
