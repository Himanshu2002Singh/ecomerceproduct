import { StrictMode } from 'react';
import { createRoot } from 'react-dom/client';
import App from './App.tsx';
import './index.css';
import './process-layout.css';
import './readability.css';
import './contact.css';
import './readability-layout.css';
import './hero-reference.css';
import './header-premium.css';
import './site-layout.css';
import './shop-toolbar.css';
import './brand-lockup.css';
import { BrowserRouter } from 'react-router-dom';
import { AuthProvider } from '@/context/AuthContext';
import { CommerceProvider } from '@/context/CommerceContext';

createRoot(document.getElementById('root')!).render(
  <StrictMode>
    <BrowserRouter>
      <AuthProvider>
        <CommerceProvider>
          <App />
        </CommerceProvider>
      </AuthProvider>
    </BrowserRouter>
  </StrictMode>
);
