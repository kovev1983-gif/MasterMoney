import { StrictMode } from 'react';
import { createRoot } from 'react-dom/client';
import { App } from './App.tsx';
import './shared/styles/global.css';
import './shared/styles/screens.css';
import './shared/styles/master-money.css';

const root = document.getElementById('root');
if (!root) throw new Error('Не найден узел #root');

createRoot(root).render(
  <StrictMode>
    <App />
  </StrictMode>,
);
