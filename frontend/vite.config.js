import { defineConfig } from 'vite'
import react from '@vitejs/plugin-react'

// https://vite.dev/config/
export default defineConfig({
  plugins: [react()],
  server: {
    // Two surfaces share this dev server and are told apart by hostname:
    //   localhost:5173        customers — learners and employer admins
    //   admin.localhost:5173  Verge staff — the operator console
    //
    // Vite refuses hosts it was not told about, so the staff hostname has to
    // be named here or the dev server answers it with a blocked-request page.
    // Browsers resolve *.localhost to loopback on their own; no hosts entry.
    allowedHosts: ['localhost', 'admin.localhost'],
  },
})
