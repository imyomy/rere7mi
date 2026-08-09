import { lazy, Suspense } from 'react';
import * as stylex from '@stylexjs/stylex';
import type { RecordDanmakuState } from '../../hooks/useRecordDanmaku';
import type { ManifestFile } from '../../types';

const styles = stylex.create({
  fallback: {
    display: 'flex',
    alignItems: 'center',
    justifyContent: 'center',
    width: '100%',
    aspectRatio: '16 / 9',
    borderRadius: 16,
    backgroundColor: '#08070d',
    color: '#b8b4c5',
    fontSize: 13,
  },
});

const VidstackVideoPlayer = lazy(() =>
  import('./VidstackVideoPlayer').then(({ VidstackVideoPlayer: Player }) => ({
    default: Player,
  })),
);

interface VideoPlayerProps {
  record: ManifestFile;
  danmaku: RecordDanmakuState;
}

export function VideoPlayer({ record, danmaku }: VideoPlayerProps) {
  return (
    <Suspense fallback={<div {...stylex.props(styles.fallback)}>播放器加载中…</div>}>
      <VidstackVideoPlayer key={record.relative_path} record={record} danmaku={danmaku} />
    </Suspense>
  );
}
