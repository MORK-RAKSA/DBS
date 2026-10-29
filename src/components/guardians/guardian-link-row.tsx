
export interface GuardianLinkRowProps {
  guardian: {
    name?: string;
    phone?: string;
    relationship?: string;
  };
  className?: string;
}

export function GuardianLinkRow({ guardian, className }: GuardianLinkRowProps) {
  return (
    <div className={className ?? 'text-xs text-muted-foreground'}>
      <span>{guardian.name}</span>
      {guardian.relationship && <span> ({guardian.relationship})</span>}
      {guardian.phone && <span> · {guardian.phone}</span>}
    </div>
  );
}
