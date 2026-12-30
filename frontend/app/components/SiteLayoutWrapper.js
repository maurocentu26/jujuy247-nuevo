'use client';

import { usePathname } from 'next/navigation';
import RadioBar from './radio/RadioBar';
import RadioProvider from './radio/RadioProvider';

export default function SiteLayoutWrapper({ header, footer, children }) {
  const pathname = usePathname();
  const isPanel = pathname?.startsWith('/panel');

  if (isPanel) {
    return <>{children}</>;
  }

  return (
    <RadioProvider>
      <div style={{ minHeight: '100vh', display: 'flex', flexDirection: 'column' }}>
        {header}
        <div style={{ flex: '1 0 auto' }}>{children}</div>
        {footer}
        <RadioBar />
      </div>
    </RadioProvider>
  );
}
