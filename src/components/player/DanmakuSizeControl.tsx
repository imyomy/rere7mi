import { useState } from 'react';
import * as stylex from '@stylexjs/stylex';
import {
  DefaultMenuButton,
  DefaultMenuCheckbox,
  DefaultMenuItem,
} from '@vidstack/react/player/layouts/default';
import { Menu } from '@vidstack/react';
import { CommentIcon } from '@vidstack/react/icons';
import { useAppStore } from '../../store/appStore';
import { radius } from '../../styles/tokens/radius.stylex';
import { DANMAKU_SCALE_STEP, MAX_DANMAKU_SCALE, MIN_DANMAKU_SCALE } from '../../types';
import { MinusIcon, PlusIcon } from '../ui/icons';

const styles = stylex.create({
  sizeControl: {
    display: 'inline-flex',
    alignItems: 'center',
    gap: 4,
    marginLeft: 'auto',
  },
  stepButton: {
    display: 'inline-flex',
    alignItems: 'center',
    justifyContent: 'center',
    width: 28,
    height: 28,
    borderStyle: 'none',
    borderRadius: radius.sm,
    backgroundColor: 'rgba(255, 255, 255, 0.08)',
    color: 'inherit',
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
      outlineColor: 'var(--media-focus-ring-color, #ff6fa5)',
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
    color: 'inherit',
    fontSize: 13,
    fontVariantNumeric: 'tabular-nums',
    textAlign: 'right',
  },
  percent: {
    marginLeft: 2,
    fontSize: 12,
    color: 'currentColor',
    opacity: 0.55,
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
    <Menu.Root className="vds-danmaku-menu vds-menu">
      <DefaultMenuButton label="弹幕" hint={showDanmaku ? '开启' : '关闭'} Icon={CommentIcon} />
      <Menu.Items className="vds-menu-items">
        <DefaultMenuItem label="显示弹幕">
          <DefaultMenuCheckbox
            label="显示弹幕"
            checked={showDanmaku}
            onChange={setShowDanmaku}
          />
        </DefaultMenuItem>
        <DefaultMenuItem label="字号">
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
        </DefaultMenuItem>
      </Menu.Items>
    </Menu.Root>
  );
}
