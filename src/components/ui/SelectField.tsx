import { Select } from '@base-ui/react/select';
import * as stylex from '@stylexjs/stylex';
import { colors } from '../../styles/tokens/colors.stylex';
import { radius } from '../../styles/tokens/radius.stylex';
import { CheckIcon, ChevronDownIcon } from './icons';

export interface SelectOption<T extends string> {
  value: T;
  label: string;
}

interface SelectFieldProps<T extends string> {
  value: T;
  onValueChange: (value: T) => void;
  options: SelectOption<T>[];
  label?: string;
}

const styles = stylex.create({
  wrapper: {
    display: 'flex',
    flexDirection: 'row',
    alignItems: 'center',
    gap: 8,
  },
  label: {
    fontSize: 12,
    color: colors.textMuted,
  },
  trigger: {
    display: 'flex',
    alignItems: 'center',
    justifyContent: 'space-between',
    gap: 8,
    minWidth: 116,
    height: 38,
    paddingLeft: 12,
    paddingRight: 10,
    borderWidth: 1,
    borderStyle: 'solid',
    borderColor: colors.border,
    borderRadius: radius.md,
    backgroundColor: colors.surface,
    color: colors.text,
    fontSize: 13,
    fontFamily: 'inherit',
    cursor: 'pointer',
    userSelect: 'none',
    whiteSpace: 'nowrap',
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
  value: {
    overflow: 'hidden',
    textOverflow: 'ellipsis',
    color: colors.text,
  },
  popup: {
    minWidth: 'var(--anchor-width)',
    paddingTop: 4,
    paddingBottom: 4,
    borderRadius: radius.md,
    borderWidth: 1,
    borderStyle: 'solid',
    borderColor: colors.border,
    backgroundColor: colors.overlayBg,
    backdropFilter: 'blur(20px) saturate(140%)',
    boxShadow: '0 16px 48px rgba(0, 0, 0, 0.45)',
    color: colors.text,
    fontSize: 13,
    outlineStyle: 'none',
    zIndex: 60,
  },
  item: {
    display: 'flex',
    alignItems: 'center',
    gap: 8,
    paddingLeft: 10,
    paddingRight: 10,
    paddingTop: 8,
    paddingBottom: 8,
    borderRadius: radius.sm,
    cursor: 'pointer',
    userSelect: 'none',
    whiteSpace: 'nowrap',
    color: colors.text,
    ':hover': {
      backgroundColor: colors.surfaceHover,
    },
    '[data-highlighted]': {
      backgroundColor: colors.surfaceStrong,
    },
    ':focus-visible': {
      outlineStyle: 'none',
    },
  },
  itemSelected: {
    color: colors.accent,
    fontWeight: 600,
  },
  itemText: {
    flexGrow: 1,
  },
  indicator: {
    display: 'flex',
    alignItems: 'center',
  },
});

export function SelectField<T extends string>({
  value,
  onValueChange,
  options,
  label,
}: SelectFieldProps<T>) {
  const triggerClass = stylex.props(styles.trigger).className;
  const valueClass = stylex.props(styles.value).className;
  const popupClass = stylex.props(styles.popup).className;
  const itemClass = stylex.props(styles.item).className;
  const itemTextClass = stylex.props(styles.itemText).className;
  const itemSelectedClass = stylex.props(styles.itemSelected).className;
  const indicatorClass = stylex.props(styles.indicator).className;

  return (
    <div {...stylex.props(styles.wrapper)}>
      {label && <span {...stylex.props(styles.label)}>{label}</span>}
      <Select.Root<T>
        value={value}
        items={options}
        onValueChange={(next) => {
          if (next != null) onValueChange(next);
        }}
      >
        <Select.Trigger className={triggerClass} aria-label={label}>
          <Select.Value className={valueClass} />
          <Select.Icon>
            <ChevronDownIcon />
          </Select.Icon>
        </Select.Trigger>
        <Select.Portal>
          <Select.Positioner sideOffset={6} align="start">
            <Select.Popup className={popupClass}>
              <Select.List>
                {options.map((option) => (
                  <Select.Item
                    key={option.value}
                    value={option.value}
                    label={option.label}
                    className={itemClass}
                  >
                    <Select.ItemText
                      className={value === option.value ? `${itemTextClass} ${itemSelectedClass}` : itemTextClass}
                    >
                      {option.label}
                    </Select.ItemText>
                    <Select.ItemIndicator className={indicatorClass}>
                      <CheckIcon />
                    </Select.ItemIndicator>
                  </Select.Item>
                ))}
              </Select.List>
            </Select.Popup>
          </Select.Positioner>
        </Select.Portal>
      </Select.Root>
    </div>
  );
}
