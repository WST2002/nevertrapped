export interface CaptionValue {
  text: string;
  soundNote: boolean;
}

export const SOUND_NOTE = 'Sound is not available on this device.';

/** Plain text under the actions. Never a dialog, so it never takes the scan focus. */
export function Caption({ caption }: { caption: CaptionValue | null }) {
  return (
    <p className="caption" data-testid="caption">
      {caption ? (caption.soundNote ? `${caption.text} ${SOUND_NOTE}` : caption.text) : ''}
    </p>
  );
}
