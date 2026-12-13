import React, { useState } from 'react';

interface ResilientImageProps {
  src: string;
  alt: string;
  className?: string;
  fallbackIcon: string;
  fallbackTitle: string;
}

export const ResilientImage: React.FC<ResilientImageProps> = ({
  src,
  alt,
  className = 'w-full h-32 object-cover',
  fallbackIcon,
  fallbackTitle,
}) => {
  const [failed, setFailed] = useState(false);

  if (failed || !src) {
    return (
      <div
        className={`${className} bg-light-surface-container dark:bg-dark-surface-container flex flex-col items-center justify-center gap-1 border-b border-light-outline-variant dark:border-dark-outline-variant`}
        role="img"
        aria-label={alt}
      >
        <span
          className="material-symbols-outlined text-2xl text-light-primary dark:text-dark-primary"
          aria-hidden="true"
        >
          {fallbackIcon}
        </span>
        <span className="font-mono text-mono-sm text-light-on-surface-variant dark:text-dark-on-surface-variant px-2 truncate max-w-full">
          {fallbackTitle}
        </span>
      </div>
    );
  }

  return (
    <img
      src={src}
      alt={alt}
      referrerPolicy="no-referrer"
      onError={() => setFailed(true)}
      className={className}
    />
  );
};
