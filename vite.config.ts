import { defineConfig } from 'vite'
import react from '@vitejs/plugin-react'
import { VitePWA } from 'vite-plugin-pwa'
import crypto from 'node:crypto';

// Node.js v18 이하에서 PWA 빌드(serialize-javascript) 시 발생하는 crypto is not defined 에러 해결
if (!('crypto' in globalThis)) {
  Object.defineProperty(globalThis, 'crypto', { value: crypto.webcrypto, configurable: true });
}

export default defineConfig({
  plugins: [
    react(),
    VitePWA({
      registerType: 'autoUpdate',
      devOptions: {
        enabled: false
      },
      manifest: {
        name: '도밤하우스 가계부',
        short_name: '도밤가계부',
        description: '우리 부부를 위한 프라이빗 스마트 가계부',
        theme_color: '#ffffff',
        icons: [
          {
            src: 'icon-192.png',
            sizes: '192x192',
            type: 'image/png'
          },
          {
            src: 'icon-512.png',
            sizes: '512x512',
            type: 'image/png'
          }
        ]
      }
    })
  ],
})
