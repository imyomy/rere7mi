import { readFileSync } from 'node:fs'
import { createRequire } from 'node:module'

const resolve = createRequire(import.meta.url).resolve

// mpegts.js 1.8.2 ships a single-line UMD bundle. Fail the build on upstream drift.
export function patchMpegts(source = readFileSync(resolve('mpegts.js'), 'utf8')) {
  function replace(anchor: string, replacement: string) {
    const index = source.indexOf(anchor)
    if (index < 0 || index !== source.lastIndexOf(anchor)) {
      throw new Error(`Expected one mpegts.js 1.8.2 match for ${anchor}`)
    }
    source = source.replace(anchor, () => replacement)
  }

  // Reset immediately on seek, before the asynchronous IO onSeeked callback.
  replace('seek=function(e){this._audioStashedLastSample=null',
          'seek=function(e){this.insertDiscontinuity();this._audioStashedLastSample=null')

  // k = original DTS, w = expected DTS, d = AAC frame duration. Rebase
  // jumps beyond 100 frames even if stale samples arrive after onSeeked.
  replace('this._audioNextDts&&(w=this._audioNextDts),(o=k-w)',
          'this._audioNextDts&&Math.abs(k-this._audioNextDts)<=100*d&&(w=this._audioNextDts),(o=k-w)')

  // Stop the append loop immediately so a successful append on the other track
  // cannot clear the quota flag. The failed segment is already back at the head.
  replace(',22===e.code?(this._isBufferFull||this._emitter.emit(s.default.BUFFER_FULL),this._isBufferFull=!0):',
          `;if (e.code === 22 || e.name === 'QuotaExceededError') {
             this._isBufferFull = true
             this._emitter.emit(s.default.BUFFER_FULL)
             return
           }`)
  replace('_doAppendSegments=function(){var e=this._pendingSegments',
          '_doAppendSegments=function(){if(this._isBufferFull)return;var e=this._pendingSegments')
  replace('flush=function(){for(var e in this._sourceBuffers)',
          'flush=function(){this._isBufferFull=false;for(var e in this._sourceBuffers)')

  // Main-thread player. Reuse LoadingController's timeupdate listener (removed
  // on destroy), and keep lazy loading suspended until both tracks have drained.
  replace('l.default.v(this.TAG,"MSE SourceBuffer is full, suspend transmuxing task"),this._loading_controller.suspendTransmuxer()},e.prototype._onMSEError',
          `const loading = this._loading_controller
           if (!loading._quotaMse) {
             l.default.v(this.TAG, "MSE SourceBuffer is full, suspend transmuxing task")
             loading._quotaMse = this._mse_controller
             const config = loading._config
             const ahead = loading._bufferedAhead()
             if (ahead > 0 && config.lazyLoad) {
               // Reserve space for the current GOP and in-flight fragments.
               config.lazyLoadMaxDuration = Math.min(config.lazyLoadMaxDuration, Math.max(2, ahead * 0.6))
               config.lazyLoadRecoverDuration = Math.min(config.lazyLoadRecoverDuration, config.lazyLoadMaxDuration / 2)
               config.autoCleanupMaxBackwardDuration = Math.min(config.autoCleanupMaxBackwardDuration, 6)
               config.autoCleanupMinBackwardDuration = Math.min(config.autoCleanupMinBackwardDuration, 5)
             }
             if (!loading._paused) loading.suspendTransmuxer()
             this._media_element.addEventListener('timeupdate', loading.e.onMediaTimeUpdate)
           }
           loading._recoverQuota()
         },e.prototype._onMSEError`)
  // IO.seek starts a new request itself. Discard the old quota wait without
  // resuming the superseded request.
  replace('this._mse_controller.flush(),this._transmuxer.seek(e)',
          `this._loading_controller._clearQuota()
           this._mse_controller.flush()
           this._transmuxer.seek(e)`)
  replace('_onMediaTimeUpdate=function(e){this._paused&&this._resumeTransmuxerIfNeeded()',
          `_onMediaTimeUpdate=function(e){
            if (this._quotaMse) return this._recoverQuota()
            this._paused && this._resumeTransmuxerIfNeeded()`)
  replace('resumeTransmuxer=function(){this._paused=!1',
          `_bufferedAhead=function(){
            const {buffered, currentTime} = this._media_element
            for (let i = 0; i < buffered.length; i++) {
              if (buffered.start(i) <= currentTime && currentTime < buffered.end(i))
                return buffered.end(i) - currentTime
            }
            return 0
          },e.prototype._recoverQuota=function(){
            const mse = this._quotaMse
            if (mse._mediaSource.streaming === false || mse._hasPendingRemoveRanges() ||
                Object.values(mse._sourceBuffers).some(sb => sb?.updating)) return

            if (mse._isBufferFull) {
              const now = this._media_element.currentTime
              if (!this._quotaRemoving) {
                // A failed retry must wait for playback to advance, even if
                // remove() freed nothing (e.g. rounding at a frame boundary).
                const firstFailure = this._quotaTime === undefined
                if (!firstFailure && Math.abs(now - this._quotaTime) < 1) return
                this._quotaTime = now
                const cutoff = now - 5
                for (const [type, sb] of Object.entries(mse._sourceBuffers)) {
                  if (!sb?.buffered.length) continue
                  const start = sb.buffered.start(0)
                  if (start < cutoff) mse._pendingRemoveRanges[type].push({start, end: cutoff})
                }
                if (mse._hasPendingRemoveRanges()) {
                  this._quotaRemoving = true
                  mse._doRemoveRanges()
                  return
                }
                if (firstFailure) return
              }
              this._quotaRemoving = false
              this._quotaTime = now
              mse._isBufferFull = false
              mse._doAppendSegments()
              return
            }
            if (mse._hasPendingSegments() || this._bufferedAhead() > this._config.lazyLoadRecoverDuration) return
            this._clearQuota()
            this.resumeTransmuxer()
          },e.prototype._clearQuota=function(){
            this._paused = false
            this._quotaMse = this._quotaTime = undefined
            this._quotaRemoving = false
            this._media_element.removeEventListener('timeupdate', this.e.onMediaTimeUpdate)
          },e.prototype.resumeTransmuxer=function(){
            if (this._quotaMse) return this._recoverQuota()
            this._paused=!1`)
  replace('notifyBufferedPositionChanged=function(e){',
          'notifyBufferedPositionChanged=function(e){if(this._quotaMse)return this._recoverQuota();')

  // Expose webpack's factory result as an ES module in both dev and production.
  replace('!function(e,t){"object"==typeof exports&&"object"==typeof module?module.exports=t():"function"==typeof define&&define.amd?define([],t):"object"==typeof exports?exports.mpegts=t():e.mpegts=t()}(this,function(){',
          'export default (function(){')
  replace('i(976)}()});', 'i(976)}()})();')
  return source.replace('//# sourceMappingURL=mpegts.js.map', '')
}
