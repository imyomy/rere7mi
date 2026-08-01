import { Tooltip } from '@base-ui/react/tooltip';
import * as stylex from '@stylexjs/stylex';
import { navigateTo, useUrlParams } from '../hooks/useUrlState';
import { colors } from '../styles/tokens/colors.stylex';
import { radius } from '../styles/tokens/radius.stylex';
import { ClockIcon } from './ui/icons';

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

/** Header button toggling between the record list and the history view. */
export function HistoryNavButton() {
  const params = useUrlParams();
  const isHistory = params.get('view') === 'history';
  const label = isHistory ? '返回列表' : '播放历史';
  const buttonClass = stylex.props(styles.button).className;
  const popupClass = stylex.props(styles.popup).className;

  return (
    <Tooltip.Root>
      <Tooltip.Trigger
        className={buttonClass}
        aria-label={label}
        onClick={() => navigateTo(isHistory ? '/' : '/?view=history')}
      >
        <ClockIcon />
      </Tooltip.Trigger>
      <Tooltip.Portal>
        <Tooltip.Positioner sideOffset={8}>
          <Tooltip.Popup className={popupClass}>{label}</Tooltip.Popup>
        </Tooltip.Positioner>
      </Tooltip.Portal>
    </Tooltip.Root>
  );
}
