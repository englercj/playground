import { defineConfig } from 'vitest/config'

export default defineConfig({
    test: {
        include: ['test/specs/**/*.ts'],
        fileParallelism: false,
        silent: false,
    },
});
