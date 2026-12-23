import { useState } from 'react';
import { Icon } from './icons.tsx';

export const readTheme = () => { try { return localStorage.getItem('erms-theme') === 'dark' ? 'dark' : 'light'; } catch { return 'light'; } };
export const applyTheme = (theme: string) => { document.documentElement.dataset.theme = theme; };

export function ThemeToggle() {
  const [theme, setTheme] = useState(readTheme);
  function flip() {
    const next = theme === 'dark' ? 'light' : 'dark';
    setTheme(next);
    applyTheme(next);
    try { localStorage.setItem('erms-theme', next); } catch { /* private mode */ }
  }
  return (
    <button type="button" className="icon-button" onClick={flip} aria-label={theme === 'dark' ? 'Use light colours' : 'Use dark colours'}>
      <Icon name={theme === 'dark' ? 'sun' : 'moon'} />
    </button>
  );
}
