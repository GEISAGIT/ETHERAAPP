'use client';

import { AppLayout } from '@/components/layout/app-layout';
import { SeedDemoClient } from '@/components/settings/seed-demo-client';

export default function SeedDemoPage() {
  return (
    <AppLayout>
      <SeedDemoClient />
    </AppLayout>
  );
}
