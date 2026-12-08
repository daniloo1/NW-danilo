interface EurAmountProps {
  value: number;
  decimals?: number;
  showSign?: boolean;
  className?: string;
  decimalClassName?: string;
}

/** Formatta un importo in euro con cifre tabellari Apple-style e decimali attenuati. */
export function EurAmount({
  value,
  decimals = 2,
  showSign = false,
  className = '',
  decimalClassName = 'text-[0.68em] text-zinc-400 font-medium',
}: EurAmountProps) {
  const formatted = new Intl.NumberFormat('it-IT', {
    minimumFractionDigits: decimals,
    maximumFractionDigits: decimals,
  }).format(Math.abs(value));

  const prefix = value < 0 ? '-' : showSign && value > 0 ? '+' : '';
  const [intPart, decPart] = formatted.split(',');

  return (
    <span className={`lg-num privacy-blur ${className}`}>
      {prefix}
      {intPart}
      {decPart !== undefined ? (
        <span className={decimalClassName}>,{decPart} €</span>
      ) : (
        <span className={decimalClassName}> €</span>
      )}
    </span>
  );
}
