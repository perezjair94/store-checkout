// Bundles the compiled API (dist/, with decorator metadata already emitted by tsc)
// into a single file for AWS Lambda. Optional Nest packages are left out.
import { build } from 'esbuild';
import { cpSync, rmSync } from 'node:fs';
import { createRequire } from 'node:module';
import { dirname } from 'node:path';

rmSync('.lambda', { recursive: true, force: true });

await build({
  entryPoints: ['dist/lambda.js'],
  outfile: '.lambda/index.js',
  bundle: true,
  platform: 'node',
  target: 'node22',
  minify: true,
  keepNames: true, // Nest and Swagger rely on class names
  sourcemap: false,
  legalComments: 'none',
  external: [
    '@nestjs/microservices',
    '@nestjs/websockets',
    '@nestjs/websockets/socket-module',
    '@nestjs/microservices/microservices-module',
    'class-transformer/storage',
    '@fastify/static',
    // Serves static files from its own folder: shipped next to the bundle instead.
    'swagger-ui-dist',
  ],
});

// Swagger UI assets, resolved from @nestjs/swagger as Nest does at runtime.
const require = createRequire(createRequire(import.meta.url).resolve('@nestjs/swagger'));
const swaggerUi = dirname(require.resolve('swagger-ui-dist/package.json'));
cpSync(swaggerUi, '.lambda/node_modules/swagger-ui-dist', {
  recursive: true,
  filter: (path) => !/\.map$/.test(path) && !/-es-bundle/.test(path),
});
console.log('lambda bundle written to backend/.lambda/index.js');
