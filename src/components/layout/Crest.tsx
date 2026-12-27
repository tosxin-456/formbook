"use client";

import { useState } from "react";

const TONES = ["#1f6fc4", "#3f4fd0", "#b3392e", "#7b3fa0", "#0d6c8a", "#8a5a00", "#4a4f8f", "#a83270"];

/** The club's crest where a source provides one, otherwise a plain shield with its initials. */
export function Crest({ name, src, size = 28 }: { name: string; src: string | null; size?: number }) {
  const [broken, setBroken] = useState(false);
  if (src && !broken) {
    // eslint-disable-next-line @next/next/no-img-element -- crests come from several hosts and are already tiny
    return <img src={src} alt="" width={size} height={size} loading="lazy" referrerPolicy="no-referrer" onError={() => setBroken(true)} className="shrink-0 rounded-full bg-white object-contain" style={{ width: size, height: size, padding: Math.max(2, size * 0.12) }} />;
  }
  const words = name.replace(/[^\p{L}\p{N} ]/gu, "").split(" ").filter(Boolean);
  const letters = (words.length > 1 ? words[0][0] + words[1][0] : name.slice(0, 2)).toUpperCase();
  let h = 0;
  for (const c of name) h = (h * 31 + c.charCodeAt(0)) >>> 0;
  return (
    <svg width={size} height={size} viewBox="0 0 32 32" aria-hidden="true" className="shrink-0">
      <path stroke="rgba(255,255,255,.35)" d="M4 4h24v13c0 6-5 10-12 13C9 27 4 23 4 17Z" fill={TONES[h % TONES.length]} />
      <text x="16" y="19.5" textAnchor="middle" fontSize="11" fontWeight="700" fill="#fff">{letters}</text>
    </svg>
  );
}

export function PlayerPhoto({ code, src, name, size = 56 }: { code?: number; src?: string | null; name: string; size?: number }) {
  const [broken, setBroken] = useState(false);
  const url = src ?? (code ? `https://resources.premierleague.com/premierleague25/photos/players/110x140/${code}.png` : null);
  return (
    <span className="flex shrink-0 items-end justify-center overflow-hidden rounded-full bg-gradient-to-b from-[#4a50b5] to-[#23265f]" style={{ width: size, height: size }}>
      {url && !broken ? (
        // eslint-disable-next-line @next/next/no-img-element -- fixed-size remote headshot with a drawn fallback
        <img src={url} alt="" loading="lazy" onError={() => setBroken(true)} className="h-full w-full object-cover object-top" />
      ) : (
        <span className="m-auto font-display font-bold text-foreground" style={{ fontSize: size * 0.36 }} aria-hidden="true">{name.slice(0, 1)}</span>
      )}
    </span>
  );
}

/** The flags kept in public/flags. Anywhere else goes without one instead of asking for a file that isn't there. */
const FLAGS = new Set(["argentina","austria","belgium","brazil","china","denmark","england","finland","france","germany","greece","ireland","italy","japan","mexico","netherlands","norway","poland","portugal","romania","russia","scotland","spain","sweden","switzerland","turkey","usa"]);
export function Flag({ country, size = 18 }: { country: string; size?: number }) {
  const [broken, setBroken] = useState(false);
  if (!FLAGS.has(country.toLowerCase()) || broken) return null;
  // eslint-disable-next-line @next/next/no-img-element -- 1 KB local file
  return <img src={`/flags/${country.toLowerCase()}.png`} alt="" onError={() => setBroken(true)} width={size} height={Math.round(size * 0.7)} className="shrink-0 rounded-[2px] object-cover ring-1 ring-black/10" style={{ width: size, height: Math.round(size * 0.7) }} />;
}
