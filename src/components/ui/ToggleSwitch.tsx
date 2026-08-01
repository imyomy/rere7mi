import { Switch } from '@base-ui/react/switch';
import * as stylex from '@stylexjs/stylex';

const styles = stylex.create({
  root: {
    position: 'relative',
    display: 'flex',
    width: 34,
    height: 20,
    paddingTop: 2,
    paddingBottom: 2,
    paddingLeft: 2,
    paddingRight: 2,
    borderRadius: 999,
    cursor: 'pointer',
    transitionProperty: 'background-color',
    transitionDuration: '160ms',
  },
  thumb: {
    width: 16,
    height: 16,
    borderRadius: 999,
    backgroundColor: '#ffffff',
    boxShadow: '0 1px 4px rgba(0, 0, 0, 0.35)',
    transitionProperty: 'transform',
    transitionDuration: '160ms',
    transitionTimingFunction: 'ease-out',
  },
});

interface ToggleSwitchProps {
  checked: boolean;
  onCheckedChange: (checked: boolean) => void;
  ariaLabel: string;
}

/**
 * Compact on/off switch used inside the player settings menu. Always rendered
 * on a dark background, so the off state uses a fixed light gray.
 */
export function ToggleSwitch({ checked, onCheckedChange, ariaLabel }: ToggleSwitchProps) {
  const rootClass = stylex.props(styles.root).className;
  const thumbClass = stylex.props(styles.thumb).className;

  return (
    <Switch.Root
      checked={checked}
      onCheckedChange={onCheckedChange}
      aria-label={ariaLabel}
      className={rootClass}
      style={(state) => ({
        backgroundColor: state.checked
          ? 'rgba(255, 111, 165, 0.9)'
          : 'rgba(255, 255, 255, 0.24)',
      })}
    >
      <Switch.Thumb
        className={thumbClass}
        style={(state) => ({
          transform: state.checked ? 'translateX(14px)' : 'translateX(0)',
        })}
      />
    </Switch.Root>
  );
}
