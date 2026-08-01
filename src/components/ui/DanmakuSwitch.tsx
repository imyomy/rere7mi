import { Switch } from '@base-ui/react/switch';
import * as stylex from '@stylexjs/stylex';
import { useAppStore } from '../../store/appStore';
import { colors } from '../../styles/tokens/colors.stylex';

const styles = stylex.create({
  label: {
    display: 'flex',
    alignItems: 'center',
    gap: 8,
    cursor: 'pointer',
    userSelect: 'none',
  },
  text: {
    fontSize: 13,
    color: colors.textSecondary,
  },
  root: {
    position: 'relative',
    display: 'flex',
    width: 38,
    height: 22,
    paddingTop: 2,
    paddingBottom: 2,
    paddingLeft: 2,
    paddingRight: 2,
    borderRadius: 999,
    transitionProperty: 'background-color',
    transitionDuration: '160ms',
  },
  thumb: {
    width: 18,
    height: 18,
    borderRadius: 999,
    backgroundColor: '#ffffff',
    boxShadow: '0 1px 4px rgba(0, 0, 0, 0.35)',
    transitionProperty: 'transform',
    transitionDuration: '160ms',
    transitionTimingFunction: 'ease-out',
  },
});

/** Danmaku on/off switch, persisted to localStorage (nana7mi-show-danmaku). */
export function DanmakuSwitch() {
  const showDanmaku = useAppStore((state) => state.showDanmaku);
  const setShowDanmaku = useAppStore((state) => state.setShowDanmaku);
  const rootClass = stylex.props(styles.root).className;
  const thumbClass = stylex.props(styles.thumb).className;

  return (
    <label {...stylex.props(styles.label)}>
      <span {...stylex.props(styles.text)}>弹幕</span>
      <Switch.Root
        checked={showDanmaku}
        onCheckedChange={(checked) => setShowDanmaku(checked)}
        className={rootClass}
        style={(state) => ({
          backgroundColor: state.checked
            ? 'rgba(255, 111, 165, 0.9)'
            : colors.borderStrong,
        })}
      >
        <Switch.Thumb
          className={thumbClass}
          style={(state) => ({
            transform: state.checked ? 'translateX(16px)' : 'translateX(0)',
          })}
        />
      </Switch.Root>
    </label>
  );
}
