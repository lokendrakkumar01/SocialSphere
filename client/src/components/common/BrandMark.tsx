import React from 'react';

interface BrandMarkProps {
  className?: string;
}

export const BrandMark: React.FC<BrandMarkProps> = ({ className = 'h-10 w-10' }) => (
  <img
    src="/socialsphere-mark.svg"
    alt=""
    aria-hidden="true"
    draggable={false}
    className={`shrink-0 select-none ${className}`}
  />
);
