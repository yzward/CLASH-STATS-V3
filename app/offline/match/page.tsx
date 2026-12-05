import { Suspense } from 'react';
import OfflineMatch from './OfflineMatch';

// Static page (id in the query string) so the service worker can cache it for use with no wifi.
export default function Page() {
  return (
    <Suspense>
      <OfflineMatch />
    </Suspense>
  );
}
