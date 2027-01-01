'use client';
import { useEffect, useRef } from 'react';
import { mountApp } from '../../lib/ui/app.js';

export default function App({ html, info }) {
  const done = useRef(false);
  useEffect(() => {
    if (done.current) return;
    done.current = true;
    mountApp(info);
  }, [info]);
  return <div style={{ display: 'contents' }} suppressHydrationWarning dangerouslySetInnerHTML={{ __html: html }} />;
}
