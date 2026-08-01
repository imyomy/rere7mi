import { Tooltip } from '@base-ui/react/tooltip';
import * as stylex from '@stylexjs/stylex';
import { useAppStore } from '../../store/appStore';
import { colors } from '../../styles/tokens/colors.stylex';
import { radius } from '../../styles/tokens/radius.stylex';
import { MoonIcon, SunIcon } from './icons';

const styles = stylex.create({
  button: {
    display: 'inline-flex',
    alignItems: 'center',
    justifyContent: 'center',
    width: 36,
    height: 36,
    borderRadius: radius.md,
    borderWidth: 1,
    borderStyle: 'solid',
    borderColor: colors.border,
    backgroundColor: colors.surface,
    color: colors.text,
    cursor: 'pointer',
    transitionProperty: 'background-color, border-color',
    transitionDuration: '150ms',
    ':hover': {
      backgroundColor: colors.surfaceStrong,
      borderColor: colors.borderStrong,
    },
    ':focus-visible': {
      outline: '2px solid',
      outlineColor: colors.accent,
      outlineOffset: 2,
    },
  },
  popup: {
    paddingTop: 6,
    paddingBottom: 6,
    paddingLeft: 10,
    paddingRight: 10,
    borderRadius: radius.sm,
    backgroundColor: colors.overlayBg,
    backdropFilter: 'blur(12px)',
    borderWidth: 1,
    borderStyle: 'solid',
    borderColor: colors.border,
    color: colors.text,
    fontSize: 12,
    boxShadow: '0 8px 24px rgba(0, 0, 0, 0.4)',
    zIndex: 60,
  },
});

/** Light/dark mode toggle in the app header, persisted to localStorage. */
export function ThemeToggle() {
  const theme = useAppStore((state) => state.theme);
  const setTheme = useAppStore((state) => state.setTheme);
  const isLight = theme === 'light';
  const buttonClass = stylex.props(styles.button).className;
  const popupClass = stylex.props(styles.popup).className;

  return (
    <Tooltip.Root>
      <Tooltip.Trigger
        className={buttonClass}
        aria-label={isLight ? '切换到深色模式' : '切换到浅色模式'}
        onClick={() => setTheme(isLight ? 'dark' : 'light')}
      >
        {isLight ? <MoonIcon /> : <SunIcon />}
      </Tooltip.Trigger>
      <Tooltip.Portal>
        <Tooltip.Positioner sideOffset={8}>
          <Tooltip.Popup className={popupClass}>
            {isLight ? '切换到深色模式' : '切换到浅色模式'}
          </Tooltip.Popup>
        </Tooltip.Positioner>
      </Tooltip.Portal>
    </Tooltip.Root>
  );
}
