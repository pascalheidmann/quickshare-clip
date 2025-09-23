import {defineConfig} from '@rsbuild/core';

export default defineConfig({
    source: {
        entry: {
            index: './src/index.ts',
        },
    },
    html: {
        template: './index.html',
        title: 'QuickShare Clip',
    },
    server: {
        port: 5173,
        open: true,
    },
    output: {
        distPath: {
            root: 'dist',
        },
        cleanDistPath: true,
    },
});
