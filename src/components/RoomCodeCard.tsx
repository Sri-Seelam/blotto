import { QRCodeSVG } from 'qrcode.react';
import { useState } from 'react';

export function joinUrl(code: string) {
  const base = import.meta.env.VITE_PUBLIC_APP_URL?.replace(/\/$/, '') || `${window.location.origin}${window.location.pathname.replace(/\/$/, '')}`;
  return `${base}/#/play/${code}`;
}

export function RoomCodeCard({ code, large = true, demo = false }: { code: string; large?: boolean; demo?: boolean }) {
  const url = joinUrl(code);
  const [copied, setCopied] = useState(false);
  const host = url.replace(/^https?:\/\//, '').replace(/\/#\/play\/.*/, '');
  return (
    <div className={`panel flex ${large ? 'flex-col items-center gap-5 p-6 lg:flex-row lg:items-center' : 'items-center gap-4 p-4'}`}>
      <div className="rounded-xl bg-[#F6F1E4] p-3 shadow-[0_0_40px_rgba(233,191,85,0.25)]">
        <QRCodeSVG value={url} size={large ? 200 : 96} bgColor="#F6F1E4" fgColor="#0B1120" level="M" />
      </div>
      <div className="flex flex-col items-center gap-2 lg:items-start">
        <div className="text-xs font-semibold tracking-[0.3em] text-stone-400 uppercase">Join at</div>
        <div className={`font-semibold text-stone-100 ${large ? 'text-xl' : 'text-sm'}`}>{host}</div>
        <div className="text-xs font-semibold tracking-[0.3em] text-stone-400 uppercase">Room code</div>
        <button
          className={`gold-text font-display font-black tracking-[0.18em] ${large ? 'text-6xl xl:text-7xl' : 'text-3xl'}`}
          title="Copy join link"
          onClick={() => {
            void navigator.clipboard?.writeText(url).then(() => {
              setCopied(true);
              setTimeout(() => setCopied(false), 1500);
            });
          }}
        >
          {code}
        </button>
        <div className="h-4 text-xs text-stone-400">{copied ? 'Join link copied' : demo ? 'Demo room: simulated players only' : 'Scan the code or type it in'}</div>
      </div>
    </div>
  );
}
