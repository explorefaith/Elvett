import { useEffect, useRef, useState, type CSSProperties, type ReactNode } from 'react';

type RevealTag = 'div' | 'section' | 'ol' | 'ul' | 'li' | 'article' | 'figure' | 'p';

type RevealProps = {
  children: ReactNode;
  className?: string;
  delay?: number;
  as?: RevealTag;
};

/**
 * Fades and lifts an element into view once it enters the viewport.
 * Content becomes visible immediately when IntersectionObserver is missing or
 * the visitor prefers reduced motion.
 */
export function Reveal({ children, className = '', delay = 0, as = 'div' }: RevealProps) {
  const ref = useRef<HTMLElement | null>(null);
  const [visible, setVisible] = useState(false);

  useEffect(() => {
    const node = ref.current;
    if (!node) return;
    const reduceMotion = window.matchMedia('(prefers-reduced-motion: reduce)').matches;
    if (reduceMotion || typeof IntersectionObserver === 'undefined') {
      setVisible(true);
      return;
    }
    const observer = new IntersectionObserver(
      (entries) => {
        if (entries.some((entry) => entry.isIntersecting)) {
          setVisible(true);
          observer.disconnect();
        }
      },
      { threshold: 0.12, rootMargin: '0px 0px -36px 0px' },
    );
    observer.observe(node);
    return () => observer.disconnect();
  }, []);

  const classNames = ['reveal', visible ? 'is-visible' : '', className].filter(Boolean).join(' ');
  const style = { '--reveal-delay': `${delay}ms` } as CSSProperties;
  const Tag = as as 'div';
  return (
    <Tag ref={ref as React.RefObject<HTMLDivElement>} className={classNames} style={style}>
      {children}
    </Tag>
  );
}
