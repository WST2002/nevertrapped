export interface CaptionValue {
  text: string;
  soundNote: boolean;
}

export const SOUND_NOTE = 'Sound is not available on this device.';

/** True when the caption only repeats what the sentence bar already shows. */
export function captionRepeatsSentence(caption: CaptionValue | null, sentence: string): boolean {
  return caption !== null && sentence !== '' && caption.text === sentence;
}

/**
 * Plain text under the sentence. Never a dialog, so it never takes the scan focus.
 * When it would repeat the sentence, the sentence bar shows the words as spoken
 * instead; the caption keeps them for screen readers and shows only the sound note.
 */
export function Caption({ caption, sentence = '' }: { caption: CaptionValue | null; sentence?: string }) {
  if (caption && captionRepeatsSentence(caption, sentence)) {
    if (!caption.soundNote) {
      return (
        <p className="caption visually-hidden" data-testid="caption">
          {caption.text}
        </p>
      );
    }
    return (
      <p className="caption" data-testid="caption">
        <span className="visually-hidden">{`${caption.text} `}</span>
        {SOUND_NOTE}
      </p>
    );
  }
  return (
    <p className="caption" data-testid="caption">
      {caption ? (caption.soundNote ? `${caption.text} ${SOUND_NOTE}` : caption.text) : ''}
    </p>
  );
}
