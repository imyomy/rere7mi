import { useState } from 'react';
import * as stylex from '@stylexjs/stylex';
import { Menu } from '@vidstack/react';
import { CommentIcon } from '@vidstack/react/icons';
import { useAppStore } from '../../store/appStore';
import { radius } from '../../styles/tokens/radius.stylex';
import { DANMAKU_SCALE_STEP, MAX_DANMAKU_SCALE, MIN_DANMAKU_SCALE } from '../../types';
import { ToggleSwitch } from '../ui/ToggleSwitch';
import { MinusIcon, PlusIcon } from '../ui/icons';

const styles = stylex.create({
  root: {
    display: 'inline-flex',
    alignItems: 'center',
  },
  trigger: {
    width: 34,
    height: 34,
    color: '#f4f3fb',
  },
  content: {
    width: 232,
    paddingTop: 8,
    paddingBottom: 8,
    paddingLeft: 6,
    paddingRight: 6,
    borderRadius: radius.md,
    borderWidth: 1,
    borderStyle: 'solid',
    borderColor: 'rgba(255, 255, 255, 0.14)',
    backgroundColor: 'rgba(20, 18, 31, 0.96)',
    boxShadow: '0 12px 32px rgba(0, 0, 0, 0.6)',
    color: '#f4f3fb',
  },
  row: {
    display: 'flex',
    alignItems: 'center',
    justifyContent: 'space-between',
    gap: 16,
    minHeight: 38,
    paddingTop: 6,
    paddingBottom: 6,
    paddingLeft: 8,
    paddingRight: 8,
    fontSize: 13,
  },
  divider: {
    height: 1,
    marginTop: 4,
    marginBottom: 4,
    marginLeft: 8,
    marginRight: 8,
    backgroundColor: 'rgba(255, 255, 255, 0.1)',
  },
  sizeControl: {
    display: 'inline-flex',
    alignItems: 'center',
    gap: 4,
  },
  stepButton: {
    display: 'inline-flex',
    alignItems: 'center',
    justifyContent: 'center',
    width: 26,
    height: 26,
    borderStyle: 'none',
    borderRadius: radius.sm,
    backgroundColor: 'rgba(255, 255, 255, 0.08)',
    color: '#f4f3fb',
    cursor: 'pointer',
    ':disabled': {
      cursor: 'not-allowed',
      opacity: 0.35,
    },
    ':hover:not([disabled])': {
      backgroundColor: 'rgba(255, 255, 255, 0.16)',
    },
    ':focus-visible': {
      outline: '2px solid',
      outlineColor: '#ff6fa5',
      outlineOffset: 2,
    },
  },
  inputWrap: {
    display: 'inline-flex',
    alignItems: 'baseline',
    justifyContent: 'flex-end',
    width: 48,
  },
  input: {
    width: 36,
    padding: 0,
    borderStyle: 'none',
    outline: 'none',
    backgroundColor: 'transparent',
    color: '#f4f3fb',
    fontSize: 13,
    fontVariantNumeric: 'tabular-nums',
    textAlign: 'right',
  },
  percent: {
    marginLeft: 2,
    fontSize: 12,
    color: 'rgba(244, 243, 251, 0.45)',
  },
});

export function DanmakuSizeControl() {
  const showDanmaku = useAppStore((state) => state.showDanmaku);
  const setShowDanmaku = useAppStore((state) => state.setShowDanmaku);
  const danmakuScale = useAppStore((state) => state.danmakuScale);
  const setDanmakuScale = useAppStore((state) => state.setDanmakuScale);
  const [draft, setDraft] = useState<string | null>(null);

  const commitDraft = () => {
    if (draft === null) return;
    const parsed = Number(draft);
    if (Number.isFinite(parsed) && draft !== '') setDanmakuScale(parsed / 100);
    setDraft(null);
  };

  return (
    <Menu.Root>
      <Menu.Button
        aria-label="弹幕设置"
        title="弹幕设置"
        className={`vds-button ${stylex.props(styles.trigger).className}`}
      >
        <CommentIcon className="vds-icon" />
      </Menu.Button>
      <Menu.Content
        placement="top end"
        className={`vds-menu-items ${stylex.props(styles.content).className}`}
      >
        <div {...stylex.props(styles.row)}>
          <span>弹幕</span>
          <ToggleSwitch
            checked={showDanmaku}
            onCheckedChange={setShowDanmaku}
            ariaLabel="弹幕开关"
          />
        </div>
        <div {...stylex.props(styles.divider)} />
        <div {...stylex.props(styles.row)}>
          <span>字号</span>
          <div {...stylex.props(styles.sizeControl)}>
            <button
              type="button"
              aria-label="缩小弹幕"
              disabled={danmakuScale <= MIN_DANMAKU_SCALE}
              onClick={() => {
                setDraft(null);
                setDanmakuScale(danmakuScale - DANMAKU_SCALE_STEP);
              }}
              {...stylex.props(styles.stepButton)}
            >
              <MinusIcon />
            </button>
            <div {...stylex.props(styles.inputWrap)}>
              <input
                type="text"
                inputMode="numeric"
                aria-label="弹幕字号百分比"
                value={draft ?? String(Math.round(danmakuScale * 100))}
                onChange={(event) => {
                  setDraft(event.target.value.replace(/[^\d]/g, '').slice(0, 3));
                }}
                onBlur={commitDraft}
                onKeyDown={(event) => {
                  if (event.key === 'Enter') event.currentTarget.blur();
                }}
                {...stylex.props(styles.input)}
              />
              <span aria-hidden="true" {...stylex.props(styles.percent)}>
                %
              </span>
            </div>
            <button
              type="button"
              aria-label="放大弹幕"
              disabled={danmakuScale >= MAX_DANMAKU_SCALE}
              onClick={() => {
                setDraft(null);
                setDanmakuScale(danmakuScale + DANMAKU_SCALE_STEP);
              }}
              {...stylex.props(styles.stepButton)}
            >
              <PlusIcon />
            </button>
          </div>
        </div>
      </Menu.Content>
    </Menu.Root>
  );
}
