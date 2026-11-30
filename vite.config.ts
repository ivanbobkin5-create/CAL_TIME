import tailwindcss from '@tailwindcss/vite';
import react from '@vitejs/plugin-react';
import path from 'path';
import { fileURLToPath } from 'url';
import {defineConfig, loadEnv} from 'vite';

export default defineConfig(({mode}) => {
  const env = loadEnv(mode, '.', '');
  return {
    plugins: [
      react(), 
      tailwindcss(),
      {
        name: 'strip-heavy-dev-sourcemaps',
        apply: 'serve',
        enforce: 'post',
        transform(code) {
          return { code, map: { mappings: '' } as any };
        },
      },
    ],
    esbuild: {
      sourcemap: false,
      jsxDev: false,
    },
    define: {
      'process.env.GEMINI_API_KEY': JSON.stringify(env.GEMINI_API_KEY),
    },
    resolve: {
      alias: {
        '@': path.resolve(path.dirname(fileURLToPath(import.meta.url)), '.'),
      },
    },
    build: {
      outDir: 'dist',
      emptyOutDir: true,
      sourcemap: false,
      target: 'esnext',
      minify: 'esbuild',
    },
    optimizeDeps: {
      entries: ['index.html', 'src/**/*.{ts,tsx}'],
      include: [
        'react',
        'react-dom',
        'react-dom/client',
        'react/jsx-runtime',
        'react/jsx-dev-runtime',
        '@dnd-kit/core',
        '@dnd-kit/sortable',
        '@dnd-kit/utilities',
        'clsx',
        'html2pdf.js',
        'html5-qrcode',
        'jszip',
        'lucide-react',
        'motion/react',
        'pako',
        'papaparse',
        'qrcode',
        'react-konva',
        'recharts',
        'tailwind-merge',
        'three',
        'three/examples/jsm/controls/OrbitControls.js',
        'three/examples/jsm/environments/RoomEnvironment.js',
        'use-image',
        'xlsx',
      ],
    },
    server: {
      hmr: false,
      allowedHosts: true,
      warmup: {
        clientFiles: ['./src/main.tsx', './src/RootApp.tsx', './src/App.tsx'],
      },
    },
  };
});
