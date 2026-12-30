'use client';

import { ThemeProvider, useTheme } from 'next-themes';
import { Toaster } from 'sonner';
import { WorkflowNotifications } from '@/shared/notifications/WorkflowNotifications';

function GlobalToaster() {
  const { resolvedTheme } = useTheme();

  return (
    <Toaster
      position="top-right"
      theme={resolvedTheme === 'dark' ? 'dark' : 'light'}
      closeButton
      containerAriaLabel="Notificaciones"
      toastOptions={{ closeButtonAriaLabel: 'Cerrar notificación' }}
    />
  );
}

export function Providers({ children }: { children: React.ReactNode }) {
  return (
    <ThemeProvider
      attribute="class"
      defaultTheme="system"
      enableSystem={true}
      // RootLayout initializes the theme through next/script. Keep the library's
      // inline bootstrap inert when React mounts the provider on the client.
      scriptProps={{ type: 'application/x-theme-bootstrap' }}
    >
      {children}
      <GlobalToaster />
      <WorkflowNotifications />
    </ThemeProvider>
  );
}
