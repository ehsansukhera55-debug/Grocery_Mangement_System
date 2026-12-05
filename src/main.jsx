// src/main.jsx
import React from 'react';
import { createRoot } from 'react-dom/client';
// Fonts are bundled with the app (it runs offline), not loaded from the internet
import '@fontsource-variable/inter';
import '@fontsource/plus-jakarta-sans/700.css';
import '@fontsource/plus-jakarta-sans/800.css';
import App from './App';
import './index.css';

createRoot(document.getElementById('root')).render(<App />);
