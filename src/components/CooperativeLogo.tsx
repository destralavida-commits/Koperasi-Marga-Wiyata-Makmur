import React, { useEffect, useState } from 'react';
import { DEFAULT_COOP_LOGO_URL, OFFICIAL_COOP_NAME } from '../lib/formatters';

interface CooperativeLogoProps {
  logoUrl?: string;
  logoDataUrl?: string;
  size?: 'sm' | 'md' | 'lg' | 'xl';
  variant?: 'light' | 'dark';
  className?: string;
}

const SIZE_MAP = {
  sm: 'w-8 h-8',
  md: 'w-10 h-10',
  lg: 'w-14 h-14',
  xl: 'w-20 h-20',
};

export const CooperativeLogo: React.FC<CooperativeLogoProps> = ({
  logoUrl,
  logoDataUrl,
  size = 'md',
  variant = 'light',
  className = '',
}) => {
  const primarySrc = logoDataUrl || logoUrl || DEFAULT_COOP_LOGO_URL;
  const [activeSrc, setActiveSrc] = useState(primarySrc);

  useEffect(() => {
    setActiveSrc(primarySrc);
  }, [primarySrc]);

  if (activeSrc) {
    return (
      <div
        className={`${SIZE_MAP[size]} rounded-lg overflow-hidden bg-white border border-slate-200 flex items-center justify-center shrink-0 p-1 ${className}`}
      >
        <img
          src={activeSrc}
          alt={`Logo ${OFFICIAL_COOP_NAME}`}
          referrerPolicy="no-referrer"
          onError={() => {
            if (activeSrc !== DEFAULT_COOP_LOGO_URL) {
              setActiveSrc(DEFAULT_COOP_LOGO_URL);
            } else {
              setActiveSrc('');
            }
          }}
          className="w-full h-full object-contain"
        />
      </div>
    );
  }

  return (
    <div
      className={`${SIZE_MAP[size]} rounded-lg flex items-center justify-center shrink-0 ${
        variant === 'dark'
          ? 'bg-white/10 border border-white/20 text-white'
          : 'bg-[#142D50] text-white'
      } ${className}`}
      aria-label={`Logo Placeholder ${OFFICIAL_COOP_NAME}`}
    >
      <svg
        viewBox="0 0 48 48"
        className="w-3/4 h-3/4"
        fill="none"
        xmlns="http://www.w3.org/2000/svg"
      >
        <path
          d="M24 4L41 13V31C41 37.5 33.8 42.4 24 44C14.2 42.4 7 37.5 7 31V13L24 4Z"
          stroke="currentColor"
          strokeWidth="2.4"
          fill="#2878C8"
          fillOpacity="0.35"
        />
        <path
          d="M15 21L24 15.5L33 21V31.5H15V21Z"
          stroke="#FFFFFF"
          strokeWidth="2.2"
          strokeLinejoin="round"
        />
        <path
          d="M20 31.5V24.5H28V31.5"
          stroke="#18A6A0"
          strokeWidth="2.4"
          strokeLinecap="round"
          strokeLinejoin="round"
        />
        <circle cx="24" cy="12" r="2" fill="#18A6A0" />
      </svg>
    </div>
  );
};
