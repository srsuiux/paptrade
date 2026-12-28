'use client';
// A visitor who has not signed in can use the dashboard. This says what that means, and where to fix it.
import { useEffect, useRef, useState } from 'react';
import Link from 'next/link';
import { Database } from 'lucide-react';

const SEEN = 'paptrade.guest.seen';   // for this tab only: the window opens once a visit

/** `popup` is off on the chart, which opens with its own tour: two windows would sit on each other. */
export default function GuestNotice({ popup }: { popup: boolean }) {
  const [open, setOpen] = useState(false);
  const go = useRef<HTMLAnchorElement>(null);
  useEffect(() => { try { setOpen(!sessionStorage.getItem(SEEN)); } catch { setOpen(true); } }, []);
  const close = () => { try { sessionStorage.setItem(SEEN, '1'); } catch { /* ignore */ } setOpen(false); };
  useEffect(() => {
    if (!open || !popup) return;
    go.current?.focus();
    const esc = (e: KeyboardEvent) => { if (e.key === 'Escape') close(); };
    window.addEventListener('keydown', esc); return () => window.removeEventListener('keydown', esc);
  }, [open, popup]);

  return (
    <>
      <div className="guestbar" role="status">
        <span>You are practising as a guest. Your history is kept only in this browser until you set up a database.</span>
        <Link href="/account">Set up account</Link>
      </div>
      {open && popup && (
        <div className="guestbg" onClick={e => { if (e.target === e.currentTarget) close(); }}>
          <div className="guestcard" role="dialog" aria-modal="true" aria-labelledby="guestT">
            <i aria-hidden="true"><Database /></i>
            <h2 id="guestT">Keep your trading history</h2>
            <p>You can look around and practise straight away. Set up an account so your trades and log have a database of their own.</p>
            <ol>
              <li><b>Name yourself</b><span>Add a password if you like.</span></li>
              <li><b>Create your database</b><span>What you have done as a guest comes with you.</span></li>
              <li><b>Back it up</b><span>Download a copy from Account now and then.</span></li>
            </ol>
            <Link ref={go} href="/account" className="acgo" onClick={close}>Set up account</Link>
            <button type="button" className="acquiet" onClick={close}>Continue as guest</button>
          </div>
        </div>
      )}
    </>
  );
}
