import { render } from 'solid-js/web';
import { QueryClient, QueryClientProvider } from '@tanstack/solid-query';
import './index.css';
import './styles/worklog.css';
import './styles/reporting-intro.css';
import App from './App';

const root = document.getElementById('root');

if (import.meta.env.DEV && !(root instanceof HTMLElement)) {
    throw new Error(
        'Root element not found. Did you forget to add it to your index.html? Or maybe the id attribute got misspelled?',
    );
}

// The Manrope stylesheet in index.html is requested as media="print" so it never
// holds up the first paint; it is switched on here once it has loaded. This was
// an inline onload="" on the <link>, which the Content-Security-Policy in
// public/_headers does not allow.
const manrope = document.getElementById('manrope-css');
if (manrope) {
    const show = () => {
        manrope.media = 'all';
    };
    if (manrope.sheet) show();
    else manrope.addEventListener('load', show, { once: true });
}

const queryClient = new QueryClient();

render(
    () => (
        <QueryClientProvider client={queryClient}>
            <App />
        </QueryClientProvider>
    ),
    root,
);