import { createRoot } from 'react-dom/client';
import { BrowserRouter } from 'react-router-dom';
import { App } from './App.tsx';
import '@fontsource-variable/plus-jakarta-sans';
import './styles.css';
import { applyTheme, readTheme } from './theme.tsx';

applyTheme(readTheme());
createRoot(document.getElementById('root')!).render(<BrowserRouter><App /></BrowserRouter>);
