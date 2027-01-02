'use client';
import { useEffect, useRef } from 'react';
import { mountLanding } from '../lib/ui/landing.js';

export default function Landing({ html, cup }) {
  const done = useRef(false);
  useEffect(() => {
    if (done.current) return;
    done.current = true;
    mountLanding({ cup });
  }, [cup]);
  return <div className="home" style={{ display: 'contents' }} suppressHydrationWarning dangerouslySetInnerHTML={{ __html: html }} />;
}
