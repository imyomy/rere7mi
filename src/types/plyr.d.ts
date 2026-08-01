declare module 'plyr' {
  export interface PlyrOptions {
    controls?: string[];
    settings?: string[];
    seekTime?: number;
    hideControls?: boolean;
    keyboard?: { focused?: boolean; global?: boolean };
    tooltips?: { controls?: boolean; seek?: boolean };
    storage?: { enabled?: boolean };
    ratio?: string;
    fullscreen?: { enabled?: boolean; fallback?: boolean; iosNative?: boolean };
    i18n?: Record<string, unknown>;
    clickToPlay?: boolean;
    disableContextMenu?: boolean;
  }

  export interface PlyrElements {
    container: HTMLElement;
    video: HTMLVideoElement;
    [key: string]: unknown;
  }

  export default class Plyr {
    constructor(target: HTMLVideoElement | string, options?: PlyrOptions);
    readonly elements: PlyrElements;
    play(): Promise<void>;
    pause(): void;
    togglePlay(): void;
    stop(): void;
    destroy(): void;
    on(event: string, callback: (...args: unknown[]) => void): this;
    off(event: string, callback: (...args: unknown[]) => void): this;
  }
}
