import { useEffect, useRef, useState, type CSSProperties, type ReactNode } from 'react';

export function SiteReveal({
  children,
  className = '',
  delay = 0,
  as: Tag = 'div',
}: {
  children: ReactNode;
  className?: string;
  delay?: number;
  as?: 'div' | 'section' | 'article' | 'li' | 'header';
}) {
  const ref = useRef<HTMLElement | null>(null);
  const [visible, setVisible] = useState(false);

  useEffect(() => {
    const node = ref.current;
    if (!node) return;
    const reduce = window.matchMedia('(prefers-reduced-motion: reduce)').matches;
    if (reduce || typeof IntersectionObserver === 'undefined') {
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
      { threshold: 0.08, rootMargin: '0px 0px -40px 0px' },
    );
    observer.observe(node);
    return () => observer.disconnect();
  }, []);

  const style = { '--as-reveal-delay': `${delay}ms` } as CSSProperties;
  const Component = Tag as 'div';
  return (
    <Component ref={ref as React.RefObject<HTMLDivElement>} className={`as-reveal ${visible ? 'is-visible' : ''} ${className}`.trim()} style={style}>
      {children}
    </Component>
  );
}
