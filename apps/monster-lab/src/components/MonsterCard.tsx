export interface MonsterCardProps {
  /** Scan id, for example "monsters/surprise-popup". */
  scanId: string;
  title: string;
  description: string;
  chosen: boolean;
  onSelect: () => void;
}

/** One selectable monster card. A chosen card has a thick outline and the text "Chosen". */
export function MonsterCard({ scanId, title, description, chosen, onSelect }: MonsterCardProps) {
  return (
    <button
      type="button"
      className="scan-item monster-card"
      data-scan-id={scanId}
      data-chosen={chosen ? 'true' : 'false'}
      aria-pressed={chosen}
      aria-label={title}
      aria-describedby={`${scanId.replace('/', '-')}-description`}
      onClick={onSelect}
    >
      <span className="monster-card-title">{title}</span>
      <span className="monster-card-description" id={`${scanId.replace('/', '-')}-description`}>
        {description}
      </span>
      {chosen ? <span className="monster-card-chosen">Chosen</span> : null}
    </button>
  );
}
