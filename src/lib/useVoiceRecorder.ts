import { useCallback, useEffect, useRef, useState } from 'react';

export type RecorderStatus = 'idle' | 'recording' | 'unsupported' | 'denied';

function blobToDataUrl(blob: Blob): Promise<string> {
  return new Promise((resolve, reject) => {
    const reader = new FileReader();
    reader.onload = () => resolve(reader.result as string);
    reader.onerror = () => reject(reader.error);
    reader.readAsDataURL(blob);
  });
}

export function isRecordingSupported(): boolean {
  return typeof window.MediaRecorder !== 'undefined' && !!navigator.mediaDevices?.getUserMedia;
}

/** Records from the microphone and hands back a data: URL when stopped. */
export function useVoiceRecorder(onRecorded: (dataUrl: string) => void) {
  const [status, setStatus] = useState<RecorderStatus>(() => (isRecordingSupported() ? 'idle' : 'unsupported'));
  const recorderRef = useRef<MediaRecorder | null>(null);
  const callbackRef = useRef(onRecorded);
  useEffect(() => {
    callbackRef.current = onRecorded;
  }, [onRecorded]);

  const start = useCallback(async () => {
    if (!isRecordingSupported()) {
      setStatus('unsupported');
      return;
    }
    let stream: MediaStream;
    try {
      stream = await navigator.mediaDevices.getUserMedia({ audio: true });
    } catch {
      setStatus('denied');
      return;
    }
    const recorder = new MediaRecorder(stream);
    const chunks: Blob[] = [];
    recorder.ondataavailable = (event) => {
      if (event.data.size > 0) chunks.push(event.data);
    };
    recorder.onstop = async () => {
      stream.getTracks().forEach((t) => t.stop());
      recorderRef.current = null;
      setStatus('idle');
      const blob = new Blob(chunks, { type: recorder.mimeType || 'audio/webm' });
      callbackRef.current(await blobToDataUrl(blob));
    };
    recorderRef.current = recorder;
    recorder.start();
    setStatus('recording');
  }, []);

  const stop = useCallback(() => {
    recorderRef.current?.stop();
  }, []);

  useEffect(() => () => recorderRef.current?.stop(), []);

  return { status, start, stop };
}
