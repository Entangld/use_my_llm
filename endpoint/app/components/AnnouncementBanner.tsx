'use client';

import { useEffect, useState } from 'react';
import { FiInfo } from 'react-icons/fi';

export default function AnnouncementBanner() {
  const [message, setMessage] = useState<string | null>(null);
  useEffect(() => {
    const controller = new AbortController();
    fetch('/api/announcement', { cache: 'no-store', signal: controller.signal })
      .then(response => response.ok ? response.json() : null)
      .then(data => { if (typeof data?.message === 'string') setMessage(data.message); })
      .catch(() => {});
    return () => controller.abort();
  }, []);
  if (!message) return null;
  return <aside className="console-announcement" role="status" aria-label="Announcement">
    <FiInfo aria-hidden="true"/><p>{message}</p>
  </aside>;
}
