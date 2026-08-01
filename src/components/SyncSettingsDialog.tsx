import { useEffect, useState } from 'react';
import { Dialog } from '@base-ui/react/dialog';
import { Tooltip } from '@base-ui/react/tooltip';
import * as stylex from '@stylexjs/stylex';
import { linkSync, syncNow, unlinkSync } from '../hooks/useSyncEngine';
import { useAppStore } from '../store/appStore';
import { colors } from '../styles/tokens/colors.stylex';
import { radius } from '../styles/tokens/radius.stylex';
import { spacing } from '../styles/tokens/spacing.stylex';
import { typography } from '../styles/tokens/typography.stylex';
import {
  formatSyncCode,
  generateSyncCode,
  hasSyncCredentials,
  isValidSyncCode,
  readSyncCode,
  readSyncCredentials,
  SYNC_INTERVAL_OPTIONS,
  writeSyncCredentials,
  writeSyncIntervalSeconds,
  type SyncCredentials,
} from '../utils/sync';
import { GlassButton } from './ui/GlassButton';
import { HelpIcon } from './ui/icons';
import { SelectField } from './ui/SelectField';

interface SyncSettingsDialogProps {
  open: boolean;
  onOpenChange: (open: boolean) => void;
}

const styles = stylex.create({
  backdrop: {
    position: 'fixed',
    inset: 0,
    zIndex: 70,
    backgroundColor: 'rgba(0, 0, 0, 0.55)',
    backdropFilter: 'blur(4px)',
  },
  popup: {
    position: 'fixed',
    top: '50%',
    left: '50%',
    transform: 'translate(-50%, -50%)',
    zIndex: 71,
    width: 'min(92vw, 420px)',
    maxHeight: '85vh',
    overflowY: 'auto',
    display: 'flex',
    flexDirection: 'column',
    gap: spacing.md,
    padding: spacing.lg,
    borderRadius: radius.lg,
    borderWidth: 1,
    borderStyle: 'solid',
    borderColor: colors.border,
    backgroundColor: colors.overlayBg,
    backdropFilter: 'blur(20px) saturate(140%)',
    boxShadow: '0 24px 64px rgba(0, 0, 0, 0.5)',
    color: colors.text,
    fontSize: 13,
    outlineStyle: 'none',
  },
  header: {
    display: 'flex',
    alignItems: 'center',
    justifyContent: 'space-between',
    gap: spacing.md,
  },
  title: {
    fontSize: typography.lg,
    fontWeight: 700,
    margin: 0,
  },
  closeButton: {
    display: 'inline-flex',
    alignItems: 'center',
    justifyContent: 'center',
    width: 30,
    height: 30,
    borderStyle: 'none',
    borderRadius: radius.sm,
    backgroundColor: 'transparent',
    color: colors.textSecondary,
    fontSize: 18,
    lineHeight: 1,
    cursor: 'pointer',
    ':hover': {
      backgroundColor: colors.surfaceStrong,
      color: colors.text,
    },
  },
  description: {
    fontSize: typography.sm,
    color: colors.textSecondary,
    margin: 0,
    lineHeight: 1.6,
  },
  body: {
    display: 'flex',
    flexDirection: 'column',
    gap: spacing.md,
  },
  divider: {
    height: 1,
    backgroundColor: colors.border,
  },
  fieldLabel: {
    fontSize: 12,
    color: colors.textMuted,
  },
  // The help icon sits at the top-right corner of the label, tucked against
  // the text instead of being vertically centered next to it.
  labelRow: {
    alignItems: 'flex-start',
    gap: spacing.xs,
  },
  helpButton: {
    display: 'inline-flex',
    alignItems: 'center',
    justifyContent: 'center',
    width: 18,
    height: 18,
    padding: 0,
    borderStyle: 'none',
    borderRadius: 999,
    backgroundColor: 'transparent',
    color: colors.textMuted,
    cursor: 'help',
    ':hover': {
      backgroundColor: colors.surfaceStrong,
      color: colors.text,
    },
    ':focus-visible': {
      outline: '2px solid',
      outlineColor: colors.accent,
      outlineOffset: 1,
    },
  },
  // Tooltips render through a portal to <body>; keep them above the dialog
  // popup (zIndex 71) by giving the positioner its own stacking context.
  tooltipPositioner: {
    zIndex: 72,
  },
  tooltip: {
    display: 'flex',
    flexDirection: 'column',
    gap: spacing.sm,
    maxWidth: 280,
    paddingTop: 10,
    paddingBottom: 10,
    paddingLeft: 12,
    paddingRight: 12,
    borderRadius: radius.md,
    backgroundColor: colors.overlayBg,
    backdropFilter: 'blur(12px)',
    borderWidth: 1,
    borderStyle: 'solid',
    borderColor: colors.border,
    boxShadow: '0 8px 24px rgba(0, 0, 0, 0.4)',
  },
  tooltipText: {
    margin: 0,
    fontSize: 12,
    lineHeight: 1.6,
    color: colors.textSecondary,
  },
  tooltipLink: {
    fontSize: 12,
    color: colors.accent,
    textDecoration: 'none',
    ':hover': {
      textDecoration: 'underline',
    },
  },
  row: {
    display: 'flex',
    alignItems: 'center',
    gap: spacing.sm,
  },
  rowEnd: {
    justifyContent: 'flex-end',
  },
  input: {
    flexGrow: 1,
    minWidth: 0,
    height: 36,
    paddingLeft: 12,
    paddingRight: 12,
    borderWidth: 1,
    borderStyle: 'solid',
    borderColor: colors.border,
    borderRadius: radius.md,
    backgroundColor: colors.surface,
    color: colors.text,
    fontSize: 13,
    fontFamily: 'inherit',
    outlineStyle: 'none',
    transitionProperty: 'border-color',
    transitionDuration: '150ms',
    ':focus-visible': {
      borderColor: colors.accent,
    },
  },
  codeBox: {
    display: 'flex',
    alignItems: 'center',
    justifyContent: 'space-between',
    gap: spacing.md,
    padding: spacing.md,
    borderRadius: radius.md,
    borderWidth: 1,
    borderStyle: 'solid',
    borderColor: colors.borderStrong,
    backgroundColor: colors.surface,
  },
  codeText: {
    fontSize: 20,
    fontWeight: 700,
    letterSpacing: '0.08em',
    fontVariantNumeric: 'tabular-nums',
    color: colors.accentText,
  },
  metaRow: {
    display: 'flex',
    alignItems: 'center',
    justifyContent: 'space-between',
    gap: spacing.md,
    fontSize: 13,
  },
  metaLabel: {
    color: colors.textMuted,
  },
  metaValue: {
    color: colors.textSecondary,
    overflow: 'hidden',
    textOverflow: 'ellipsis',
    whiteSpace: 'nowrap',
  },
  status: {
    fontSize: 13,
    color: colors.textSecondary,
    margin: 0,
  },
  statusError: {
    color: colors.danger,
  },
  warning: {
    fontSize: 12,
    color: colors.danger,
    lineHeight: 1.6,
    margin: 0,
  },
});

function formatSyncTime(ts: number): string {
  try {
    return new Date(ts).toLocaleTimeString('zh-CN', { hour12: false });
  } catch {
    return String(ts);
  }
}

const INTERVAL_LABELS: Record<number, string> = {
  30: '30 秒',
  60: '1 分钟',
  300: '5 分钟',
  900: '15 分钟',
  1800: '30 分钟',
  3600: '1 小时',
};

export function SyncSettingsDialog({ open, onOpenChange }: SyncSettingsDialogProps) {
  const syncCode = useAppStore((state) => state.syncCode);
  const syncStatus = useAppStore((state) => state.syncStatus);
  const syncInterval = useAppStore((state) => state.syncInterval);
  const syncLastSyncedAt = useAppStore((state) => state.syncLastSyncedAt);
  const syncError = useAppStore((state) => state.syncError);

  const [inputCode, setInputCode] = useState('');
  const [credentialsDraft, setCredentialsDraft] = useState<SyncCredentials>(() =>
    readSyncCredentials(),
  );
  const [copied, setCopied] = useState(false);
  const [busy, setBusy] = useState(false);

  // Keep the credentials draft in sync when the dialog reopens.
  useEffect(() => {
    if (open) setCredentialsDraft(readSyncCredentials());
  }, [open]);

  const credentialsConfigured = hasSyncCredentials();
  const canSaveCredentials = Boolean(
    credentialsDraft.accountId.trim() &&
      credentialsDraft.namespaceId.trim() &&
      credentialsDraft.token.trim(),
  );
  const setCredentialField = (field: keyof SyncCredentials, value: string) => {
    setCredentialsDraft((current) => ({ ...current, [field]: value }));
  };
  const statusIsError = syncStatus === 'error' || syncStatus === 'unavailable';
  const statusText =
    syncStatus === 'syncing'
      ? '同步中…'
      : statusIsError
        ? syncError ?? '同步出错'
        : syncStatus === 'idle' && syncLastSyncedAt > 0
          ? `上次同步 ${formatSyncTime(syncLastSyncedAt)}`
          : '';

  const saveCredentials = async () => {
    writeSyncCredentials({
      accountId: credentialsDraft.accountId.trim(),
      namespaceId: credentialsDraft.namespaceId.trim(),
      token: credentialsDraft.token.trim(),
    });
    // Verify immediately when a code is already linked; otherwise the next
    // link/bind cycle will pick the credentials up.
    if (readSyncCode() !== '') {
      setBusy(true);
      try {
        await syncNow();
      } finally {
        setBusy(false);
      }
    }
  };

  const onGenerate = async () => {
    setBusy(true);
    try {
      await linkSync(generateSyncCode());
    } finally {
      setBusy(false);
    }
  };

  const onBind = async () => {
    setBusy(true);
    try {
      await linkSync(inputCode);
    } finally {
      setBusy(false);
    }
  };

  const onCopy = async () => {
    try {
      await navigator.clipboard.writeText(syncCode);
      setCopied(true);
      window.setTimeout(() => setCopied(false), 1500);
    } catch {
      // clipboard unavailable — the code stays visible for manual typing
    }
  };

  const onIntervalChange = (value: string) => {
    const seconds = Number(value);
    if (!(SYNC_INTERVAL_OPTIONS as readonly number[]).includes(seconds)) return;
    writeSyncIntervalSeconds(seconds);
    useAppStore.getState().setSyncState({ syncInterval: seconds });
  };

  return (
    <Dialog.Root open={open} onOpenChange={onOpenChange}>
      <Dialog.Portal>
        <Dialog.Backdrop className={stylex.props(styles.backdrop).className} />
        <Dialog.Popup className={stylex.props(styles.popup).className}>
          <div {...stylex.props(styles.header)}>
            <Dialog.Title className={stylex.props(styles.title).className}>数据同步</Dialog.Title>
            <Dialog.Close className={stylex.props(styles.closeButton).className} aria-label="关闭">
              ×
            </Dialog.Close>
          </div>
          <Dialog.Description className={stylex.props(styles.description).className}>
            在另一台设备输入同一同步码，即可同步播放历史、播放进度与设置。同步码是访问凭证，请勿泄露。
          </Dialog.Description>

          {statusText && (
            <p {...stylex.props(styles.status, statusIsError && styles.statusError)}>{statusText}</p>
          )}

          <SelectField
            label="自动同步频率"
            value={String(syncInterval)}
            onValueChange={onIntervalChange}
            options={SYNC_INTERVAL_OPTIONS.map((seconds) => ({
              value: String(seconds),
              label: INTERVAL_LABELS[seconds] ?? `${seconds} 秒`,
            }))}
          />

          <div {...stylex.props(styles.body)}>
            <div {...stylex.props(styles.row, styles.labelRow)}>
              <span {...stylex.props(styles.fieldLabel)}>Cloudflare 同步凭证（使用你自己的 KV 资源）</span>
              <Tooltip.Root>
                <Tooltip.Trigger
                  className={stylex.props(styles.helpButton).className}
                  aria-label="同步凭证说明"
                >
                  <HelpIcon width={14} height={14} />
                </Tooltip.Trigger>
                <Tooltip.Portal>
                  <Tooltip.Positioner
                    sideOffset={6}
                    align="start"
                    className={stylex.props(styles.tooltipPositioner).className}
                  >
                    <Tooltip.Popup className={stylex.props(styles.tooltip).className}>
                      <p {...stylex.props(styles.tooltipText)}>
                        凭证仅保存在本浏览器，数据写入你自己的 Cloudflare KV 命名空间。
                      </p>
                      <a
                        href="https://dash.cloudflare.com/?to=/:account/workers/kv/namespaces"
                        target="_blank"
                        rel="noreferrer"
                        {...stylex.props(styles.tooltipLink)}
                      >
                        创建 KV 命名空间
                      </a>
                      <a
                        href="https://dash.cloudflare.com/profile/api-tokens/"
                        target="_blank"
                        rel="noreferrer"
                        {...stylex.props(styles.tooltipLink)}
                      >
                        创建 API Token
                      </a>
                    </Tooltip.Popup>
                  </Tooltip.Positioner>
                </Tooltip.Portal>
              </Tooltip.Root>
            </div>
            <input
              value={credentialsDraft.accountId}
              onChange={(event) => setCredentialField('accountId', event.target.value)}
              placeholder="Account ID（Cloudflare 首页右下角）"
              aria-label="Account ID"
              {...stylex.props(styles.input)}
            />
            <input
              value={credentialsDraft.namespaceId}
              onChange={(event) => setCredentialField('namespaceId', event.target.value)}
              placeholder="KV Namespace ID（32 位十六进制）"
              aria-label="KV Namespace ID"
              {...stylex.props(styles.input)}
            />
            <input
              type="password"
              value={credentialsDraft.token}
              onChange={(event) => setCredentialField('token', event.target.value)}
              placeholder="API Token"
              aria-label="API Token"
              {...stylex.props(styles.input)}
            />
            <div {...stylex.props(styles.row, styles.rowEnd)}>
              <GlassButton
                onClick={() => void saveCredentials()}
                disabled={!canSaveCredentials || busy}
              >
                保存并同步
              </GlassButton>
            </div>
          </div>

          {syncCode === '' ? (
            <div {...stylex.props(styles.body)}>
              <GlassButton variant="accent" onClick={() => void onGenerate()} disabled={busy}>
                {busy ? '处理中…' : '生成同步码'}
              </GlassButton>
              <div {...stylex.props(styles.divider)} />
              <span {...stylex.props(styles.fieldLabel)}>或输入其他设备的同步码</span>
              <div {...stylex.props(styles.row)}>
                <input
                  value={inputCode}
                  onChange={(event) =>
                    setInputCode(
                      event.target.value.toUpperCase().replace(/[^A-Z0-9]/g, '').slice(0, 8),
                    )
                  }
                  placeholder="8 位同步码，如 AB3C-DEF5"
                  aria-label="同步码"
                  {...stylex.props(styles.input)}
                />
                <GlassButton
                  onClick={() => void onBind()}
                  disabled={busy || !isValidSyncCode(inputCode)}
                >
                  绑定
                </GlassButton>
              </div>
            </div>
          ) : (
            <div {...stylex.props(styles.body)}>
              <div {...stylex.props(styles.codeBox)}>
                <span {...stylex.props(styles.codeText)}>{formatSyncCode(syncCode)}</span>
                <GlassButton variant="ghost" onClick={() => void onCopy()}>
                  {copied ? '已复制' : '复制'}
                </GlassButton>
              </div>
              <div {...stylex.props(styles.metaRow)}>
                <span {...stylex.props(styles.metaLabel)}>同步凭证</span>
                <span {...stylex.props(styles.metaValue)}>
                  {credentialsConfigured ? '已配置（Cloudflare KV）' : '未配置'}
                </span>
              </div>
              <div {...stylex.props(styles.row, styles.rowEnd)}>
                <GlassButton variant="ghost" onClick={unlinkSync}>
                  断开同步
                </GlassButton>
                <GlassButton
                  variant="accent"
                  onClick={() => void syncNow()}
                  disabled={syncStatus === 'syncing'}
                >
                  {syncStatus === 'syncing' ? '同步中…' : '立即同步'}
                </GlassButton>
              </div>
            </div>
          )}
        </Dialog.Popup>
      </Dialog.Portal>
    </Dialog.Root>
  );
}

// hmr-probe

// hmr-probe

// hmr-probe
