import { useState } from 'react';
import { Tooltip } from '@base-ui/react/tooltip';
import * as stylex from '@stylexjs/stylex';
import { useAppStore } from '../store/appStore';
import { colors } from '../styles/tokens/colors.stylex';
import { radius } from '../styles/tokens/radius.stylex';
import { SyncIcon } from './ui/icons';
import { SyncSettingsDialog } from './SyncSettingsDialog';

const styles = stylex.create({
  button: {
    position: 'relative',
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
  // Small dot marking that a sync code is linked.
  dot: {
    position: 'absolute',
    top: 4,
    right: 4,
    width: 7,
    height: 7,
    borderRadius: 999,
    backgroundColor: colors.accent,
    borderWidth: 1,
    borderStyle: 'solid',
    borderColor: colors.overlayBg,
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

/** Header button opening the cross-device sync settings dialog. */
export function SyncNavButton() {
  const [open, setOpen] = useState(false);
  const syncCode = useAppStore((state) => state.syncCode);
  const buttonClass = stylex.props(styles.button).className;
  const popupClass = stylex.props(styles.popup).className;
  const linked = syncCode !== '';

  return (
    <>
      <Tooltip.Root>
        <Tooltip.Trigger
          className={buttonClass}
          aria-label="数据同步"
          onClick={() => setOpen(true)}
        >
          <SyncIcon />
          {linked && <span {...stylex.props(styles.dot)} aria-hidden="true" />}
        </Tooltip.Trigger>
        <Tooltip.Portal>
          <Tooltip.Positioner sideOffset={8}>
            <Tooltip.Popup className={popupClass}>{linked ? '数据同步已开启' : '数据同步'}</Tooltip.Popup>
          </Tooltip.Positioner>
        </Tooltip.Portal>
      </Tooltip.Root>
      <SyncSettingsDialog open={open} onOpenChange={setOpen} />
    </>
  );
}
