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
    tools: {
        rspack: {
            plugins: [
                {
                    name: 'copy-public-folder',
                    apply(compiler: { hooks: { afterEmit: { tap: (arg0: string, arg1: () => void) => void; }; }; }) {
                        compiler.hooks.afterEmit.tap('copy-public-folder', () => {
                            const fs = require('fs-extra');
                            fs.copySync('public', 'dist', {overwrite: true});
                        });
                    }
                }
            ]
        }
    }
});
