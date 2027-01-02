import { mkdirSync, readFileSync, writeFileSync } from 'node:fs'
import { join } from 'node:path'
import { defineConfig, type Plugin } from 'vite'
import react from '@vitejs/plugin-react'

// WhatsApp and search engines read the HTML without running the app, so a page meant for
// sharing gets its own copy of index.html with its own title and description.
const SHARED_PAGES = [
  {
    path: 'cheque-bounce',
    title: 'Cheque bounced? Know your deadlines | Lawgic',
    description: 'Free calculator for Section 138 deadlines: when to send the notice, when to file, and drafts of both.',
  },
  {
    path: 'law-students',
    title: 'Free notes for 3-year LL.B. students | Lawgic',
    description: 'Notes, leading cases and practice questions for every General and Honours paper, updated for the new criminal laws.',
  },
]

function sharedPages(): Plugin {
  return {
    name: 'shared-pages',
    apply: 'build',
    writeBundle({ dir }) {
      const index = readFileSync(join(dir!, 'index.html'), 'utf-8')
      for (const { path, title, description } of SHARED_PAGES) {
        const html = index
          .replace(/<title>.*?<\/title>/, `<title>${title}</title>
    <meta property="og:title" content="${title}" />
    <meta property="og:description" content="${description}" />
    <meta property="og:type" content="website" />`)
          .replace(/(<meta name="description" content=")[^"]*/, `$1${description}`)
        mkdirSync(join(dir!, path), { recursive: true })
        writeFileSync(join(dir!, path, 'index.html'), html)
      }
    },
  }
}

export default defineConfig({
  plugins: [react(), sharedPages()],
  server: {
    port: 3001,
    proxy: {
      '/api': {
        target: 'http://localhost:8101',
        changeOrigin: true,
      },
      '/ws': {
        target: 'ws://localhost:8101',
        ws: true,
        changeOrigin: true,
      },
    },
  },
})
