import React from 'react';
import ReactDOM from 'react-dom/client';
import { BrowserRouter } from 'react-router-dom';
import Root from './Root.jsx';
import { ThemeLangProvider } from './context/ThemeLangContext';
import './index.css';

ReactDOM.createRoot(document.getElementById('root')).render(
  <React.StrictMode>
    <BrowserRouter>
      <ThemeLangProvider>
        <Root />
      </ThemeLangProvider>
    </BrowserRouter>
  </React.StrictMode>,
);
