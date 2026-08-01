import { useEffect, useLayoutEffect } from 'react';
import * as stylex from '@stylexjs/stylex';
import { Fab } from './components/Fab';
import { GlobalBackground } from './components/GlobalBackground';
import { ArrowToBottomIcon, ArrowToTopIcon } from './components/ui/icons';
import { useFilterUrlSync } from './hooks/useFilterUrlSync';
import { useSyncEngine } from './hooks/useSyncEngine';
import { useUrlParams } from './hooks/useUrlState';
import HistoryPage from './pages/HistoryPage';
import HomePage from './pages/HomePage';
import WatchPage from './pages/WatchPage';
import { useAppStore } from './store/appStore';
import { lightTheme } from './styles/themes/light.stylex';
import type { Theme } from './types';

const styles = stylex.create({
  app: {
    position: 'relative',
    zIndex: 1,
    minHeight: '100vh',
  },
});

const lightThemeClass = stylex.props(lightTheme).className ?? '';

// Mirrors the light/dark palette for the browser chrome (address bar / overscroll).
const THEME_COLOR: Record<Theme, string> = {
  dark: '#0b0a14',
  light: '#ecebf1',
};

export default function App() {
  useFilterUrlSync();
  useSyncEngine();
  const params = useUrlParams();
  const record = params.get('record');
  const loadManifest = useAppStore((state) => state.loadManifest);
  const theme = useAppStore((state) => state.theme);

  // Kick off the manifest fetch once on mount (store guards against re-entry).
  useEffect(() => {
    void loadManifest();
  }, [loadManifest]);

  // Apply the light theme on <html> (not just the app div) so base-ui portal
  // popups and native UI inherit the same variables.
  useLayoutEffect(() => {
    // Dev mode returns debug class names separated by spaces (e.g.
    // "light__lightTheme x1abc x2def"); toggle each token separately.
    for (const token of lightThemeClass.split(/\s+/)) {
      if (token) document.documentElement.classList.toggle(token, theme === 'light');
    }
    document.documentElement.dataset.theme = theme;
    document
      .querySelector<HTMLMetaElement>('meta[name="theme-color"]')
      ?.setAttribute('content', THEME_COLOR[theme]);
  }, [theme]);

  return (
    <div {...stylex.props(styles.app)}>
      <GlobalBackground />
      {/* FAB only makes sense on the record list; hide it on the playback page. */}
      {!record && (
        <Fab
          actions={[
            {
              key: 'top',
              label: '返回最上方',
              icon: <ArrowToTopIcon />,
              onClick: () => window.scrollTo({ top: 0, behavior: 'smooth' }),
            },
            {
              key: 'bottom',
              label: '返回最下方',
              icon: <ArrowToBottomIcon />,
              onClick: () =>
                window.scrollTo({
                  top: document.documentElement.scrollHeight,
                  behavior: 'smooth',
                }),
            },
          ]}
        />
      )}
      {record ? (
        <WatchPage key={record} record={record} />
      ) : params.get('view') === 'history' ? (
        <HistoryPage />
      ) : (
        <HomePage />
      )}
    </div>
  );
}
